// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const mocks = vi.hoisted(() => ({
  getRoad: vi.fn(),
  getRoads: vi.fn(),
  syncRoad: vi.fn(),
  deleteRoad: vi.fn(() => Promise.resolve({ status: 200, data: {} })),
  setSemester: vi.fn(),
  // retrieveRoad's migration path loads the catalog; keep it pending.
  getFullCatalog: vi.fn(() => new Promise(() => {})),
}));

vi.mock("../../../src/stores/fireroadClient", () => ({
  setFireroadToken: vi.fn(),
  fireroad: mocks,
}));

import { HttpError, NoAuthError } from "../../../src/lib/fireroad";
import { PERSISTED_STORE_KEY } from "../../../src/lib/persistedStore";
import { useAuthStore } from "../../../src/stores/auth";
import { useCourseDataStore } from "../../../src/stores/courseData";
import { history } from "../../../src/stores/history";
import { deleteRoadWithUndo, duplicateRoad } from "../../../src/stores/roadOps";

const emptyContents = () => ({
  coursesOfStudy: ["girs"],
  selectedSubjects: Array.from({ length: 16 }, () => []),
  progressOverrides: {},
  progressAssertions: {},
});

/** A loaded road with empty contents. */
function seedRoad(
  id: string,
  name: string,
  dates = {
    downloaded: "2026-08-01T00:00:00.000Z",
    changed: "2026-08-01T00:00:00.000Z",
  },
) {
  const store = useCourseDataStore();
  store.roads[id] = {
    ...dates,
    name,
    agent: "",
    contents: emptyContents(),
  } as unknown as (typeof store.roads)[string];
}

/** A cloud road as getUserData leaves it before retrieval: blank contents. */
function seedPlaceholder(id: string, name: string) {
  seedRoad(id, name, {
    downloaded: new Date().toISOString(),
    changed: "2024-01-01T00:00:00",
  });
  const store = useCourseDataStore();
  store.setUnretrieved([...store.unretrieved, id]);
}

/** The server's copy of a road, with one class placed. FireRoad sends
 * selectedSubjects flat; retrieveRoad buckets them by semester. */
function serverRoad(name: string) {
  const contents = {
    ...emptyContents(),
    selectedSubjects: [
      {
        subject_id: "6.1010",
        title: "Fundamentals of Programming",
        units: 12,
        overrideWarnings: false,
        semester: 1,
        index: 0,
        id: "6.1010",
      },
    ],
  };
  return {
    status: 200,
    data: {
      success: true,
      file: {
        name,
        changed: "2024-01-01T00:00:00",
        downloaded: "",
        agent: "",
        contents,
      },
    },
  };
}

async function settle() {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
}

beforeEach(() => {
  setActivePinia(createPinia());
  history.clear();
  localStorage.clear();
  for (const mock of Object.values(mocks)) {
    mock.mockClear();
  }
  mocks.getRoad.mockReset();
  mocks.syncRoad.mockReset();
  mocks.setSemester.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a deleted road stays deleted", () => {
  it("deleting a road takes it off the unretrieved list", () => {
    const store = useCourseDataStore();
    seedPlaceholder("100", "B");
    store.deleteRoad("100");
    expect(store.unretrieved).not.toContain("100");
  });

  it("a fetch already in flight does not bring it back", async () => {
    const store = useCourseDataStore();
    const auth = useAuthStore();
    seedPlaceholder("100", "B");
    let resolveFetch!: (value: unknown) => void;
    mocks.getRoad.mockReturnValue(
      new Promise((resolve) => (resolveFetch = resolve)),
    );
    const fetching = auth.retrieveRoad("100", { background: true });
    store.deleteRoad("100");
    resolveFetch(serverRoad("B"));
    await fetching;
    expect(store.roads["100"]).toBeUndefined();
  });
});

describe("a road that has not loaded is never saved over the server copy", () => {
  it("saveRemote skips it", () => {
    const auth = useAuthStore();
    auth.loggedIn = true;
    seedPlaceholder("100", "B");
    auth.saveRemote("100");
    expect(mocks.syncRoad).not.toHaveBeenCalled();
    expect(auth.currentlySaving).toBe(false);
  });
});

