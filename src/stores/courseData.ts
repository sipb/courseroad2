/**
 * Central app store. The state shape is serialized to localStorage
 * (STORAGE_KEYS.store) on unload, so existing snapshots must keep loading.
 * Mutating actions call `notifyRoadChange` explicitly (autosave and audit
 * recompute) instead of relying on a deep watcher on `roads`.
 */

import { markRaw, toRaw } from "vue";
import { defineStore } from "pinia";
import type {
  CatalogView,
  ProgressAssertion,
  Road,
  SelectedSubject,
  Subject,
} from "../lib/types";
import {
  APP_VERSION,
  STORAGE_KEYS,
  readRawFlag,
  setConsentSource,
  writeRawFlag,
} from "../lib/appStorage";
import { formatFireroadDate } from "../lib/dates";
import { toast } from "../design/toast";
import { useAuditStore } from "./audit";
import { buildIndex, parseGenericCourses } from "../lib/genericCourses";
import {
  DEFAULT_ROAD_ID,
  DEFAULT_ROAD_NAME,
  newRoad,
  newStarterID,
  emptySelectedSubjects,
  migrateOldSubjects,
} from "../lib/roads";
import {
  persistedPanelSide,
  persistedPrereqHighlight,
  persistedRoadLayout,
  persistedThemeMode,
  persistSetting,
  sanitizePersistedStore,
  type PanelSide,
  type PrereqHighlight,
  type RoadLayout,
  type ThemeMode,
} from "../lib/persistedStore";
import { systemPrefersDark } from "../design/tokens";
import { isTouchDevice } from "../lib/platform";
import { bucketName, userYearFromSemester } from "../lib/offering";
import { history, setHistoryRoadFocus } from "./history";
import { markPlaced } from "../lib/placement";

