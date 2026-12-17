/**
 * Origin-isolated app storage: localStorage only, never cookies. A cookie
 * set with `Domain=.mit.edu` from any MIT subdomain reaches this origin,
 * so cookie-held state (the FireRoad token, the schema version that
 * triggers a reset) was attacker-writable. localStorage is origin-keyed.
 * Entries carry their own expiry, enforced on read.
 */

/** Every key this app owns. Used to clear storage on opt-out and logout. */
export const STORAGE_KEYS = {
  /** Full courseData snapshot. "courseRoadStore" is the old app's key. */
  store: "courseRoadState",
  /** FireRoad OAuth payload, including the bearer token. */
  accessInfo: "accessInfo",
  /** Roads created while logged out, awaiting a cloud id. */
  newRoads: "newRoads",
  /** Whether the user has ever logged in (drives the auto-login redirect). */
  hasLoggedIn: "hasLoggedIn",
  /** Storage-consent answer: "true" | "optout". */
  consent: "dismissedCookies",
  /** Per-tab agent ids for FireRoad conflict detection. */
  tabs: "tabs",
  /** Scratch key for claimTabID's retry-on-collision check (agent.ts). */
  tabClaim: "tabClaimToken",
  /** Schema version; a mismatch resets local state. */
  versionNumber: "versionNumber",
  hasOnboarded: "hasOnboarded",
  /** Set once Settings has been opened; clears its button's dot. */
  seenSettingsNotice: "seenSettingsNotice",
  dismissedMobileNotice: "dismissedMobileNotice",
  hideIAP: "hideIAP",
  showFifthYear: "showFifthYear",
  /** Term indices the student folded to a one-line summary. */
  collapsedTerms: "collapsedTerms",
  /** Whether the progress panel is folded to a rail (desktop only). */
  panelCollapsed: "panelCollapsed",
  /** Subject notes taken while logged out; merged into FireRoad on login. */
  notes: "subjectNotes",
  /** Favorite subjects saved while logged out; merged into FireRoad on login. */
  favorites: "favoriteSubjects",
  /** Set once the legacy cookie migration has run; see legacyStorage.ts. */
  migrated: "storageMigrated",
  /** Whether this browser used the old CourseRoad; see recordOldAppUse. */
  usedOldApp: "usedOldApp",
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

/**
 * Keys that survive every clear, including opt-out, and are written
 * regardless of consent. Clearing the migration or old-app marker would
 * re-read a domain cookie this origin cannot delete. Consent and the
 * Settings dot are answered once per browser.
 */
const DURABLE_KEYS: ReadonlySet<StorageKey> = new Set([
  STORAGE_KEYS.migrated,
  STORAGE_KEYS.consent,
  STORAGE_KEYS.usedOldApp,
  STORAGE_KEYS.seenSettingsNotice,
]);

/** Interface preferences and dismissals: kept before the student answers
 *  the storage question, never after an opt-out. */
const PREF_KEYS: ReadonlySet<StorageKey> = new Set([
  STORAGE_KEYS.hideIAP,
  STORAGE_KEYS.showFifthYear,
  STORAGE_KEYS.collapsedTerms,
  STORAGE_KEYS.panelCollapsed,
  STORAGE_KEYS.hasOnboarded,
  STORAGE_KEYS.dismissedMobileNotice,
]);

/**
 * What storage may hold, by consent: "pref" (interface preferences, kept
 * until an opt-out) or "data" (roads, login, notes; only after consent).
 */
export type StorageClass = "pref" | "data";

let consentSource: () => boolean | undefined = () => undefined;

/** Wire the live consent answer (true, false = opted out, undefined =
 *  unanswered). The app store does this once. */
export function setConsentSource(source: () => boolean | undefined): void {
  consentSource = source;
}

/** The one consent rule every storage write goes through. */
export function storageAllowed(kind: StorageClass): boolean {
  const consent = consentSource();
  return kind === "pref" ? consent !== false : consent === true;
}

function keyAllowed(key: StorageKey): boolean {
  return (
    DURABLE_KEYS.has(key) ||
    storageAllowed(PREF_KEYS.has(key) ? "pref" : "data")
  );
}

/** Envelope written for every entry, so expiry can be enforced on read. */
interface Entry {
  v: unknown;
  /** Epoch ms after which the entry is treated as absent; 0 = no expiry. */
  e: number;
}

function isEntry(value: unknown): value is Entry {
  return (
    typeof value === "object" &&
    value !== null &&
    "v" in value &&
    "e" in value &&
    typeof (value as Entry).e === "number"
  );
}

/**
 * Read a stored value; undefined when absent, unparseable, or expired.
 * Storage access itself can throw, so every path is guarded.
 */
export function readValue<T>(key: StorageKey): T | undefined {
  let raw: string | null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    return undefined;
  }
  if (raw === null) {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isEntry(parsed)) {
    // Written by an older build, or hand-edited. Treat as absent.
    return undefined;
  }
  if (parsed.e !== 0 && Date.now() > parsed.e) {
    removeValue(key);
    return undefined;
  }
  return parsed.v as T;
}