describe("deleting a road that has not loaded", () => {
  it("loads it first, so undo restores the real road", async () => {
    const store = useCourseDataStore();
    const auth = useAuthStore();
    auth.loggedIn = true;
    seedPlaceholder("100", "B");
    seedPlaceholder("200", "C");
    mocks.getRoad.mockResolvedValue(serverRoad("B"));
    mocks.syncRoad.mockResolvedValue({
      status: 200,
      data: { success: true, id: "100" },
    });

    await deleteRoadWithUndo("100");
    expect(store.roads["100"]).toBeUndefined();

    history.undo();
    // Back under a temporary key (FireRoad deleted 100), found by its alias.
    expect(
      store.roads[store.liveRoadKey("100")].contents.selectedSubjects
        .flat()
        .map((s) => s.subject_id),
    ).toEqual(["6.1010"]);
  });

  it("keeps the road when it cannot be loaded", async () => {
    const store = useCourseDataStore();
    const auth = useAuthStore();
    auth.loggedIn = true;
    seedPlaceholder("100", "B");
    seedPlaceholder("200", "C");
    mocks.getRoad.mockRejectedValue(new Error("Network Error"));

    await deleteRoadWithUndo("100");
    expect(store.roads["100"]).toBeDefined();
    expect(mocks.deleteRoad).not.toHaveBeenCalled();
  });
});

describe("duplicating a road that has not loaded", () => {
  it("copies nothing when it cannot be loaded", async () => {
    const store = useCourseDataStore();
    const auth = useAuthStore();
    auth.loggedIn = true;
    seedPlaceholder("100", "B");
    mocks.getRoad.mockRejectedValue(new Error("Network Error"));

    const before = Object.keys(store.roads);
    await duplicateRoad("100");
    expect(Object.keys(store.roads)).toEqual(before);
  });
});

describe("changing the year respects consent", () => {
  it("writes nothing to storage after an opt-out", async () => {
    const store = useCourseDataStore();
    const auth = useAuthStore();
    store.disallowCookies();
    mocks.setSemester.mockRejectedValue(new NoAuthError());
    auth.changeSemester(2);
    await settle();
    expect(store.currentSemester).toBeGreaterThan(1);
    expect(localStorage.getItem(PERSISTED_STORE_KEY)).toBeNull();
  });
});

describe("a save rejected for auth says to log in again", () => {
  it("does not promise a retry that will fail the same way", async () => {
    const auth = useAuthStore();
    auth.loggedIn = true;
    seedRoad("42", "Course 6");
    mocks.syncRoad.mockRejectedValue(new HttpError(401, {}));
    auth.saveRemote("42");
    await settle();
    expect(auth.saveWarnings).toHaveLength(1);
    expect(auth.saveWarnings[0].error).toMatch(/log in again/i);
  });

  it("a road deleted mid-save does not turn a refusal into a crash", async () => {
    const store = useCourseDataStore();
    const auth = useAuthStore();
    auth.loggedIn = true;
    seedRoad("42", "Course 6");
    let resolveSave!: (value: unknown) => void;
    mocks.syncRoad.mockReturnValue(
      new Promise((resolve) => (resolveSave = resolve)),
    );
    auth.saveRemote("42");
    delete store.roads["42"];
    resolveSave({
      status: 200,
      data: { success: false, error_msg: "Refused" },
    });
    await settle();
    expect(auth.saveWarnings.map((w) => w.error)).toEqual(["Refused"]);
  });
});

describe("roads restored from the last session's snapshot", () => {
  it("drops a road FireRoad no longer lists instead of renaming and saving it", async () => {
    const store = useCourseDataStore();
    const auth = useAuthStore();
    auth.loggedIn = true;
    // Restored from the snapshot: 100 still exists, 999 was deleted on
    // another device and shares a name with a cloud road.
    seedRoad("100", "First");
    seedRoad("999", "First");
    mocks.getRoads.mockResolvedValue({
      status: 200,
      data: { success: true, files: { "100": { name: "First" } } },
    });
    mocks.getRoad.mockResolvedValue(serverRoad("First"));
    mocks.syncRoad.mockResolvedValue({
      status: 200,
      data: { success: true, id: "999" },
    });

    const saves: unknown[] = [];
    store.$onAction(({ name, args }) => {
      if (name === "notifyRoadChange" && args[0].save) {
        saves.push(args[0].roadID);
      }
    });

    await auth.getUserData();
    await settle();

    expect(store.roads["999"]).toBeUndefined();
    // Renumbering it ("First" clashes) would have queued a save.
    expect(saves).not.toContain("999");
  });
});
