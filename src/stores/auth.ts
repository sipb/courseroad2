/**
 * Auth + cloud-sync store: MIT login via FireRoad OAuth, road
 * retrieval/saving with conflict detection, and local persistence when
 * logged out. Only genuine auth failures log out; transient network
 * errors keep local data and skip cloud sync.
 */

import { defineStore } from "pinia";
import type { AccessInfo, ConflictInfo, Road, SaveWarning } from "../lib/types";
import { toast } from "../design/toast";
import { formatFireroadDate } from "../lib/dates";
import {
  ACCESS_INFO_TTL_MS,
  STORAGE_KEYS,
  clearAppStorage,
  hasRawValue,
  hasValue,
  readValue,
  removeValue,
  writeValue,
} from "../lib/appStorage";
import { getAgent, claimTabID, randomTabID } from "../lib/agent";
import { fetchClassYear } from "../lib/classYear";
import {
  advanceSavedSemester,
  semesterForYear,
  serverToSavedSemester,
  toServerSemester,
} from "../lib/offering";
import {
  emptySelectedSubjects,
  formatRoadContents,
  isUnusedStarter,
  reconcileManualProgress,
  renumberName,
  sanitizeRoad,
} from "../lib/roads";
import { takeLoginCode } from "../lib/loginCode";
import { persistCurrentSemester, sanitizeRoadMap } from "../lib/persistedStore";
import type { RoadToSend } from "../lib/fireroad";
import { NoAuthError } from "../lib/fireroad";
import { fireroad, setFireroadToken } from "./fireroadClient";
import { clearExplorationSnapshot } from "../lib/connections/persist";
import { clearPersistedQueryCache } from "../queries/catalog";
import { useAuditStore } from "./audit";
import { useCourseDataStore } from "./courseData";
import { useFavoritesStore } from "./favorites";
import { useNotesStore } from "./notes";
import { discardUserPrefetch, fetchRoad, fetchUser } from "./userPrefetch";

const SAVE_DEBOUNCE_MS = 600;

/**
 * Road ids with a getRoad request in flight, keyed to its promise, so a
 * background prefetch and a manual switch to the same road share one fetch.
 */
const roadFetchesInFlight = new Map<
  string,
  Promise<Awaited<ReturnType<typeof fireroad.getRoad>> | undefined>
>();

/**
 * Whether an error means the login itself is gone (missing token, 401,
 * 403) rather than a transient failure. Only auth failures may wipe local
 * state: logoutUser() clears localStorage.
 */
function isAuthFailure(err: unknown): boolean {
  if (err instanceof NoAuthError) {
    return true;
  }
  const status = (err as { response?: { status?: number } }).response?.status;
  return status === 401 || status === 403;
}

/** Set the current semester and keep it across reloads (with consent). */
function applySemester(sem: number): void {
  useCourseDataStore().setCurrentSemester(sem);
  persistCurrentSemester(sem);
}

/** Road keys with a save in flight. A second save of a road waits for the
 * first; sent at once, a new road (no server id yet) is created twice. */
const savesInFlight = new Set<string>();

/** Saves asked for while one was in flight, by key, with their override. */
const savesAfterFlight = new Map<string, boolean>();

/** Just past FireRoad's own modified date, so the next save reads as made
 * from this copy however far this computer's clock is off. */
function downloadedAfter(serverChanged: string | undefined): string {
  // Only a date with an offset; a bare one would be read as local time.
  if (
    serverChanged !== undefined &&
    /(Z|[+-]\d\d:?\d\d)$/.test(serverChanged)
  ) {
    const ms = Date.parse(serverChanged);
    if (!Number.isNaN(ms)) {
      // FireRoad keeps microseconds; +1ms keeps the rounding from landing
      // before them.
      return formatFireroadDate(new Date(ms + 1));
    }
  }
  return formatFireroadDate();
}

/** FireRoad refuses `changed` before `downloaded`, which an edit made while
 * the previous save was in flight would be once that save answers. */
function changedForSend(road: Road): string {
  const changed = Date.parse(road.changed);
  const downloaded = Date.parse(road.downloaded);
  if (
    !Number.isNaN(changed) &&
    !Number.isNaN(downloaded) &&
    changed < downloaded
  ) {
    return road.downloaded;
  }
  return road.changed;
}