/**
 * Write a value, optionally expiring after `ttlMs`, if consent allows
 * this key (see storageAllowed). Failures are ignored.
 */
export function writeValue(
  key: StorageKey,
  value: unknown,
  ttlMs?: number,
): void {
  if (keyAllowed(key)) {
    writeEntry(key, value, ttlMs);
  }
}

/**
 * Write without the consent check. Only for carrying over what the student
 * stored under the old cookie scheme (legacyStorage), before consent is known.
 */
export function migrateValue(key: StorageKey, value: unknown): void {
  writeEntry(key, value);
}

function writeEntry(key: StorageKey, value: unknown, ttlMs?: number): void {
  const entry: Entry = {
    v: value,
    e: ttlMs === undefined ? 0 : Date.now() + ttlMs,
  };
  try {
    localStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // Quota exceeded or storage unavailable.
  }
}

export function removeValue(key: StorageKey): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage unavailable; nothing to remove.
  }
}

/**
 * Read a raw-string boolean flag. hideIAP and showFifthYear predate the
 * Entry envelope and existing browsers hold them as bare "true"/"false"
 * strings, so these keys keep that byte format. Never route them through
 * readValue.
 */
export function readRawFlag(key: StorageKey): boolean {
  try {
    return localStorage.getItem(key) === "true";
  } catch {
    // Storage access can throw; an unreadable flag is off.
    return false;
  }
}

/** Write a raw-string boolean flag (same legacy byte format), if consent allows. */
export function writeRawFlag(key: StorageKey, value: boolean): void {
  if (!keyAllowed(key)) {
    return;
  }
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Storage unavailable; the toggle still applies for the session.
  }
}

/** Whether a live (unexpired) value exists for `key`. */
export function hasValue(key: StorageKey): boolean {
  return readValue(key) !== undefined;
}

/**
 * Whether any bytes exist for `key`, readable or not. Restore paths use
 * this to tell "nothing saved" from "saved but unreadable".
 */
export function hasRawValue(key: StorageKey): boolean {
  try {
    return localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

/**
 * Drop the app's user data (opt-out, logout, version reset). Unsynced
 * `newRoads` are the student's own work, so only an explicit opt-out
 * (`alsoWipeUnsyncedRoads`) removes them.
 */
export function clearAppStorage(options?: {
  alsoWipeUnsyncedRoads?: boolean;
}): void {
  for (const key of Object.values(STORAGE_KEYS)) {
    if (DURABLE_KEYS.has(key)) {
      continue;
    }
    if (
      key === STORAGE_KEYS.newRoads &&
      options?.alsoWipeUnsyncedRoads !== true
    ) {
      continue;
    }
    removeValue(key);
  }
}

/** FireRoad's web token lifetime (TOKEN_EXPIRY_WEB, 6e5 s). The old app's
 *  three days dropped logins FireRoad still accepted. */
export const ACCESS_INFO_TTL_MS = 600_000 * 1000;

/**
 * Local-state schema version. A mismatch resets local state, so it is
 * written only by this app, never from an untrusted source.
 */
export const APP_VERSION = "1.0.0";
