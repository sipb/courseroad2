/**
 * Moves legacy cookie state into origin-isolated storage. After this and
 * recordOldAppUse the app never reads `document.cookie`. Flags move once;
 * roads are checked on every boot, since the old app may still be in use.
 *
 * Data migrates, authority does not, since a planted cookie cannot be
 * told from a real one: the bearer token, the schema version, and the
 * login and consent flags are dropped. Logged-out roads are migrated
 * through the same validator, since losing them is the worse failure; a
 * planted one can add a road but never replace the student's edits.
 *
 * Cookies are never deleted: the old app on this origin still reads them,
 * and clears localStorage when its versionNumber cookie is missing.
 */

import {
  APP_VERSION,
  STORAGE_KEYS,
  hasRawValue,
  migrateValue,
  readValue,
  writeValue,
} from "./appStorage";
import { cookies } from "./cookies";
import { sanitizeRoadMap } from "./persistedStore";
import { DEFAULT_ROAD_ID, isPristineRoad, uniqueRoadName } from "./roads";
import type { Road } from "./types";

/** Cosmetic "already seen it" flags. Worst case they hide a one-off notice. */
const STRING_KEYS = [STORAGE_KEYS.hasOnboarded] as const;

/** Where a cookie road was imported to. `kept` is the hash of the copy as
 *  stored, which differs from the cookie's when the name was taken. */
interface ImportedRoad {
  id: string;
  hash: string;
  kept: string;
}

/** cyrb53 over the name and contents: a hash, because the record outlives
 *  an opt-out and must not hold the plan itself. */
function roadHash(road: Road): string {
  const text = JSON.stringify([road.name, road.contents]);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ (h2 >>> 13);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ (h1 >>> 13);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * Bring in roads the old app saved since the last boot. A road already
 * imported is skipped even if deleted here since. One the old app changed
 * updates its copy if that is untouched, else arrives as a new road.
 */
function importCookieRoads(): void {
  if (readValue<string>(STORAGE_KEYS.consent) === "optout") {
    return;
  }
  const cookieRoads = sanitizeRoadMap(cookies.get(STORAGE_KEYS.newRoads));
  if (cookieRoads === undefined) {
    return;
  }
  const stored = readValue<Record<string, Road>>(STORAGE_KEYS.newRoads);
  if (stored === undefined && hasRawValue(STORAGE_KEYS.newRoads)) {
    // Unreadable saved roads: writing here would destroy them.
    return;
  }
  const roads: Record<string, Road> = { ...stored };
  const readable = sanitizeRoadMap(stored) ?? {};
  const imported = new Map(
    Object.entries(
      readValue<Record<string, ImportedRoad>>(STORAGE_KEYS.importedRoads) ?? {},
    ),
  );
  let recorded = false;
  let added = false;

  for (const [cookieID, road] of Object.entries(cookieRoads)) {
    if (cookieID === DEFAULT_ROAD_ID && isPristineRoad(road)) {
      continue;
    }
    const hash = roadHash(road);
    const last = imported.get(cookieID);
    if (last?.hash === hash) {
      continue;
    }
    recorded = true;
    // Imported before this record was kept.
    const held = Object.keys(readable).find(
      (id) => roadHash(readable[id]) === hash,
    );
    if (held !== undefined) {
      imported.set(cookieID, { id: held, hash, kept: hash });
      continue;
    }
    const untouched =
      last !== undefined &&
      last.id in readable &&
      roadHash(readable[last.id]) === last.kept;
    let id = untouched ? last.id : cookieID;
    if (untouched) {
      delete readable[id];
    } else {
      for (let n = 0; id in roads; n++) {
        id = `$${n}$`;
      }
    }
    road.name = uniqueRoadName(readable, road.name);
    roads[id] = road;
    readable[id] = road;
    imported.set(cookieID, { id, hash, kept: roadHash(road) });
    added = true;
  }

  if (added) {
    migrateValue(STORAGE_KEYS.newRoads, roads);
    const written = readValue<Record<string, Road>>(STORAGE_KEYS.newRoads);
    if (Object.keys(roads).some((id) => !(id in (written ?? {})))) {
      // Storage is full; try again next boot.
      return;
    }
  }
  if (recorded) {
    writeValue(STORAGE_KEYS.importedRoads, Object.fromEntries(imported));
  }
}

/** Copy legacy cookie state into localStorage: flags once, roads whenever
 *  the old app has saved new ones. */
export function migrateLegacyCookies(): void {
  importCookieRoads();
  if (readValue<boolean>(STORAGE_KEYS.migrated) === true) {
    return;
  }

  for (const key of STRING_KEYS) {
    const value = cookies.get(key);
    if (typeof value === "string" && value !== "") {
      migrateValue(key, value);
    }
  }

  // Written from the constant, never from the cookie: a planted mismatch
  // would trigger the local-state reset on the next boot.
  migrateValue(STORAGE_KEYS.versionNumber, APP_VERSION);

  // accessInfo, hasLoggedIn, consent and tab ids are not carried over.

  writeValue(STORAGE_KEYS.migrated, true);
}

/** The old app's snapshot key; it loads the value as its whole state. */
export const LEGACY_STORE_KEY = "courseRoadStore";

/** Cookies only the old app sets; this app never writes cookies. */
const OLD_APP_COOKIES = [
  "versionNumber",
  "dismissedCookies",
  "hasLoggedIn",
  "newRoads",
  "accessInfo",
  "has_set_year",
] as const;

/**
 * Record, once per browser, whether the old CourseRoad ran here. A planted
 * cookie can at most pick the classic layout. Run after
 * separateStoreSnapshot, so a snapshot this app wrote does not count.
 */
export function recordOldAppUse(): void {
  if (readValue<boolean>(STORAGE_KEYS.usedOldApp) !== undefined) {
    return;
  }
  let oldSnapshot = false;
  try {
    oldSnapshot = localStorage.getItem(LEGACY_STORE_KEY) !== null;
  } catch {
    // Storage unavailable; the cookies still answer.
  }
  const used = oldSnapshot || OLD_APP_COOKIES.some((key) => cookies.isKey(key));
  writeValue(STORAGE_KEYS.usedOldApp, used);
}

/**
 * Keep this app's snapshot off the old app's key. Adopts the old app's
 * snapshot when this app has none, and moves out one this app wrote there
 * (it has one of this app's settings, or no roads).
 */
export function separateStoreSnapshot(): void {
  let raw: string | null;
  try {
    raw = localStorage.getItem(LEGACY_STORE_KEY);
  } catch {
    return;
  }
  if (raw === null) {
    return;
  }
  let blob: unknown;
  try {
    blob = JSON.parse(raw);
  } catch {
    return;
  }
  if (typeof blob !== "object" || blob === null || Array.isArray(blob)) {
    return;
  }
  const writtenHere =
    "themeMode" in blob ||
    "panelSide" in blob ||
    "roadLayout" in blob ||
    "prereqHighlight" in blob ||
    !("roads" in blob);
  try {
    if (localStorage.getItem(STORAGE_KEYS.store) === null) {
      localStorage.setItem(STORAGE_KEYS.store, raw);
    }
    if (writtenHere) {
      localStorage.removeItem(LEGACY_STORE_KEY);
    }
  } catch {
    // Storage unavailable; both keys stay as they were.
  }
}
