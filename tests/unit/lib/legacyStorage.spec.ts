// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  APP_VERSION,
  STORAGE_KEYS,
  readValue,
} from "../../../src/lib/appStorage";
import { cookies } from "../../../src/lib/cookies";
import {
  LEGACY_STORE_KEY,
  migrateLegacyCookies,
  recordOldAppUse,
  separateStoreSnapshot,
} from "../../../src/lib/legacyStorage";

function clearCookies() {
  for (const key of cookies.keys()) {
    cookies.remove(key);
  }
}

afterEach(() => {
  localStorage.clear();
  clearCookies();
});

const road = {
  downloaded: "2026-08-01T00:00:00.000Z",
  changed: "2026-08-01T00:00:00.000Z",
  name: "Cookie road",
  agent: "",
  contents: {
    coursesOfStudy: ["girs"],
    selectedSubjects: [
      {
        subject_id: "8.01",
        title: "Physics I",
        semester: 1,
        overrideWarnings: false,
      },
    ],
    progressOverrides: {},
    progressAssertions: {},
  },
};

describe("migrateLegacyCookies", () => {
  it("moves the student's roads and cosmetic flags across", () => {
    cookies.set("hasOnboarded", "true");
    cookies.set("newRoads", { $0$: road });

    migrateLegacyCookies();

    expect(readValue(STORAGE_KEYS.hasOnboarded)).toBe("true");
    const roads = readValue<Record<string, typeof road>>(STORAGE_KEYS.newRoads);
    expect(Object.keys(roads ?? {})).toEqual(["$0$"]);
    // Roads arrive through the same validator the cookie path used.
    expect(roads?.$0$.contents.selectedSubjects).toHaveLength(16);
  });

  it("does NOT migrate accessInfo, so a planted token cannot cross over", () => {
    cookies.set("accessInfo", { access_token: "attacker-token" });

    migrateLegacyCookies();

    expect(readValue(STORAGE_KEYS.accessInfo)).toBeUndefined();
  });

  it("ignores a planted versionNumber, writing the real one instead", () => {
    // Honoring this would fire the version-change branch and wipe local
    // state on the next boot.
    cookies.set("versionNumber", "9.9.9-wipe");

    migrateLegacyCookies();

    expect(readValue(STORAGE_KEYS.versionNumber)).toBe(APP_VERSION);
  });

  it("does not carry over login or consent decisions", () => {
    cookies.set("hasLoggedIn", "true");
    cookies.set("dismissedCookies", "true");

    migrateLegacyCookies();

    expect(readValue(STORAGE_KEYS.hasLoggedIn)).toBeUndefined();
    expect(readValue(STORAGE_KEYS.consent)).toBeUndefined();
  });

  it("leaves legacy cookies in place for the old app on the same origin", () => {
    // The old app at courseroad.mit.edu/ shares these path=/ cookies.
    cookies.set("newRoads", { $0$: road });
    cookies.set("accessInfo", { access_token: "t" });
    cookies.set("versionNumber", "1.0.0");

    migrateLegacyCookies();

    expect(cookies.isKey("newRoads")).toBe(true);
    expect(cookies.isKey("accessInfo")).toBe(true);
    expect(cookies.isKey("versionNumber")).toBe(true);
  });

  it("moves flags once: one planted afterwards is never read", () => {
    migrateLegacyCookies();
    expect(readValue(STORAGE_KEYS.migrated)).toBe(true);

    cookies.set("hasOnboarded", "true");
    cookies.set("hasLoggedIn", "true");
    migrateLegacyCookies();

    expect(readValue(STORAGE_KEYS.hasOnboarded)).toBeUndefined();
    expect(readValue(STORAGE_KEYS.hasLoggedIn)).toBeUndefined();
  });

  it("skips malformed legacy values without throwing", () => {
    cookies.set("newRoads", "not-a-map");

    expect(() => migrateLegacyCookies()).not.toThrow();

    expect(readValue(STORAGE_KEYS.newRoads)).toBeUndefined();
  });
});

