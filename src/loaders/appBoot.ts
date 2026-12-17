/**
 * One-time boot for the (app) routes: restore state, resolve the road from
 * the URL, gate onboarding. A loader, since only a loader runs after the
 * initial navigation resolves; not lazy, since everything needs the road.
 */
import { ref } from "vue";
import { defineBasicLoader } from "vue-router/experimental";
import { useRouter, type RouteLocationNormalizedLoaded } from "vue-router";
import {
  STORAGE_KEYS,
  clearAppStorage,
  hasValue,
  readValue,
  writeValue,
} from "../lib/appStorage";
import { advanceSavedSemester, defaultCurrentSemester } from "../lib/offering";
import {
  loadPersistedStore,
  persistCurrentSemester,
  persistedCurrentSemester,
} from "../lib/persistedStore";
import { DEFAULT_ROAD_ID } from "../lib/roads";
import { flatten } from "../lib/types";
import { useAuditStore } from "../stores/audit";
import { useAuthStore } from "../stores/auth";
import { useCourseDataStore } from "../stores/courseData";

/** The shell watches this rather than calling the loader itself, which
 * only gets a resolved `to` by being attached to a route. */
export const shouldOpenOnboarding = ref(false);

// route.params is a union across every page (only /road and /explore
// carry a road segment), so "road" narrows it rather than reading it
// directly.
function routeRoad(to: RouteLocationNormalizedLoaded): string | undefined {
  return "road" in to.params ? to.params.road : undefined;
}

let booted = false;

export const useAppBootLoader = defineBasicLoader(async (to) => {
  if (booted) {
    return true;
  }
  booted = true;

  const store = useCourseDataStore();
  const auth = useAuthStore();
  const auditStore = useAuditStore();
  const router = useRouter();
  const isExplore = to.meta.mode === "explore";

  // CookieConsent applies the stored answer too, but it mounts after this
  // loader, and every consent-gated step below needs it now.
  const consent = readValue<string>(STORAGE_KEYS.consent);
  if (consent === "true") {
    store.allowCookies();
  } else if (consent === "optout") {
    store.disallowCookies();
  } else if (hasValue(STORAGE_KEYS.accessInfo)) {
    // A stored login implies consent (see getAuthorizationToken); applied
    // here so the snapshot below restores too.
    store.allowCookies();
  }

  // A stored version that differs resets local state. An absent one is
  // stamped without a reset: the stamp is written only on consented boots,
  // so treating absence as a change wiped flags written before consent.
  const storedVersion = readValue<string>(STORAGE_KEYS.versionNumber);
  if (store.cookiesAllowed && storedVersion !== store.versionNumber) {
    if (storedVersion !== undefined) {
      console.warn("Warning: the version number has changed.");
      clearAppStorage();
    }
    writeValue(STORAGE_KEYS.versionNumber, store.versionNumber);
  }

  // The stored choice, moved up to today's term, wins over the clock-derived
  // default; logged in, a later verify() replaces it with the server's value.
  const savedSemester = persistedCurrentSemester();
  if (savedSemester === undefined) {
    store.setCurrentSemester(defaultCurrentSemester());
  } else {
    // Save the advanced value so the next advance starts from this term.
    const advanced = advanceSavedSemester(savedSemester);
    store.setCurrentSemester(advanced);
    if (advanced !== savedSemester && store.cookiesAllowed) {
      persistCurrentSemester(advanced);
    }
  }

  // auth.loggedIn isn't set until auth.restoreFromStorage() runs below,
  // so accessInfo stands in as the synchronous "is this a returning
  // logged-in session" check.
  const persisted = loadPersistedStore();
  if (
    persisted !== undefined &&
    store.cookiesAllowed &&
    hasValue(STORAGE_KEYS.accessInfo)
  ) {
    store.setFromLocalStorage(persisted);
  }

  // Hydrate the logged-out roads (and start the logged-in sync) before
  // anything reads store.roads.
  const roadRequested = routeRoad(to);
  auth.restoreFromStorage(roadRequested);

  if (roadRequested !== undefined && roadRequested in store.roads) {
    store.setActiveRoad(roadRequested);
  } else if (!hasValue(STORAGE_KEYS.accessInfo) && !isExplore) {
    // Missing or unknown id on /road rewrites to the road shown. /explore
    // skips this so a stale id does not bounce the student out of
    // exploring.
    void router.replace({
      name: "/(app)/road/[[road]]",
      params: { road: store.activeRoad },
      query: to.query,
    });
  }

  auditStore.updateFulfillment("all");

  // First-run onboarding: a fresh, logged-out visitor with the untouched
  // default road who hasn't seen it before.
  if (
    !hasValue(STORAGE_KEYS.accessInfo) &&
    !isExplore &&
    readValue<string>(STORAGE_KEYS.hasOnboarded) !== "true" &&
    readValue<string>(STORAGE_KEYS.hasLoggedIn) !== "true" &&
    store.activeRoad === DEFAULT_ROAD_ID &&
    flatten(store.roads[DEFAULT_ROAD_ID]?.contents.selectedSubjects ?? [])
      .length === 0 &&
    !(import.meta.env.DEV && window.location.search.includes("demo"))
  ) {
    shouldOpenOnboarding.value = true;
  }

  auth.attemptLogin();

  return true;
});