export interface RoadChangeEvent {
  /** "all" | "none" | a specific program key. */
  fulfillment: string;
  /** Whether this change should trigger an autosave. */
  save: boolean;
  /** The road that changed (defaults to the active road). */
  roadID?: string;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

type RoadChangeSubscriber = (event: RoadChangeEvent) => void;
const roadChangeSubscribers: RoadChangeSubscriber[] = [];

/** Subscribe to road changes (autosave + audit recompute hook). Returns the unsubscribe. */
export function onRoadChange(subscriber: RoadChangeSubscriber): () => void {
  roadChangeSubscribers.push(subscriber);
  return () => {
    const index = roadChangeSubscribers.indexOf(subscriber);
    if (index >= 0) {
      roadChangeSubscribers.splice(index, 1);
    }
  };
}

/**
 * Temporary road key (`$defaultroad$` or a client id) → the server id
 * `resetID` swapped in. History closures capture the key at record time;
 * the `*Raw` mutators resolve through this so replayed history lands on
 * the live road. Session-only, like the undo stacks.
 */
const roadIdAlias = new Map<string, string>();

/** Follow renames to a road's live key (cycle-guarded). Stops at the
 *  first live key: a reused temporary key keeps its old alias. */
function followAlias(id: string, isLive: (key: string) => boolean): string {
  let current = id;
  for (
    let hops = 0;
    hops < 32 && !isLive(current) && roadIdAlias.has(current);
    hops++
  ) {
    current = roadIdAlias.get(current)!;
  }
  return current;
}

const getDefaultState = () => {
  // Runs once per store instance (page load, or a fresh Pinia in tests) and
  // never mid-session, so aliases last a session and never leak across
  // instances.
  roadIdAlias.clear();
  return {
    versionNumber: APP_VERSION, // change when making backwards-incompatible changes
    currentSemester: 1,
    activeRoad: DEFAULT_ROAD_ID,
    addingFromCard: false,
    classInfoStack: [] as string[],
    activeClassIndex: 0,
    cookiesAllowed: undefined as boolean | undefined,
    customClassEditing: undefined as SelectedSubject | undefined,
    genericCourses: [] as Subject[],
    genericIndex: {} as Record<string, number>,
    itemAdding: undefined as Subject | undefined,
    // Guarded read: storage can throw here (Safari private mode).
    hideIAP: readRawFlag(STORAGE_KEYS.hideIAP),
    roads: {
      [DEFAULT_ROAD_ID]: {
        downloaded: formatFireroadDate(),
        changed: formatFireroadDate(),
        name: DEFAULT_ROAD_NAME,
        agent: "",
        contents: {
          coursesOfStudy: ["girs"],
          selectedSubjects: emptySelectedSubjects(),
          progressOverrides: {},
          progressAssertions: {},
        },
      },
    } as Record<string, Road>,
    subjectsIndex: {} as Record<string, number>,
    subjectsInfo: [] as Subject[],
    ignoreRoadChanges: false,
    // road IDs that have not been retrieved from the server yet
    unretrieved: [] as string[],
    subjectsLoaded: false,
    roadsToMigrate: [] as string[],
    themeMode: persistedThemeMode() as ThemeMode,
    // The live OS/browser preference for light/dark mode, used to resolve themeMode === "system".
    systemPrefersDark: systemPrefersDark(),
    // Which side the audit panel (plan) and node panel (explore) render on.
    panelSide: persistedPanelSide() as PanelSide,
    roadLayout: persistedRoadLayout() as RoadLayout,
    prereqHighlight: persistedPrereqHighlight(
      isTouchDevice() ? "open" : "hover",
    ) as PrereqHighlight,
  };
};

export const useCourseDataStore = defineStore("courseData", {
  state: getDefaultState,
  getters: {
    userYear(state): number {
      return userYearFromSemester(state.currentSemester);
    },
    catalog(state): CatalogView {
      return {
        subjectsInfo: state.subjectsInfo as Subject[],
        subjectsIndex: state.subjectsIndex,
        genericCourses: state.genericCourses as Subject[],
        genericIndex: state.genericIndex,
      };
    },
    activeRoadObject(state): Road | undefined {
      return state.roads[state.activeRoad];
    },
    /** The effective light/dark state: themeMode resolved against the
        live OS preference when it's "system". */
    isDarkMode(state): boolean {
      return state.themeMode === "system"
        ? state.systemPrefersDark
        : state.themeMode === "dark";
    },
    hasGIRReqList(state): boolean {
      const activeRoad = state.roads[state.activeRoad];
      return (
        activeRoad !== undefined &&
        activeRoad.contents.coursesOfStudy.includes("girs")
      );
    },
  },
  actions: {
    /** Notify autosave/audit subscribers of a road change. */
    notifyRoadChange(event: RoadChangeEvent) {
      // Consent comes only from the banner (or a prior session's cookies);
      // editing a road does not grant it.
      for (const subscriber of roadChangeSubscribers) {
        subscriber(event);
      }
    },

    /**
     * The live storage key for a captured road key. A key that is still a
     * live road is used as is; only a key resetID renamed away follows the
     * alias chain, so a reused temp key like "$0$" is never misdirected.
     */
    liveRoadKey(id: string): string {
      return followAlias(id, (key) => key in this.roads);
    },

    /** Core of every `*Raw` edit: skips a road that is gone, then stamps and
     *  notifies unless `edit` returns false. No history recording. */
    mutateRoad(
      roadID: string,
      fulfillment: string,
      edit: (road: Road) => boolean | void,
    ) {
      roadID = this.liveRoadKey(roadID);
      const road = this.roads[roadID];
      if (road === undefined || edit(road) === false) {
        return;
      }
      road.changed = formatFireroadDate();
      this.notifyRoadChange({ fulfillment, save: true, roadID });
    },

    /** Low-level class splice: mutate + notify, no history recording. */
    spliceClassRaw(
      roadID: string,
      semester: number,
      index: number,
      deleteCount: number,
      item?: SelectedSubject,
    ) {
      this.mutateRoad(roadID, "all", (road) => {
        const bucket = road.contents.selectedSubjects[semester];
        if (item !== undefined) {
          bucket.splice(index, deleteCount, item);
        } else {
          bucket.splice(index, deleteCount);
        }
      });
    },

    /** Move to the end of `toSemester`, or to `toIndex` (undo). No history recording. */
    moveClassRaw(
      roadID: string,
      fromSemester: number,
      fromIndex: number,
      toSemester: number,
      toIndex?: number,
    ) {
      this.mutateRoad(roadID, "all", (road) => {
        const [moved] = road.contents.selectedSubjects[fromSemester].splice(
          fromIndex,
          1,
        );
        if (moved === undefined) {
          return false;
        }
        moved.semester = toSemester;
        markPlaced(moved.subject_id, toSemester);
        const target = road.contents.selectedSubjects[toSemester];
        target.splice(toIndex ?? target.length, 0, moved);
      });
    },

    /** True, with a toast, for a road that hasn't loaded: an edit there
     *  can't be saved, and the server copy replaces it on load. */
    refuseUnloaded(roadID: string): boolean {
      if (!this.unretrieved.includes(roadID)) {
        return false;
      }
      toast.warn(
        "This road is still loading",
        "Nothing was changed. Try again once it loads.",
      );
      return true;
    },

    addClass(newClass: SelectedSubject) {
      const roadID = this.activeRoad;
      if (!(roadID in this.roads)) {
        // No active road (every road was just deleted): drop the add.
        return;
      }
      if (this.refuseUnloaded(roadID)) {
        return;
      }
      const semester = newClass.semester;
      markPlaced(newClass.subject_id, semester);
      this.spliceClassRaw(
        roadID,
        semester,
        this.roads[roadID].contents.selectedSubjects[semester].length,
        0,
        newClass,
      );
      const index =
        this.roads[roadID].contents.selectedSubjects[semester].length - 1;
      const snapshot = clone(newClass);
      history.record(
        `Added ${newClass.subject_id} to ${bucketName(semester)}`,
        () => this.spliceClassRaw(roadID, semester, index, 1),
        () => this.spliceClassRaw(roadID, semester, index, 0, clone(snapshot)),
        roadID,
      );
    },

    addFromCard(classItem: Subject) {
      this.addingFromCard = true;
      this.itemAdding = classItem;
    },

    addReq(event: string) {
      const roadID = this.activeRoad;
      if (!(roadID in this.roads)) {
        // No active road (every road was just deleted): drop the add.
        return;
      }
      if (this.refuseUnloaded(roadID)) {
        return;
      }
      if (this.roads[roadID].contents.coursesOfStudy.includes(event)) {
        // Already on the road (a stale undo toast after the program was
        // re-added): a second copy would duplicate a v-for key.
        return;
      }
      this.addReqRaw(roadID, event);
      history.record(
        `Added ${useAuditStore().programTitle(event)}`,
        () => this.removeReqRaw(roadID, event),
        () => this.addReqRaw(roadID, event),
        roadID,
      );
    },

    addReqRaw(roadID: string, event: string) {
      this.mutateRoad(roadID, event, (road) => {
        road.contents.coursesOfStudy.push(event);
      });
    },

    removeReqRaw(roadID: string, event: string) {
      this.mutateRoad(roadID, "none", (road) => {
        const reqIndex = road.contents.coursesOfStudy.indexOf(event);
        if (reqIndex === -1) {
          return false;
        }
        road.contents.coursesOfStudy.splice(reqIndex, 1);
      });
    },

    migrateOldSubjects(roadID: string) {
      const road = this.roads[roadID];
      // Most loads renumber nothing: only a real change re-audits and saves.
      if (road !== undefined && migrateOldSubjects(road, this.catalog)) {
        this.notifyRoadChange({
          fulfillment: roadID === this.activeRoad ? "all" : "none",
          save: true,
          roadID,
        });
      }
    },

    allowCookies() {
      this.cookiesAllowed = true;
    },

    disallowCookies() {
      this.cookiesAllowed = false;
    },

    cancelAddFromCard() {
      this.addingFromCard = false;
      this.itemAdding = undefined;
    },

    cancelEditCustomClass() {
      this.customClassEditing = undefined;
    },

    clearClassInfoStack() {
      this.classInfoStack = [];
      this.activeClassIndex = 0;
    },

    /** An empty road in place of the last one, so there is always one open. */
    addStarterRoad(): string {
      const id = newStarterID();
      this.roads[id] = newRoad(DEFAULT_ROAD_NAME);
      this.setActiveRoad(id);
      return id;
    },

    deleteRoad(id: string) {
      delete this.roads[id];
      // Or the background prefetch fetches it, and setRoad brings it back.
      this.setRetrieved(id);
      // The server delete is a separate call, so no save here.
      this.notifyRoadChange({ fulfillment: "all", save: false });
    },

    dragStartClass(classInfo: Subject) {
      this.itemAdding = classInfo;
      this.addingFromCard = false;
    },

    editCustomClass(classItem: SelectedSubject) {
      this.customClassEditing = classItem;
    },

    finishEditCustomClass(newClass: Subject) {
      const editing = this.customClassEditing as SelectedSubject | undefined;
      if (editing === undefined) {
        return;
      }
      const roadID = this.activeRoad;
      const road = this.roads[roadID];
      if (road === undefined) {
        this.customClassEditing = undefined;
        return;
      }
      // Located by (semester, index), not object reference: undo/redo
      // reinsert clones, so references go stale, while positions are valid
      // at undo time because later actions are undone first.
      const semester = editing.semester;
      const classIndex =
        road.contents.selectedSubjects[semester].indexOf(editing);
      if (classIndex < 0) {
        this.customClassEditing = undefined;
        return;
      }
      const attrs = [
        "subject_id",
        "title",
        "in_class_hours",
        "out_of_class_hours",
        "custom_color",
        "public",
        "offered_fall",
        "offered_IAP",
        "offered_spring",
        "offered_summer",
      ];
      const editingRec = editing as unknown as Record<string, unknown>;
      const source = newClass as unknown as Record<string, unknown>;
      const before: Record<string, unknown> = { units: editingRec.units };
      const after: Record<string, unknown> = { units: newClass.total_units };
      for (const attr of attrs) {
        before[attr] = editingRec[attr];
        after[attr] = source[attr];
      }
      const apply = (vals: Record<string, unknown>) =>
        this.mutateRoad(roadID, "all", (road) => {
          const cls = road.contents.selectedSubjects[semester]?.[
            classIndex
          ] as unknown as Record<string, unknown> | undefined;
          if (cls === undefined) {
            return false;
          }
          for (const attr of attrs) {
            cls[attr] = vals[attr];
          }
          cls.units = vals.units;
        });
      apply(after);
      this.customClassEditing = undefined;
      history.record(
        `Edited ${newClass.subject_id}`,
        () => apply(before),
        () => apply(after),
        roadID,
      );
    },

    moveClass({
      currentClass,
      classIndex,
      semester,
    }: {
      currentClass: SelectedSubject;
      classIndex: number;
      semester: number;
    }) {
      const roadID = this.activeRoad;
      const fromSemester = currentClass.semester;
      this.moveClassRaw(roadID, fromSemester, classIndex, semester);
      const toIndex =
        this.roads[roadID].contents.selectedSubjects[semester].length - 1;
      history.record(
        `Moved ${currentClass.subject_id} to ${bucketName(semester)}`,
        () =>
          this.moveClassRaw(
            roadID,
            semester,
            toIndex,
            fromSemester,
            classIndex,
          ),
        () => this.moveClassRaw(roadID, fromSemester, classIndex, semester),
        roadID,
      );
    },

    /**
     * Low-level warning-override toggle, located by (semester, index)
     * rather than object identity; see finishEditCustomClass.
     */
    setOverrideWarningsRaw(
      roadID: string,
      semester: number,
      classIndex: number,
      override: boolean,
    ) {
      this.mutateRoad(roadID, "all", (road) => {
        const cls = road.contents.selectedSubjects[semester]?.[classIndex];
        if (cls === undefined) {
          return false;
        }
        cls.overrideWarnings = override;
      });
    },

    overrideWarnings(payload: {
      classInfo: SelectedSubject;
      override: boolean;
    }) {
      const roadID = this.activeRoad;
      const road = this.roads[roadID];
      if (road === undefined) {
        return;
      }
      const semester = payload.classInfo.semester;
      const classIndex = road.contents.selectedSubjects[semester].indexOf(
        payload.classInfo,
      );
      if (classIndex < 0) {
        return;
      }
      const before = payload.classInfo.overrideWarnings;
      if (before === payload.override) {
        return;
      }
      this.setOverrideWarningsRaw(
        roadID,
        semester,
        classIndex,
        payload.override,
      );
      history.record(
        payload.override ? "Overrode warnings" : "Restored warnings",
        () => this.setOverrideWarningsRaw(roadID, semester, classIndex, before),
        () =>
          this.setOverrideWarningsRaw(
            roadID,
            semester,
            classIndex,
            payload.override,
          ),
        roadID,
      );
    },

    /** Low-level progress-assertion write; `undefined` deletes. No history recording. */
    setProgressAssertionRaw(
      roadID: string,
      uniqueKey: string,
      value: ProgressAssertion | undefined,
    ) {
      this.mutateRoad(roadID, "all", (road) => {
        if (value === undefined) {
          delete road.contents.progressAssertions[uniqueKey];
        } else {
          road.contents.progressAssertions[uniqueKey] = clone(value);
        }
      });
    },

    setPASubstitutions({
      uniqueKey,
      newReqs,
    }: {
      uniqueKey: string;
      newReqs: string[];
    }) {
      const roadID = this.activeRoad;
      const road = this.roads[roadID];
      if (road === undefined) {
        return;
      }
      const prior = road.contents.progressAssertions[uniqueKey];
      const priorSnapshot = prior === undefined ? undefined : clone(prior);
      const next: ProgressAssertion = { substitutions: newReqs };
      this.setProgressAssertionRaw(roadID, uniqueKey, next);
      history.record(
        "Substituted requirement",
        () => this.setProgressAssertionRaw(roadID, uniqueKey, priorSnapshot),
        () => this.setProgressAssertionRaw(roadID, uniqueKey, next),
        roadID,
      );
    },

    setPAIgnore({
      uniqueKey,
      isIgnored,
    }: {
      uniqueKey: string;
      isIgnored: boolean;
    }) {
      const roadID = this.activeRoad;
      const road = this.roads[roadID];
      if (road === undefined) {
        return;
      }
      const prior = road.contents.progressAssertions[uniqueKey];
      const priorSnapshot = prior === undefined ? undefined : clone(prior);
      let next: ProgressAssertion | undefined;
      if (isIgnored) {
        next = { ...prior, ignore: true };
      } else if (prior?.substitutions !== undefined) {
        // Unignore but keep an existing substitution.
        next = { substitutions: prior.substitutions };
      } else {
        // Nothing else to keep: drop it.
        next = undefined;
      }
      this.setProgressAssertionRaw(roadID, uniqueKey, next);
      history.record(
        isIgnored ? "Ignored requirement" : "Restored requirement",
        () => this.setProgressAssertionRaw(roadID, uniqueKey, priorSnapshot),
        () => this.setProgressAssertionRaw(roadID, uniqueKey, next),
        roadID,
      );
    },

    removeProgressAssertion(uniqueKey: string) {
      const roadID = this.activeRoad;
      const road = this.roads[roadID];
      if (road === undefined) {
        return;
      }
      const prior = road.contents.progressAssertions[uniqueKey];
      if (prior === undefined) {
        return;
      }
      const priorSnapshot = clone(prior);
      this.setProgressAssertionRaw(roadID, uniqueKey, undefined);
      history.record(
        "Removed requirement override",
        () => this.setProgressAssertionRaw(roadID, uniqueKey, priorSnapshot),
        () => this.setProgressAssertionRaw(roadID, uniqueKey, undefined),
        roadID,
      );
    },

    setUnretrieved(roadIDs: string[]) {
      this.unretrieved = roadIDs;
    },

    setRetrieved(roadID: string) {
      const roadIDIndex = this.unretrieved.indexOf(roadID);
      if (roadIDIndex >= 0) {
        this.unretrieved.splice(roadIDIndex, 1);
      }
    },

    parseGenericCourses() {
      this.genericCourses = markRaw(
        parseGenericCourses(this.subjectsInfo as Subject[]),
      );
    },

    parseGenericIndex() {
      this.genericIndex = buildIndex(this.genericCourses as Subject[]);
    },

    parseSubjectsIndex() {
      this.subjectsIndex = buildIndex(this.subjectsInfo as Subject[]);
    },

    /** Jump to a crumb in the trail without discarding the rest of it. */
    setActiveClass(index: number) {
      if (index >= 0 && index < this.classInfoStack.length) {
        this.activeClassIndex = index;
      }
    },

    pushClassStack(id: string) {
      // Before the catalog loads any id may be real; the detail shows a
      // loading state and applyCatalog drops the unknown ones.
      if (
        this.subjectsLoaded &&
        !(id in this.subjectsIndex) &&
        !(id in this.genericIndex)
      ) {
        return;
      }
      // navigating to the class you're already on is a no-op
      if (this.classInfoStack[this.activeClassIndex] === id) {
        return;
      }
      // Browser-history semantics: navigating onward from an earlier crumb
      // drops the forward trail.
      this.classInfoStack.splice(this.activeClassIndex + 1);
      this.classInfoStack.push(id);
      this.activeClassIndex = this.classInfoStack.length - 1;
      // Bounded: the oldest crumbs fall off the front.
      const MAX_TRAIL = 6;
      if (this.classInfoStack.length > MAX_TRAIL) {
        const overflow = this.classInfoStack.length - MAX_TRAIL;
        this.classInfoStack.splice(0, overflow);
        this.activeClassIndex = Math.max(0, this.activeClassIndex - overflow);
      }
    },

    /** Drop trail entries the catalog doesn't have, keeping the open one. */
    dropUnknownClasses() {
      const open = this.classInfoStack[this.activeClassIndex];
      const known = this.classInfoStack.filter(
        (id) => id in this.subjectsIndex || id in this.genericIndex,
      );
      if (known.length === this.classInfoStack.length) {
        return;
      }
      this.classInfoStack = known;
      const index = known.indexOf(open);
      this.activeClassIndex =
        index >= 0 ? index : Math.max(0, known.length - 1);
    },

    removeClass({
      classInfo,
      classIndex,
    }: {
      classInfo: SelectedSubject;
      classIndex: number;
    }) {
      const roadID = this.activeRoad;
      const semester = classInfo.semester;
      const bucket = this.roads[roadID]?.contents.selectedSubjects[semester];
      if (bucket === undefined) {
        return;
      }
      if (bucket[classIndex] !== classInfo) {
        // A stale index (a second click before the term re-rendered) would
        // remove the wrong class; find this one, or do nothing.
        classIndex = bucket.indexOf(classInfo);
        if (classIndex < 0) {
          return;
        }
      }
      const snapshot = clone(classInfo);
      this.spliceClassRaw(roadID, semester, classIndex, 1);
      history.record(
        `Removed ${classInfo.subject_id} from ${bucketName(semester)}`,
        () =>
          this.spliceClassRaw(roadID, semester, classIndex, 0, clone(snapshot)),
        () => this.spliceClassRaw(roadID, semester, classIndex, 1),
        roadID,
      );
    },

    removeReq(event: string) {
      const roadID = this.activeRoad;
      if (!(roadID in this.roads)) {
        // No active road: drop the remove.
        return;
      }
      const reqIndex =
        this.roads[roadID].contents.coursesOfStudy.indexOf(event);
      if (reqIndex === -1) {
        console.warn(
          "Attempted to remove a requirement not in the requirements list.",
        );
        return;
      }
      this.removeReqRaw(roadID, event);
      history.record(
        `Removed ${useAuditStore().programTitle(event)}`,
        () => this.addReqRaw(roadID, event),
        () => this.removeReqRaw(roadID, event),
        roadID,
      );
    },

    /** Point history captured under `oldid` at the road now at `newid`. */
    aliasRoadKey(oldid: string, newid: string) {
      roadIdAlias.set(oldid, newid);
    },

    resetID({ oldid, newid }: { oldid: string; newid: string | number }) {
      newid = newid.toString();
      if (!(oldid in this.roads)) {
        // Already renamed or deleted; copying would add an empty entry.
        return;
      }
      this.roads[newid] = this.roads[oldid];
      if (this.activeRoad === oldid) {
        this.activeRoad = newid;
      }
      delete this.roads[oldid];
      // History closures that captured the old key resolve to the new one
      // (see roadIdAlias).
      roadIdAlias.set(oldid, newid);
      const migrationIndex = this.roadsToMigrate.indexOf(oldid);
      if (migrationIndex >= 0) {
        this.roadsToMigrate.splice(migrationIndex, 1, newid);
      }
      this.notifyRoadChange({ fulfillment: "none", save: false });
    },

    setActiveRoad(activeRoad: string) {
      this.activeRoad = activeRoad;
    },

    setHideIAP(value: boolean) {
      this.hideIAP = value;
      writeRawFlag(STORAGE_KEYS.hideIAP, value);
    },

    setRoadProp<K extends keyof Road>({
      id,
      prop,
      value,
      ignoreSet,
    }: {
      id: string;
      prop: K;
      value: Road[K];
      ignoreSet: boolean;
    }) {
      const roadID = this.liveRoadKey(id);
      const road = this.roads[roadID];
      if (road === undefined) {
        // Deleted before an in-flight save resolved.
        return;
      }
      (road as unknown as Record<string, unknown>)[prop] = value;
      this.notifyRoadChange({
        fulfillment: prop !== "contents" ? "none" : "all",
        save: !ignoreSet,
        roadID,
      });
    },

    setRoad({
      id,
      road,
      ignoreSet,
    }: {
      id: string;
      road: Road;
      ignoreSet: boolean;
    }) {
      this.roads[id] = road;
      this.notifyRoadChange({
        fulfillment: this.activeRoad !== id ? "none" : "all",
        save: !ignoreSet,
        roadID: id,
      });
    },

    setRoadName({ id, name }: { id: string; name: string }) {
      const previousName = this.roads[id].name;
      this.setRoadNameRaw(id, name);
      if (previousName !== name) {
        history.record(
          `Renamed road to “${name}”`,
          () => this.setRoadNameRaw(id, previousName),
          () => this.setRoadNameRaw(id, name),
          id,
        );
      }
    },

    setRoadNameRaw(id: string, name: string) {
      this.mutateRoad(id, "none", (road) => {
        road.name = name;
      });
    },

    /** Not deep-reactive: the catalog is replaced wholesale, and proxies
     *  made every full-catalog scan pay per field read. */
    setSubjectsInfo(data: Subject[]) {
      this.subjectsInfo = markRaw(toRaw(data));
    },

    setCurrentSemester(sem: number) {
      this.currentSemester = Math.max(1, sem);
    },

    /** Low-level manual-progress write; `undefined` clears. No history recording. */
    setProgressOverrideRaw(
      roadID: string,
      listID: string,
      value: number | undefined,
    ) {
      this.mutateRoad(roadID, "all", (road) => {
        if (value === undefined) {
          delete road.contents.progressOverrides[listID];
        } else {
          road.contents.progressOverrides[listID] = value;
        }
      });
    },

    /**
     * A typed count, written to both the assertion's override and the
     * deprecated progressOverrides (which the old CourseRoad reads; see
     * lib/roads.ts reconcileManualProgress). Replaces chosen subjects; 0
     * (ignored by the server) clears.
     */
    updateProgress({ listID, progress }: { listID: string; progress: number }) {
      this.replaceRequirementAssertion(
        listID,
        progress > 0 ? { override: progress } : undefined,
        progress > 0 ? progress : undefined,
        "Set manual progress",
      );
    },

    /** Subjects counted toward a plain-string requirement, as a
     *  substitution. Replaces a typed count; none clears (an empty
     *  substitution would mark it fulfilled). */
    chooseRequirementSubjects({
      listID,
      subjects,
    }: {
      listID: string;
      subjects: string[];
    }) {
      this.replaceRequirementAssertion(
        listID,
        subjects.length > 0 ? { substitutions: [...subjects] } : undefined,
        undefined,
        "Chose subjects for a requirement",
      );
    },

    /** Set a requirement's assertion and progressOverrides entry, as one
     *  undo step. */
    replaceRequirementAssertion(
      listID: string,
      next: ProgressAssertion | undefined,
      nextCount: number | undefined,
      label: string,
    ) {
      const roadID = this.activeRoad;
      const road = this.roads[roadID];
      if (road === undefined) {
        return;
      }
      const prior = road.contents.progressAssertions[listID];
      const priorSnapshot = prior === undefined ? undefined : clone(prior);
      const priorCount = road.contents.progressOverrides[listID];
      const set = (
        assertion: ProgressAssertion | undefined,
        count: number | undefined,
      ) => {
        // The live road: a retrieval or update_local replaces the object.
        const live = this.roads[this.liveRoadKey(roadID)];
        if (live === undefined) {
          return;
        }
        if (live.contents.progressOverrides[listID] !== count) {
          this.setProgressOverrideRaw(roadID, listID, count);
        }
        this.setProgressAssertionRaw(roadID, listID, assertion);
      };
      set(next, nextCount);
      history.record(
        label,
        () => set(priorSnapshot, priorCount),
        () => set(next, nextCount),
        roadID,
      );
    },

    setFromLocalStorage(localStore: Record<string, unknown>) {
      // The blob is untrusted (hand-editable); sanitized here at the sink.
      // The cast is the validated boundary: $patch's deep-partial type
      // cannot express the rebuilt fields.
      const clean = sanitizePersistedStore(localStore);
      // The live catalog may already be applied (Colada's cache restores
      // first). $patch replaces arrays but merges the index maps, which
      // would leave stale indices; keep the live catalog.
      if (this.subjectsLoaded) {
        delete clean.subjectsInfo;
        delete clean.subjectsIndex;
        delete clean.genericCourses;
        delete clean.genericIndex;
      }
      for (const key of ["subjectsInfo", "genericCourses"] as const) {
        const list = clean[key];
        if (Array.isArray(list)) {
          clean[key] = markRaw(list);
        }
      }
      // eslint-disable-next-line no-restricted-syntax
      this.$patch(clean as never);
    },

    setThemeMode(mode: ThemeMode) {
      this.themeMode = mode;
      persistSetting("themeMode", mode);
    },

    setPanelSide(side: PanelSide) {
      this.panelSide = side;
      persistSetting("panelSide", side);
    },

    setRoadLayout(layout: RoadLayout) {
      this.roadLayout = layout;
      persistSetting("roadLayout", layout);
    },

    setPrereqHighlight(mode: PrereqHighlight) {
      this.prereqHighlight = mode;
      persistSetting("prereqHighlight", mode);
    },

    /* Catalog: fetched by queries/catalog.ts, applied here */

    applyCatalog(subjects: Subject[]) {
      this.subjectsLoaded = true;
      this.setSubjectsInfo(subjects);
      this.parseGenericCourses();
      this.parseGenericIndex();
      this.parseSubjectsIndex();
      this.dropUnknownClasses();
      for (const roadID of this.roadsToMigrate) {
        this.migrateOldSubjects(roadID);
      }
      this.roadsToMigrate = [];
    },

    waitAndMigrateOldSubjects(roadID: string) {
      if (this.subjectsLoaded) {
        this.migrateOldSubjects(roadID);
      } else {
        // Queued until applyCatalog drains it once the catalog lands.
        this.roadsToMigrate.push(roadID);
      }
    },

    addAtPlaceholder(index: number) {
      if (this.itemAdding === undefined) {
        return;
      }
      let newClass: SelectedSubject;
      if (this.itemAdding.public === false) {
        // A custom activity
        newClass = {
          overrideWarnings: false,
          semester: index,
          title: this.itemAdding.title,
          subject_id: this.itemAdding.subject_id,
          units: this.itemAdding.total_units,
          in_class_hours: this.itemAdding.in_class_hours,
          out_of_class_hours: this.itemAdding.out_of_class_hours,
          custom_color: this.itemAdding.custom_color,
          public: false,
        };
      } else {
        // A catalog subject
        newClass = {
          overrideWarnings: false,
          semester: index,
          title: this.itemAdding.title,
          subject_id: this.itemAdding.subject_id,
          units: this.itemAdding.total_units,
        };
      }
      this.addClass(newClass);
      this.cancelAddFromCard();
    },
  },
});

// Before a history entry replays, switch to the road it edits (alias
// resolved). Registered here because courseData imports history, not the
// reverse.
setHistoryRoadFocus((roadID) => {
  const store = useCourseDataStore();
  const live = store.liveRoadKey(roadID);
  if (live in store.roads && store.activeRoad !== live) {
    store.setActiveRoad(live);
  }
});

// Every storage write checks consent against this store's answer.
setConsentSource(() => useCourseDataStore().cookiesAllowed);