/** The save-failure toast on screen, so a run of failed saves shows one. */
let saveIssueToast: string | undefined;

/** Toasts a failed sync; on a phone the header shows only an icon. */
function announceSaveIssue(detail: string): void {
  if (
    saveIssueToast !== undefined &&
    toast.state.toasts.some((t) => t.id === saveIssueToast)
  ) {
    return;
  }
  saveIssueToast = toast.warn("Couldn't save to FireRoad", detail);
}

export const useAuthStore = defineStore("auth", {
  state: () => ({
    accessInfo: undefined as AccessInfo | undefined,
    /** When this login's token expires; set at login, not restore. */
    loginExpiresAt: undefined as number | undefined,
    loggedIn: false,
    newRoads: [] as string[],
    saveWarnings: [] as SaveWarning[],
    gettingUserData: false,
    /** No class year on the account, and the lookup found none: ask. */
    needsClassYear: false,
    currentlySaving: false,
    tabID: randomTabID(),
    justLoaded: true,
    conflictInfo: undefined as ConflictInfo | undefined,
    conflictDialog: false,
    pendingSaves: {} as Record<string, ReturnType<typeof setTimeout>>,
  }),
  getters: {
    cookiesAllowed(): boolean | undefined {
      return useCourseDataStore().cookiesAllowed;
    },
  },
  actions: {
    setLoggedIn(newLoggedIn: boolean) {
      this.loggedIn = newLoggedIn;
    },

    loginUser() {
      // Logging in counts as consent; granted after the redirect, the
      // unsaved road would already be gone.
      if (this.cookiesAllowed === undefined) {
        this.grantStorageConsent();
      }
      // A debounced save would die with the page.
      this.flushPendingSaves();
      window.location.href = fireroad.loginUrl(import.meta.env.VITE_URL);
      writeValue(STORAGE_KEYS.hasLoggedIn, "true");
    },

    logoutUser() {
      removeValue(STORAGE_KEYS.accessInfo);
      clearAppStorage();
      writeValue(STORAGE_KEYS.hasLoggedIn, "false");
      this.loggedIn = false;
      this.accessInfo = undefined;
      setFireroadToken(undefined);
      window.location.reload();
    },

    /**
     * Store a fresh login so it survives a reload. Also runs when consent
     * arrives after login (the banner can still be up when Log in is
     * clicked); without it that login ended at the next reload.
     */
    persistLogin() {
      if (this.accessInfo === undefined || this.loginExpiresAt === undefined) {
        return;
      }
      writeValue(
        STORAGE_KEYS.accessInfo,
        this.accessInfo,
        this.loginExpiresAt - Date.now(),
      );
      writeValue(STORAGE_KEYS.hasLoggedIn, "true");
    },

    /** The banner's accept: record it, then write everything the consent
     *  rule held back until now (roads, a login made before answering). */
    grantStorageConsent() {
      useCourseDataStore().allowCookies();
      writeValue(STORAGE_KEYS.consent, "true");
      this.saveLocal();
      this.persistLogin();
    },

    /** The banner's opt-out: everything stored goes, including unsynced
     *  logged-out roads that a logout or version reset would keep. */
    declineStorage() {
      useCourseDataStore().disallowCookies();
      clearAppStorage({ alsoWipeUnsyncedRoads: true });
      clearExplorationSnapshot();
      void clearPersistedQueryCache();
      // Cookies stay: they are the old app's, which clears localStorage
      // when its versionNumber cookie is missing.
      writeValue(STORAGE_KEYS.consent, "optout");
    },

    setAccessInfo(accessInfo: AccessInfo | undefined) {
      this.accessInfo = accessInfo;
      setFireroadToken(accessInfo?.access_token);
    },

    async verify() {
      let verifyResponse;
      try {
        verifyResponse = await fetchUser("verify");
      } catch (err) {
        if (isAuthFailure(err)) {
          this.logoutUser();
        }
        // Transient failure: reject without logging out, so this session
        // keeps its local data and simply skips cloud sync.
        return Promise.reject(err);
      }
      if (verifyResponse.data.success) {
        // New accounts are at 0, and some hold a negative saved by mistake.
        // Not awaited, so the roads load without it.
        if (!(verifyResponse.data.current_semester >= 1)) {
          void this.fillClassYear();
          return verifyResponse.data;
        }
        const saved = serverToSavedSemester(
          verifyResponse.data.current_semester,
        );
        const sem = advanceSavedSemester(saved);
        applySemester(sem);
        // Write back only a stale value that moved; an ambiguous read stays local.
        if (sem !== saved) {
          fireroad.setSemester(toServerSemester(sem)).catch((err: unknown) => {
            console.warn("Semester write-back failed:", err);
          });
        }
        return verifyResponse.data;
      }
      // The server answered and refused the token.
      this.logoutUser();
      return Promise.reject(new Error("Token not valid"));
    },

    /** Give an account with no class year one: the year picked here before
     *  logging in, else the directory's, else ask. */
    async fillClassYear() {
      const store = useCourseDataStore();
      // The default is freshman, so a later year was picked.
      if (store.userYear > 0) {
        this.changeSemester(store.userYear);
        return;
      }
      const account = this.accessInfo;
      const before = store.currentSemester;
      const year = await fetchClassYear(account?.academic_id);
      if (this.accessInfo !== account || store.currentSemester !== before) {
        // Logged out, or picked a year, during the lookup.
        return;
      }
      if (year !== undefined) {
        this.changeSemester(year);
      } else if (readValue<string>(STORAGE_KEYS.hasOnboarded) !== "true") {
        this.needsClassYear = true;
      }
    },

    async retrieveRoad(roadID: string, options: { background?: boolean } = {}) {
      // Already in flight (e.g. a background prefetch): share its result.
      const existing = roadFetchesInFlight.get(roadID);
      if (existing !== undefined) {
        return existing;
      }
      const store = useCourseDataStore();
      // Background prefetches skip gettingUserData, which drives the
      // header's "Loading..." state.
      if (options.background !== true) {
        this.gettingUserData = true;
      }
      const fetchPromise = (async () => {
        try {
          const roadData = await fetchRoad(roadID);
          if (!(
            roadData.status === 200 &&
            roadData.data.success &&
            roadData.data.file
          )) {
            // Server error, deleted road, or malformed payload: leave it
            // in `unretrieved` so the next switch retries.
            return roadData;
          }
          if (!(roadID in store.roads) && !store.unretrieved.includes(roadID)) {
            // Deleted while this fetch was in flight (deleteRoad drops it
            // from both).
            return roadData;
          }
          // Anchored to the server's date, not this clock: behind it, the
          // first edit would come back as update_local and be replaced.
          roadData.data.file.downloaded = downloadedAfter(
            roadData.data.file.changed,
          );
          roadData.data.file.changed = formatFireroadDate();
          sanitizeRoad(roadData.data.file);
          // An old-CourseRoad count edit: fix it here and push it back, so
          // FireRoad (which applies the stale override first) counts it.
          const repaired = reconcileManualProgress(roadData.data.file.contents);
          store.setRoad({
            id: roadID,
            road: roadData.data.file,
            ignoreSet: true,
          });
          store.setRetrieved(roadID);
          if (repaired) {
            store.notifyRoadChange({ fulfillment: "all", save: true, roadID });
          }
          store.waitAndMigrateOldSubjects(roadID);
          return roadData;
        } catch (err) {
          // Dropped request: leave the road in `unretrieved` so the next
          // switch retries.
          console.error(`Road retrieval failed for ${roadID}:`, err);
          return undefined;
        }
      })();
      roadFetchesInFlight.set(roadID, fetchPromise);
      try {
        return await fetchPromise;
      } finally {
        roadFetchesInFlight.delete(roadID);
        if (options.background !== true) {
          this.gettingUserData = false;
        }
      }
    },

    async getUserData(routeRoadID?: string) {
      const store = useCourseDataStore();
      this.gettingUserData = true;
      void useNotesStore().loadFromCloud();
      void useFavoritesStore().loadFromCloud();
      try {
        const response = await fetchUser("roads");
        if (!(response.status === 200 && response.data.success)) {
          throw new Error("sync request not successful in getUserData");
        }
        const files = response.data.files;
        // A server-id road restored from the last session's snapshot that
        // FireRoad no longer lists was deleted elsewhere. Renumbering or
        // editing it would save it back under its old id.
        for (const id of Object.keys(store.roads)) {
          if (!id.includes("$") && !(id in files)) {
            store.deleteRoad(id);
          }
        }
        this.renumberRoads(files);
        for (let i = 0; i < this.newRoads.length; i++) {
          this.saveRemote(this.newRoads[i]);
        }
        const fileKeys = Object.keys(files);
        for (let i = 0; i < fileKeys.length; i++) {
          const blankRoad: Road = {
            downloaded: formatFireroadDate(),
            changed: files[fileKeys[i]].changed,
            name: files[fileKeys[i]].name,
            agent: files[fileKeys[i]].agent,
            contents: {
              coursesOfStudy: ["girs"],
              selectedSubjects: emptySelectedSubjects(),
              progressOverrides: {},
              progressAssertions: {},
            },
          };
          store.setRoad({ id: fileKeys[i], road: blankRoad, ignoreSet: true });
        }
        // Drop the pre-login placeholder only if still the untouched default, by
        // content (justLoaded flipped earlier); real work migrates in the loop above.
        if (fileKeys.length > 0) {
          for (const id of Object.keys(store.roads)) {
            if (isUnusedStarter(id, store.roads[id])) {
              store.deleteRoad(id);
            }
          }
        } else if (Object.keys(store.roads).length === 0) {
          // Every road was deleted on another device.
          store.addStarterRoad();
        }
        if (routeRoadID !== undefined && fileKeys.includes(routeRoadID)) {
          store.setActiveRoad(routeRoadID);
        } else {
          store.setActiveRoad(Object.keys(store.roads)[0]);
        }
        store.setUnretrieved(fileKeys);
        if (fileKeys.length) {
          if (routeRoadID !== undefined && fileKeys.includes(routeRoadID)) {
            await this.retrieveRoad(routeRoadID);
          } else {
            await this.retrieveRoad(fileKeys[0]);
          }
        }
        this.gettingUserData = false;
        // Warm the rest of the user's roads in the background, one at a
        // time, so switching to them later finds the data already there.
        void (async () => {
          for (const id of fileKeys) {
            if (store.unretrieved.includes(id)) {
              await this.retrieveRoad(id, { background: true });
            }
          }
        })();
      } catch (err) {
        this.gettingUserData = false;
        if (
          isAuthFailure(err) ||
          (err as Error).message === "Token not valid"
        ) {
          alert("Your login has expired. Log in again to sync.");
          this.logoutUser();
        } else {
          // Network or server failure: local data stays; sync resumes on
          // the next edit or reload.
          console.error("Road sync failed:", err);
        }
      }
    },

    renumberRoads(cloudFiles: Record<string, { name: string }>) {
      const store = useCourseDataStore();
      const cloudRoads = Object.keys(cloudFiles).map((id) => cloudFiles[id]);
      const cloudNames = cloudRoads.map((cr) => cr?.name);
      for (const roadID in store.roads) {
        if (roadID in cloudFiles) {
          // A road stored under a cloud id is that cloud road; matching it
          // against its own server name would renumber every road on boot.
          continue;
        }
        const localName = store.roads[roadID].name;
        if (cloudNames.includes(localName)) {
          const renumberedName = renumberName(
            localName,
            cloudNames as string[],
          );
          // Raw rename: a background sync operation, not a user edit, so it
          // must not land on the undo stack.
          store.setRoadNameRaw(roadID, renumberedName);
        }
      }
    },

    async getAuthorizationToken(code: string) {
      const response = await fireroad.fetchToken(code);
      if (response.data.success) {
        // Logging in with the consent banner still unanswered counts as
        // consent, as it did in the old app
        const courseData = useCourseDataStore();
        if (courseData.cookiesAllowed === undefined) {
          courseData.allowCookies();
        }
        this.loginExpiresAt = Date.now() + ACCESS_INFO_TTL_MS;
        this.setAccessInfo(response.data.access_info);
        this.persistLogin();
        this.verify().catch((err) => {
          console.warn("Post-login verification failed:", err);
        });
        this.setLoggedIn(true);
        void this.getUserData();
      }
    },

    attemptLogin() {
      const code = takeLoginCode();
      if (code !== undefined) {
        this.getAuthorizationToken(code).catch((err: unknown) => {
          console.error("Login failed:", err);
          toast.danger("Couldn't log you in. Try again.");
        });
      } else if (
        readValue<string>(STORAGE_KEYS.hasLoggedIn) === "true" &&
        !this.loggedIn
      ) {
        this.loginUser();
      }
    },

    /** Debounced save entry point. */
    queueSave(roadID: string) {
      if (this.pendingSaves[roadID] !== undefined) {
        clearTimeout(this.pendingSaves[roadID]);
      }
      this.currentlySaving = true;
      this.pendingSaves[roadID] = setTimeout(() => {
        delete this.pendingSaves[roadID];
        this.save(roadID);
      }, SAVE_DEBOUNCE_MS);
    },

    /**
     * "Saving..." while any road has a save waiting or in flight, so one
     * road's save finishing doesn't clear it for another's.
     */
    refreshSavingState() {
      this.currentlySaving =
        Object.keys(this.pendingSaves).length > 0 || savesInFlight.size > 0;
    },

    clearSaveWarnings(roadID: string) {
      this.saveWarnings = this.saveWarnings.filter((w) => w.id !== roadID);
    },

    save(roadID: string) {
      if (this.loggedIn) {
        this.saveRemote(roadID);
      } else {
        this.saveLocal();
      }
    },

    /**
     * Run pending debounced saves now (tab close), since the timers die
     * with the page. Local saves are synchronous and safe at unload; remote
     * saves keep their debounce, as a network call at unload is cut off
     * anyway.
     */
    flushPendingSaves() {
      if (this.loggedIn) {
        return;
      }
      const pending = Object.keys(this.pendingSaves);
      if (pending.length === 0) {
        return;
      }
      for (const roadID of pending) {
        clearTimeout(this.pendingSaves[roadID]);
        delete this.pendingSaves[roadID];
      }
      this.saveLocal();
    },

    saveRemote(requestedID: string, override = false) {
      const store = useCourseDataStore();
      // A save queued under a new road's temporary key fires after the
      // first save gave it a server id; follow the rename.
      const roadID = store.liveRoadKey(requestedID);
      if (!(roadID in store.roads)) {
        // The road was deleted before this debounced save fired; reset the
        // flag queueSave set, or "Saving..." sticks.
        this.refreshSavingState();
        return;
      }
      if (store.unretrieved.includes(roadID)) {
        // Sending the blank placeholder would overwrite the server copy, so
        // the edit is lost; don't let the header say "Saved".
        const name = store.roads[roadID].name;
        this.clearSaveWarnings(roadID);
        this.saveWarnings.push({
          id: roadID,
          error: "It hadn't loaded yet, so the last change wasn't saved",
          name,
        });
        announceSaveIssue(
          `${name} hadn't loaded yet, so the last change wasn't saved.`,
        );
        this.refreshSavingState();
        return;
      }
      if (savesInFlight.has(roadID)) {
        // Sent now, it could race the save in flight (and a new road would
        // be created twice). Send it once that one is done.
        savesAfterFlight.set(
          roadID,
          override || (savesAfterFlight.get(roadID) ?? false),
        );
        this.currentlySaving = true;
        return;
      }
      savesInFlight.add(roadID);
      this.currentlySaving = true;
      this.clearSaveWarnings(roadID);
      const assignKeys: { override: boolean; agent: string; id?: string } = {
        override,
        agent: getAgent(this.tabID),
      };
      if (!roadID.includes("$")) {
        assignKeys.id = roadID;
      }
      const roadToSend = {} as RoadToSend;
      Object.assign(
        roadToSend,
        store.roads[roadID],
        {
          contents: formatRoadContents(store.roads[roadID].contents),
          changed: changedForSend(store.roads[roadID]),
        },
        assignKeys,
      );
      const savePromise = fireroad.syncRoad(roadToSend).then((response) => {
        const oldid = roadID;
        if (response.status !== 200) {
          return Promise.reject(new Error("Unable to save road " + oldid));
        }
        const newid = response.data.id !== undefined ? response.data.id : oldid;
        if (response.data.success === false) {
          const warning = {
            id: String(newid),
            error:
              response.data.error ?? response.data.error_msg ?? "Unknown error",
            // Deleted while the save was in flight.
            name: store.roads[oldid]?.name ?? "This road",
          };
          this.saveWarnings.push(warning);
          announceSaveIssue(`${warning.name}: ${warning.error}`);
          // Nothing was saved: keep the dates, and the temporary id.
          return Promise.resolve({ oldid, newid: oldid, state: "same" });
        }
        if (
          (response.data.result === "conflict" ||
            response.data.result === "update_local") &&
          !(oldid in store.roads)
        ) {
          // Deleted mid-save: the cloud copy must not bring it back.
          return Promise.resolve({ oldid, newid: oldid, state: "same" });
        }
        if (response.data.result === "conflict") {
          const conflictInfo: ConflictInfo = {
            id: oldid,
            other_name: response.data.other_name!,
            other_agent: response.data.other_agent!,
            other_date: response.data.other_date!,
            other_contents: response.data.other_contents || undefined,
            this_agent: response.data.this_agent,
            this_date: response.data.this_date,
          };
          store.setRoadProp({
            id: oldid,
            prop: "agent",
            value: getAgent(this.tabID),
            ignoreSet: true,
          });
          this.startConflict(conflictInfo);
          return Promise.resolve({ oldid, state: "same" });
        } else if (response.data.result === "update_local") {
          toast.warn(
            "Loaded newer edits from the cloud",
            "This road was changed elsewhere, so the copy in this tab was replaced. If that is unexpected, check that your computer clock is accurate.",
          );
          const updatedRoad = {
            downloaded: downloadedAfter(response.data.changed),
            changed: response.data.changed!,
            name: response.data.name!,
            agent: getAgent(this.tabID),
            contents: response.data.contents!,
          } as unknown as Road;
          sanitizeRoad(updatedRoad);
          reconcileManualProgress(updatedRoad.contents);
          store.setRoad({ id: oldid, road: updatedRoad, ignoreSet: false });
          return Promise.resolve({
            oldid,
            newid: String(response.data.id),
            state: "same",
          });
        } else {
          store.setRoadProp({
            id: oldid,
            prop: "downloaded",
            value: downloadedAfter(response.data.changed),
            ignoreSet: true,
          });
          if (response.data.id !== undefined) {
            if (oldid !== response.data.id.toString()) {
              store.resetID({ oldid, newid: response.data.id });
            }
            return Promise.resolve({
              oldid,
              newid: String(response.data.id),
              state: "changed",
            });
          }
          return Promise.resolve({ oldid, newid: oldid, state: "same" });
        }
      });
      savePromise
        .then((saveResult) => {
          if (saveResult.state === "changed") {
            const oldIdIndex = this.newRoads.indexOf(saveResult.oldid);
            if (oldIdIndex >= 0) {
              this.newRoads.splice(oldIdIndex, 1);
            }
          }
          if (hasValue(STORAGE_KEYS.newRoads)) {
            writeValue(STORAGE_KEYS.newRoads, this.getNewRoadData());
          }
        })
        .catch((err) => {
          if (isAuthFailure(err) && !(err instanceof NoAuthError)) {
            // Every retry would be refused the same way. No logout here:
            // logoutUser() wipes storage and reloads, losing this edit.
            this.saveWarnings.push({
              id: roadID,
              error: "Your login has expired. Log in again to save.",
              name: store.roads[roadID]?.name ?? "This road",
            });
            announceSaveIssue(
              "Your login has expired. Your changes are still in this tab until you reload.",
            );
          } else if (!(err instanceof NoAuthError)) {
            console.error(err);
            // Without a warning the header would go back to "Saved".
            this.saveWarnings.push({
              id: roadID,
              error: "FireRoad couldn't be reached",
              name: store.roads[roadID]?.name ?? "This road",
            });
            announceSaveIssue(
              "Your changes are still in this tab. CourseRoad tries again on your next edit.",
            );
          }
        })
        .finally(() => {
          savesInFlight.delete(roadID);
          const queued = savesAfterFlight.get(roadID);
          savesAfterFlight.delete(roadID);
          const inConflict =
            this.conflictDialog && this.conflictInfo?.id === roadID;
          if (queued !== undefined && !inConflict) {
            // Edits made while that save was out. During a conflict the
            // dialog's choice saves (or replaces) the road instead.
            this.saveRemote(roadID, queued);
          } else {
            this.refreshSavingState();
          }
        });
    },

    saveLocal() {
      const store = useCourseDataStore();
      this.currentlySaving = true;
      writeValue(STORAGE_KEYS.newRoads, this.getNewRoadData());
      for (const roadID in store.roads) {
        if (!roadID.includes("$")) {
          // Anchored to FireRoad's date (downloadedAfter); this clock may lag.
          continue;
        }
        store.setRoadProp({
          id: roadID,
          prop: "downloaded",
          value: formatFireroadDate(),
          ignoreSet: true,
        });
      }
      this.currentlySaving = false;
    },

    getNewRoadData(): Record<string, Road> {
      const store = useCourseDataStore();
      // Derived from the roads that exist, not the newRoads list: a replayed
      // redo can put a road back without re-registering it. The untouched
      // default road stays unpersisted, matching the restore path.
      const newRoadData: Record<string, Road> = {};
      for (const roadID of Object.keys(store.roads)) {
        if (!roadID.includes("$")) {
          // Server-backed road; the cloud copy is authoritative.
          continue;
        }
        if (isUnusedStarter(roadID, store.roads[roadID])) {
          continue;
        }
        if (!this.newRoads.includes(roadID)) {
          this.newRoads.push(roadID);
        }
        newRoadData[roadID] = store.roads[roadID];
      }
      return newRoadData;
    },

    startConflict(conflictInfo: ConflictInfo) {
      this.conflictInfo = conflictInfo;
      this.conflictDialog = true;
    },

    resolveConflict() {
      this.conflictDialog = false;
      this.conflictInfo = undefined;
    },

    /** Conflict: keep local version (force-save over the cloud). */
    updateRemote(roadID: string) {
      this.saveRemote(roadID, true);
      this.resolveConflict();
    },

    /** Conflict: keep the cloud version. */
    updateLocal(roadID: string) {
      if (this.conflictInfo?.other_contents === undefined) {
        // Nothing to load: a road deleted elsewhere goes through roadOps.
        return;
      }
      if (!(roadID in useCourseDataStore().roads)) {
        // Deleted while the dialog was open.
        this.resolveConflict();
        return;
      }
      const remoteRoad = {
        name: this.conflictInfo.other_name,
        agent: this.conflictInfo.other_agent,
        changed: this.conflictInfo.other_date,
        contents: this.conflictInfo.other_contents,
        downloaded: formatFireroadDate(),
      } as unknown as Road;
      sanitizeRoad(remoteRoad);
      reconcileManualProgress(remoteRoad.contents);
      useCourseDataStore().setRoad({
        id: roadID,
        road: remoteRoad,
        ignoreSet: false,
      });
      this.resolveConflict();
    },

    /** Returns the id of the empty road that replaced the only one, if any. */
    deleteRoad(requestedID: string): string | undefined {
      const store = useCourseDataStore();
      let starterID: string | undefined;
      // Undo and redo may pass a temporary key the first save renamed.
      const roadID = store.liveRoadKey(requestedID);
      if (store.activeRoad === roadID) {
        const roadIndex = Object.keys(store.roads).indexOf(roadID);
        const withoutRoad = Object.keys(store.roads)
          .slice(0, roadIndex)
          .concat(Object.keys(store.roads).slice(roadIndex + 1));
        if (withoutRoad.length) {
          if (withoutRoad.length > roadIndex) {
            store.setActiveRoad(withoutRoad[roadIndex]);
          } else {
            store.setActiveRoad(withoutRoad[roadIndex - 1]);
          }
        } else {
          starterID = store.addStarterRoad();
        }
      }
      store.deleteRoad(roadID);
      const newRoadIndex = this.newRoads.indexOf(roadID);
      if (newRoadIndex >= 0) {
        this.newRoads.splice(newRoadIndex, 1);
      }
      if (this.loggedIn) {
        if (!roadID.includes("$")) {
          // The road is already gone locally (optimistic delete with undo);
          // a failed server delete only means it may reappear on the next
          // sync.
          fireroad.deleteRoad(roadID).catch((err: unknown) => {
            console.warn(`Server delete failed for road ${roadID}:`, err);
          });
        }
      } else {
        // Logged out there is no server call, and courseData.deleteRoad
        // notifies with save:false, so persist here.
        this.saveLocal();
      }
      return starterID;
    },

    setTabID() {
      if (this.cookiesAllowed) {
        this.tabID = claimTabID();
      }
    },

    changeSemester(year: number) {
      const sem = semesterForYear(year);
      fireroad
        .setSemester(toServerSemester(sem))
        .then((res) => {
          if (res.status === 200 && res.data.success) {
            applySemester(sem);
          }
        })
        .catch((err) => {
          if (err instanceof NoAuthError) {
            // Logged out: the local copy is the only one.
            applySemester(sem);
          } else {
            // Logged in but the request failed (offline, a 500).
            console.error("Semester change failed:", err);
            toast.danger(
              "Couldn't change your semester",
              "Check your connection and try again.",
            );
          }
        });
    },

    /**
     * Restore locally persisted state on startup (newRoads + accessInfo).
     * The road map is validated: the blob is hand-editable and may come
     * from older versions.
     */
    restoreFromStorage(routeRoadID?: string) {
      const store = useCourseDataStore();
      if (hasValue(STORAGE_KEYS.newRoads)) {
        const stored = readValue<Record<string, unknown>>(
          STORAGE_KEYS.newRoads,
        );
        const newRoads = sanitizeRoadMap(stored);
        const restoredCount =
          newRoads === undefined ? 0 : Object.keys(newRoads).length;
        if (newRoads !== undefined && restoredCount > 0) {
          if (this.justLoaded) {
            if (!(store.activeRoad in newRoads)) {
              store.setActiveRoad(Object.keys(newRoads)[0]);
            }
            store.roads = newRoads;
          } else {
            store.roads = Object.assign(newRoads, store.roads);
          }
          this.newRoads = Object.keys(newRoads);
          // The roads are hydrated now; replay any audit recompute that
          // arrived while the store still held only the empty default.
          useAuditStore().flushPendingFulfillment();
        }
        // A stored road the sanitizer dropped is lost user data; say so.
        const storedCount =
          typeof stored === "object" && stored !== null
            ? Object.keys(stored).length
            : 0;
        if (restoredCount < storedCount) {
          const dropped = storedCount - restoredCount;
          toast.warn(
            dropped === 1
              ? "A saved road couldn't be read"
              : `${dropped} saved roads couldn't be read`,
            restoredCount > 0
              ? "The others loaded."
              : "Starting with an empty road.",
          );
        }
        // Restores the in-memory flag: this entry can only exist because
        // consent was granted in a prior session.
        store.allowCookies();
      } else if (hasRawValue(STORAGE_KEYS.newRoads)) {
        // Bytes exist but the entry is unreadable (truncated storage or a
        // hand edit).
        toast.warn(
          "Saved roads couldn't be read",
          "The stored copy was unreadable. Starting with an empty road.",
        );
      }

      const accessInfo = readValue<AccessInfo>(STORAGE_KEYS.accessInfo);
      if (accessInfo !== undefined && typeof accessInfo === "object") {
        this.setAccessInfo(accessInfo);
        this.setLoggedIn(true);
        // Same as above: prior-session consent, not a new grant.
        store.allowCookies();
        this.verify()
          .then(() => this.getUserData(routeRoadID))
          .catch((err) => {
            // Offline or FireRoad down: stay logged in locally and skip
            // cloud sync. Auth failures already logged out inside verify.
            console.warn("Login verification failed; skipping sync:", err);
          })
          // Drop what boot sync left unused (a failed verify, a deleted road).
          .finally(discardUserPrefetch);
      } else {
        discardUserPrefetch();
      }

      this.setTabID();
    },
  },
});