describe("roads the old app saves after the first visit here", () => {
  type Roads = Record<string, typeof road>;
  const roads = () => readValue<Roads>(STORAGE_KEYS.newRoads) ?? {};
  const names = () => Object.values(roads()).map((r) => r.name);
  const named = (name: string, subject = "8.01") => ({
    ...road,
    name,
    contents: {
      ...road.contents,
      selectedSubjects: [
        { ...road.contents.selectedSubjects[0], subject_id: subject },
      ],
    },
  });
  const save = (map: Roads) =>
    localStorage.setItem(
      STORAGE_KEYS.newRoads,
      JSON.stringify({ v: map, e: 0 }),
    );
  const boot = (cookie: Roads) => {
    cookies.set("newRoads", cookie);
    migrateLegacyCookies();
  };

  it("imports them although the migration already ran", () => {
    migrateLegacyCookies();
    boot({ $0$: named("Later") });
    expect(names()).toEqual(["Later"]);
  });

  it("adds beside a road made here, never over it", () => {
    migrateLegacyCookies();
    save({ $0$: named("Made here", "18.01") });
    boot({ $0$: named("Later") });
    expect(roads().$0$.name).toBe("Made here");
    expect(names()).toEqual(["Made here", "Later"]);
  });

  it("does not bring back a road deleted here", () => {
    boot({ $0$: named("Deleted") });
    save({});
    migrateLegacyCookies();
    expect(names()).toEqual([]);
  });

  it("updates an untouched import in place, renamed or not", () => {
    save({ $0$: named("Plan", "18.01") });
    boot({ $0$: named("Plan", "8.01") });
    expect(names()).toEqual(["Plan", "Plan (2)"]);
    boot({ $0$: named("Plan", "8.02") });
    expect(names()).toEqual(["Plan", "Plan (2)"]);
    expect(JSON.stringify(roads().$1$)).toContain("8.02");
    expect(JSON.stringify(roads().$0$)).toContain("18.01");
  });

  it("keeps both when the road was edited in each app", () => {
    boot({ $0$: named("Plan", "8.01") });
    save({ $0$: named("Plan", "18.01") });
    boot({ $0$: named("Plan", "8.02") });
    expect(names()).toEqual(["Plan", "Plan (2)"]);
    expect(JSON.stringify(roads().$0$)).toContain("18.01");
  });

  it("does not duplicate a road imported before the record existed", () => {
    boot({ $0$: named("Plan") });
    localStorage.removeItem(STORAGE_KEYS.importedRoads);
    migrateLegacyCookies();
    expect(names()).toEqual(["Plan"]);
  });

  it("imports nothing after an opt-out", () => {
    localStorage.setItem(
      STORAGE_KEYS.consent,
      JSON.stringify({ v: "optout", e: 0 }),
    );
    boot({ $0$: named("Later") });
    expect(localStorage.getItem(STORAGE_KEYS.newRoads)).toBeNull();
  });

  it("leaves unreadable saved roads alone", () => {
    localStorage.setItem(STORAGE_KEYS.newRoads, "{broken");
    boot({ $0$: named("Later") });
    expect(localStorage.getItem(STORAGE_KEYS.newRoads)).toBe("{broken");
  });
});

describe("separateStoreSnapshot", () => {
  const oldAppSnapshot = {
    loggedIn: true,
    cookiesAllowed: true,
    roads: { abc: road },
    subjectsInfo: [],
  };

  it("adopts the old app's snapshot without touching it", () => {
    const raw = JSON.stringify(oldAppSnapshot);
    localStorage.setItem(LEGACY_STORE_KEY, raw);

    separateStoreSnapshot();

    expect(localStorage.getItem(STORAGE_KEYS.store)).toBe(raw);
    expect(localStorage.getItem(LEGACY_STORE_KEY)).toBe(raw);
  });

  it("moves a snapshot this app wrote out of the old app's key", () => {
    // A partial settings write the old app would load as its whole state.
    const raw = JSON.stringify({ currentSemester: 1, themeMode: "dark" });
    localStorage.setItem(LEGACY_STORE_KEY, raw);

    separateStoreSnapshot();

    expect(localStorage.getItem(STORAGE_KEYS.store)).toBe(raw);
    expect(localStorage.getItem(LEGACY_STORE_KEY)).toBeNull();
  });

  it("never overwrites this app's own snapshot", () => {
    localStorage.setItem(
      STORAGE_KEYS.store,
      JSON.stringify({ themeMode: "light" }),
    );
    localStorage.setItem(LEGACY_STORE_KEY, JSON.stringify(oldAppSnapshot));

    separateStoreSnapshot();

    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.store)!)).toEqual({
      themeMode: "light",
    });
    expect(localStorage.getItem(LEGACY_STORE_KEY)).not.toBeNull();
  });

  it("ignores an unparseable legacy value", () => {
    localStorage.setItem(LEGACY_STORE_KEY, "{not json");

    expect(() => separateStoreSnapshot()).not.toThrow();

    expect(localStorage.getItem(STORAGE_KEYS.store)).toBeNull();
    expect(localStorage.getItem(LEGACY_STORE_KEY)).toBe("{not json");
  });
});

describe("recordOldAppUse", () => {
  it("records a browser the old app ran in, by its cookies", () => {
    cookies.set("versionNumber", "1.0.0");

    recordOldAppUse();

    expect(readValue(STORAGE_KEYS.usedOldApp)).toBe(true);
  });

  it("records the old app's snapshot as use", () => {
    localStorage.setItem(LEGACY_STORE_KEY, JSON.stringify({ roads: {} }));

    recordOldAppUse();

    expect(readValue(STORAGE_KEYS.usedOldApp)).toBe(true);
  });

  it("records a fresh browser as new, and decides once", () => {
    recordOldAppUse();
    expect(readValue(STORAGE_KEYS.usedOldApp)).toBe(false);

    // A cookie that arrives later never flips the answer.
    cookies.set("hasLoggedIn", "true");
    recordOldAppUse();
    expect(readValue(STORAGE_KEYS.usedOldApp)).toBe(false);
  });
});

describe("storage keys", () => {
  it("keeps this app's snapshot off the key the old app reads", () => {
    expect(STORAGE_KEYS.store).not.toBe(LEGACY_STORE_KEY);
  });
});

describe("a malformed cookie cannot stop the app from loading", () => {
  it("migration skips a value that does not decode", () => {
    // Any *.mit.edu host can plant a cookie under these names.
    document.cookie = "newRoads=%E0%A4%A; path=/";
    document.cookie = "hasOnboarded=100%; path=/";
    expect(() => migrateLegacyCookies()).not.toThrow();
    expect(readValue(STORAGE_KEYS.migrated)).toBe(true);
  });

  it("keys() skips a name that does not decode", () => {
    document.cookie = "bad%E0name=1; path=/";
    document.cookie = "good=1; path=/";
    expect(() => cookies.keys()).not.toThrow();
    expect(cookies.keys()).toContain("good");
    document.cookie =
      "bad%E0name=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  });
});
