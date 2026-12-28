// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";

const mocks = vi.hoisted(() => ({
  getRoad: vi.fn(),
  getRoads: vi.fn(),
  syncRoad: vi.fn(),
  deleteRoad: vi.fn(() => Promise.resolve({ status: 200, data: {} })),
  setSemester: vi.fn(),
  getFullCatalog: vi.fn(() => new Promise(() => {})),
}));

vi.mock("../../../src/stores/fireroadClient", () => ({
  setFireroadToken: vi.fn(),
  fireroad: mocks,
}));

import ConflictDialog from "../../../src/components/sheets/ConflictDialog.vue";
import { toast } from "../../../src/design/toast";
import { useAuthStore } from "../../../src/stores/auth";
import {
  onRoadChange,
  useCourseDataStore,
} from "../../../src/stores/courseData";
import { history } from "../../../src/stores/history";
import { createRoad, deleteRoadWithUndo } from "../../../src/stores/roadOps";

enableAutoUnmount(afterEach);

const emptyContents = () => ({
  coursesOfStudy: ["girs"],
  selectedSubjects: Array.from({ length: 16 }, () => []),
  progressOverrides: {},
  progressAssertions: {},
});

function seedRoad(id: string) {
  const store = useCourseDataStore();
  store.roads[id] = {
    downloaded: "2026-08-01T00:00:00.000Z",
    changed: "2026-08-01T00:00:00.000Z",
    name: "Road",
    agent: "",
    contents: emptyContents(),
  } as unknown as (typeof store.roads)[string];
  store.setActiveRoad(id);
}

function addSubject(id: string) {
  useCourseDataStore().addClass({
    overrideWarnings: false,
    semester: 1,
    title: id,
    subject_id: id,
    units: 12,
  });
}

/** A syncRoad call the test resolves by hand. */
function deferredSync() {
  let resolve!: (v: unknown) => void;
  mocks.syncRoad.mockImplementationOnce(
    () => new Promise((r) => (resolve = r)),
  );
  return (id: number) =>
    resolve({
      status: 200,
      data: { success: true, id, result: "update_remote" },
    });
}

// Mirrors the app shell's subscriber in pages/(app).vue. Subscribers can't
// be removed, so this one is registered once and reads the live stores.
onRoadChange((event) => {
  const store = useCourseDataStore();
  if (event.save) {
    const target = event.roadID ?? store.activeRoad;
    if (target !== "" && target in store.roads)
      useAuthStore().queueSave(target);
  }
});

beforeEach(() => {
  setActivePinia(createPinia());
  vi.useFakeTimers();
  mocks.syncRoad.mockReset();
  mocks.deleteRoad.mockClear();
  useAuthStore().loggedIn = true;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a new road's first save", () => {
  it("still saves an edit made while that save was in flight", async () => {
    seedRoad("$0$");
    const auth = useAuthStore();
    const store = useCourseDataStore();

    const finishFirst = deferredSync();
    addSubject("6.1010");
    await vi.advanceTimersByTimeAsync(600); // first save goes out

    addSubject("18.01"); // queued against "$0$"
    finishFirst(123); // server assigns id 123, resetID runs
    await vi.advanceTimersByTimeAsync(0);
    expect("123" in store.roads && !("$0$" in store.roads)).toBe(true);

    mocks.syncRoad.mockResolvedValue({
      status: 200,
      data: { success: true, id: 123, result: "update_remote" },
    });
    await vi.advanceTimersByTimeAsync(600); // the queued save fires

    expect(mocks.syncRoad).toHaveBeenCalledTimes(2);
    const sent = mocks.syncRoad.mock.calls[1][0];
    expect(sent.id).toBe("123");
    expect(auth.currentlySaving).toBe(false);
  });

  it("does not create two cloud roads or corrupt the map when saves overlap", async () => {
    seedRoad("$0$");
    const store = useCourseDataStore();

    const finishFirst = deferredSync();
    const finishSecond = deferredSync();
    addSubject("6.1010");
    await vi.advanceTimersByTimeAsync(600); // save 1 in flight
    addSubject("18.01");
    await vi.advanceTimersByTimeAsync(600); // save 2 waits for save 1

    expect(mocks.syncRoad).toHaveBeenCalledTimes(1);
    finishFirst(123);
    await vi.advanceTimersByTimeAsync(0);
    // Sent once save 1 is done, under the server id, with both subjects.
    expect(mocks.syncRoad).toHaveBeenCalledTimes(2);
    const sent = mocks.syncRoad.mock.calls[1][0];
    expect(sent.id).toBe("123");
    expect(JSON.stringify(sent.contents)).toContain("18.01");
    finishSecond(123);
    await vi.advanceTimersByTimeAsync(0);
    expect(useAuthStore().currentlySaving).toBe(false);

    for (const [id, road] of Object.entries(store.roads)) {
      expect(road, `roads[${id}]`).toBeDefined();
    }
  });
});

describe("a road that has not loaded", () => {
  it("refuses a new class instead of losing it", async () => {
    seedRoad("42");
    const store = useCourseDataStore();
    store.setUnretrieved(["42"]);

    addSubject("6.1010");
    await vi.advanceTimersByTimeAsync(600);

    expect(store.roads["42"].contents.selectedSubjects[1]).toEqual([]);
    expect(mocks.syncRoad).not.toHaveBeenCalled();
  });

  it("does not report Saved for an edit it could not save", async () => {
    seedRoad("42");
    const auth = useAuthStore();
    const store = useCourseDataStore();
    store.setUnretrieved(["42"]);

    // An edit path without its own guard.
    store.setRoadNameRaw("42", "Renamed");
    await vi.advanceTimersByTimeAsync(600);

    expect(mocks.syncRoad).not.toHaveBeenCalled();
    // The header shows "Saved" when neither of these is set.
    expect(auth.currentlySaving || auth.saveWarnings.length > 0).toBe(true);
  });
});

/**
 * FireRoad's sync_road decision (sync/operations.py), for one road, with
 * the server clock `skewMs` ahead of this client's.
 */
function fakeFireRoad(skewMs: number) {
  // Before the seeded road was downloaded.
  let modified = Date.parse("2026-07-01T00:00:00Z");
  let lastAgent = "";
  let contents = "";
  const results: string[] = [];
  mocks.syncRoad.mockImplementation(
    (road: {
      downloaded: string;
      changed: string;
      agent: string;
      override: boolean;
      contents: unknown;
    }) => {
      // Answers after a network delay, so an edit can land in flight.
      const later = <T>(value: T) =>
        new Promise<T>((r) => setTimeout(() => r(value), 400));
      const reply = (data: object) =>
        later({ status: 200, data: { success: true, ...data } });
      const iso = () => new Date(modified).toISOString();
      if (JSON.stringify(road.contents) === contents) {
        results.push("no_change");
        return reply({ result: "no_change", changed: iso() });
      }
      const downloaded = Date.parse(road.downloaded);
      const changed = Date.parse(road.changed);
      if (downloaded > changed) {
        results.push("error");
        return later({
          status: 200,
          data: {
            success: false,
            error:
              "The operation's change date should be after the download date.",
          },
        });
      }
      const local = modified >= changed && modified > downloaded;
      const conflict =
        modified > downloaded &&
        !local &&
        !road.override &&
        road.agent !== lastAgent;
      if (local || conflict) {
        results.push(local ? "update_local" : "conflict");
        return reply({ result: local ? "update_local" : "conflict" });
      }
      modified = Date.now() + skewMs;
      lastAgent = road.agent;
      contents = JSON.stringify(road.contents);
      results.push("update_remote");
      return reply({ result: "update_remote", changed: iso() });
    },
  );
  return results;
}

describe("removing two classes in quick succession", () => {
  for (const [label, skew] of [
    ["clocks agree", 0],
    ["this clock is behind", 5_000],
    ["this clock is ahead", -5_000],
  ] as const) {
    it(`saves both removals when ${label}`, async () => {
      seedRoad("42");
      const store = useCourseDataStore();
      const auth = useAuthStore();
      addSubject("6.1010");
      addSubject("18.01");
      addSubject("8.01");
      const results = fakeFireRoad(skew);
      await vi.advanceTimersByTimeAsync(1_000);

      const bucket = () => store.roads["42"].contents.selectedSubjects[1];
      store.removeClass({ classInfo: bucket()[0], classIndex: 0 });
      await vi.advanceTimersByTimeAsync(600); // first removal's save is out
      store.removeClass({ classInfo: bucket()[0], classIndex: 0 });
      await vi.advanceTimersByTimeAsync(5_000);

      expect(results).toEqual(results.map(() => "update_remote"));
      expect(bucket().map((s) => s.subject_id)).toEqual(["8.01"]);
      expect(auth.saveWarnings).toEqual([]);
      expect(auth.currentlySaving).toBe(false);
    });
  }
});

describe("removing with a stale index", () => {
  it("removes the class asked for, not its neighbour", () => {
    seedRoad("42");
    const store = useCourseDataStore();
    addSubject("6.1010");
    addSubject("18.01");
    const bucket = store.roads["42"].contents.selectedSubjects[1];
    store.removeClass({ classInfo: bucket[1], classIndex: 0 });
    expect(bucket.map((s) => s.subject_id)).toEqual(["6.1010"]);
  });
});

describe("undoing a new road after its first save", () => {
  it("removes the road under its server id, locally and on FireRoad", async () => {
    history.clear();
    const store = useCourseDataStore();
    mocks.syncRoad.mockResolvedValue({
      status: 200,
      data: { success: true, id: 123, result: "update_remote" },
    });
    createRoad();
    await vi.advanceTimersByTimeAsync(600);
    expect("123" in store.roads).toBe(true);

    history.undo();

    expect("123" in store.roads).toBe(false);
    expect(mocks.deleteRoad).toHaveBeenCalledWith("123");
  });
});

describe("undoing the delete of a saved road", () => {
  it("creates it again on FireRoad instead of syncing the deleted id", async () => {
    history.clear();
    seedRoad("42");
    const store = useCourseDataStore();
    const auth = useAuthStore();
    mocks.syncRoad.mockResolvedValue({
      status: 200,
      data: { success: true, id: 77, result: "update_remote" },
    });

    await deleteRoadWithUndo("42");
    expect(mocks.deleteRoad).toHaveBeenCalledWith("42");
    history.undo();
    await vi.advanceTimersByTimeAsync(600);

    expect(mocks.syncRoad).toHaveBeenCalledTimes(1);
    expect(mocks.syncRoad.mock.calls[0][0].id).toBeUndefined();
    expect("77" in store.roads).toBe(true);
    expect(auth.newRoads).toEqual([]);

    // Redo deletes the recreated road.
    history.redo();
    expect("77" in store.roads).toBe(false);
    expect(mocks.deleteRoad).toHaveBeenLastCalledWith("77");
  });
});

describe("a save answer for a road deleted meanwhile", () => {
  for (const result of ["update_local", "conflict"] as const) {
    it(`does not bring the road back on ${result}`, async () => {
      seedRoad("42");
      const store = useCourseDataStore();
      const auth = useAuthStore();
      let resolve!: (v: unknown) => void;
      mocks.syncRoad.mockResolvedValue({
        status: 200,
        data: { success: true, id: 42, result: "update_remote" },
      });
      mocks.syncRoad.mockImplementationOnce(
        () => new Promise((r) => (resolve = r)),
      );
      addSubject("6.1010");
      await vi.advanceTimersByTimeAsync(600);
      auth.deleteRoad("42");
      resolve({
        status: 200,
        data: {
          success: true,
          id: 42,
          result,
          changed: "2026-08-02T00:00:00.000Z",
          name: "Road",
          contents: emptyContents(),
          other_name: "Road",
          other_agent: "x",
          other_date: "2026-08-02T00:00:00.000Z",
          other_contents: emptyContents(),
        },
      });
      await vi.advanceTimersByTimeAsync(600);

      expect("42" in store.roads).toBe(false);
      expect(auth.conflictDialog).toBe(false);
      expect(mocks.syncRoad).toHaveBeenCalledTimes(1);
    });
  }

  it("keeping the cloud copy of a deleted road does not restore it", () => {
    const store = useCourseDataStore();
    const auth = useAuthStore();
    auth.startConflict({
      id: "42",
      other_name: "Road",
      other_agent: "x",
      other_date: "2026-08-02T00:00:00.000Z",
      other_contents: emptyContents(),
    } as never);
    auth.updateLocal("42");
    expect("42" in store.roads).toBe(false);
  });
});

/** FireRoad's answer to saving a road it no longer has. */
const DELETED_ELSEWHERE = {
  status: 200,
  data: {
    success: true,
    result: "conflict",
    other_name: "",
    other_agent: "",
    other_date: "",
    other_contents: "",
  },
};

describe("saving a road deleted on another device", () => {
  async function openConflict() {
    seedRoad("7");
    seedRoad("42");
    mocks.syncRoad.mockResolvedValueOnce(DELETED_ELSEWHERE);
    addSubject("6.1010");
    await vi.advanceTimersByTimeAsync(600);
    mount(ConflictDialog, { attachTo: document.body });
    await flushPromises();
    // Vue ignores a click in the millisecond its listener was attached.
    vi.advanceTimersByTime(1);
  }
  const press = (label: string) =>
    [...document.querySelectorAll("button")]
      .find((b) => b.textContent.trim() === label)!
      .click();

  it("says so, and can keep this copy as a new road", async () => {
    await openConflict();
    expect(document.body.textContent).toContain("deleted somewhere else");

    mocks.syncRoad.mockResolvedValue({
      status: 200,
      data: { success: true, id: 77, result: "update_remote" },
    });
    press("Keep this copy");
    await vi.advanceTimersByTimeAsync(600);

    expect(mocks.syncRoad.mock.lastCall![0].override).toBe(true);
    const { roads } = useCourseDataStore();
    expect("42" in roads).toBe(false);
    expect(roads["77"].contents.selectedSubjects[1][0].subject_id).toBe(
      "6.1010",
    );
    expect(useAuthStore().conflictDialog).toBe(false);
  });

  it("can delete it here too", async () => {
    await openConflict();
    press("Delete it here too");
    await vi.advanceTimersByTimeAsync(600);

    const store = useCourseDataStore();
    expect("42" in store.roads).toBe(false);
    expect(store.activeRoad in store.roads).toBe(true);
    expect(mocks.syncRoad).toHaveBeenCalledTimes(1);
    expect(useAuthStore().conflictDialog).toBe(false);
  });

  it("undo brings the deleted road back before older edits", async () => {
    history.clear();
    await openConflict();
    press("Delete it here too");
    await vi.advanceTimersByTimeAsync(600);
    mocks.syncRoad.mockResolvedValue({
      status: 200,
      data: { success: true, id: 77, result: "update_remote" },
    });

    expect(history.undo()).toBe("Deleted road “Road”");
    await vi.advanceTimersByTimeAsync(600);
    const { roads } = useCourseDataStore();
    expect(roads["77"].contents.selectedSubjects[1]).toHaveLength(1);

    history.undo();
    expect(roads["77"].contents.selectedSubjects[1]).toHaveLength(0);
  });
});

describe("a conflict on one road", () => {
  it("does not drop another road's queued save", async () => {
    seedRoad("7");
    seedRoad("8");
    const auth = useAuthStore();
    auth.startConflict({ id: "7" } as never);

    const finishFirst = deferredSync();
    addSubject("6.1010"); // on 8, the active road
    await vi.advanceTimersByTimeAsync(600);
    addSubject("18.01");
    await vi.advanceTimersByTimeAsync(600); // queued behind the first
    mocks.syncRoad.mockResolvedValue({
      status: 200,
      data: { success: true, id: 8, result: "update_remote" },
    });
    finishFirst(8);
    await vi.advanceTimersByTimeAsync(0);

    expect(mocks.syncRoad).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(mocks.syncRoad.mock.calls[1][0].contents)).toContain(
      "18.01",
    );
  });
});

describe("redoing a manual count after the road object was replaced", () => {
  it("writes the count to both maps on the live road", () => {
    history.clear();
    seedRoad("42");
    const store = useCourseDataStore();
    store.updateProgress({ listID: "req-x", progress: 3 });
    // As update_local or a retrieval would: a new object, count cleared.
    const replaced = JSON.parse(JSON.stringify(store.roads["42"]));
    replaced.contents.progressOverrides = {};
    replaced.contents.progressAssertions = {};
    store.setRoad({ id: "42", road: replaced, ignoreSet: true });

    history.undo();
    history.redo();

    const contents = store.roads["42"].contents;
    expect(contents.progressAssertions["req-x"]).toEqual({ override: 3 });
    expect(contents.progressOverrides["req-x"]).toBe(3);
  });
});

describe("deleting the only road", () => {
  async function deleteOnly(id = "42") {
    history.clear();
    const store = useCourseDataStore();
    store.roads = {};
    seedRoad(id);
    await deleteRoadWithUndo(id);
    return store;
  }

  it("starts an empty one, saved only once it is edited", async () => {
    const store = await deleteOnly();
    const ids = Object.keys(store.roads);
    expect(ids).toHaveLength(1);
    expect(store.activeRoad).toBe(ids[0]);
    await vi.advanceTimersByTimeAsync(600);
    expect(mocks.syncRoad).not.toHaveBeenCalled();
    expect(useAuthStore().getNewRoadData()).toEqual({});

    mocks.syncRoad.mockResolvedValue({
      status: 200,
      data: { success: true, id: 77, result: "update_remote" },
    });
    addSubject("6.1010");
    await vi.advanceTimersByTimeAsync(600);
    expect(Object.keys(store.roads)).toEqual(["77"]);
    expect(store.activeRoad).toBe("77");
  });

  for (const id of ["42", "$defaultroad$"]) {
    it(`undo swaps the untouched replacement back for ${id}`, async () => {
      const store = await deleteOnly(id);
      history.undo();
      expect(Object.values(store.roads).map((r) => r.name)).toEqual(["Road"]);
      expect(store.activeRoad).toBe(store.liveRoadKey(id));
    });
  }

  it("the toast's undo keeps a replacement already in use", async () => {
    useAuthStore().loggedIn = false;
    const store = await deleteOnly("$defaultroad$");
    const replacement = store.activeRoad;
    addSubject("6.1010");
    toast.state.toasts
      .filter((t) => t.message === "Deleted “Road”")
      .pop()!
      .action!.handler();

    expect(Object.keys(store.roads)).toHaveLength(2);
    expect(store.roads["$defaultroad$"].name).toBe("Road");
    expect(store.roads[replacement].contents.selectedSubjects[1]).toHaveLength(
      1,
    );
  });

  it("redo reaches edits made to the replacement", async () => {
    useAuthStore().loggedIn = false;
    const store = await deleteOnly();
    addSubject("6.1010");
    history.undo();
    history.undo();
    history.redo();
    history.redo();
    expect(Object.keys(store.roads)).toHaveLength(1);
    expect(
      store.roads[store.activeRoad].contents.selectedSubjects[1],
    ).toHaveLength(1);
  });

  it("an account emptied on another device opens on an empty road", async () => {
    const store = useCourseDataStore();
    store.roads = {};
    seedRoad("42");
    mocks.getRoads.mockResolvedValue({
      status: 200,
      data: { success: true, files: {} },
    });
    await useAuthStore().getUserData();
    expect(Object.keys(store.roads)).toHaveLength(1);
    expect(store.activeRoad in store.roads).toBe(true);
    expect("42" in store.roads).toBe(false);
  });
});

describe("undoing a delete twice", () => {
  // The second restore reuses a temporary key whose alias still points at
  // the server id the first restore was saved under.
  it("redo deletes the road the second undo restored", async () => {
    history.clear();
    const store = useCourseDataStore();
    store.roads = {};
    seedRoad("42");
    mocks.syncRoad.mockResolvedValue({
      status: 200,
      data: { success: true, id: 77, result: "update_remote" },
    });

    await deleteRoadWithUndo("42");
    history.undo();
    await vi.advanceTimersByTimeAsync(600); // saved as 77
    history.redo();
    history.undo();
    const restored = Object.keys(store.roads);
    expect(restored).toHaveLength(1);
    expect(store.liveRoadKey("42")).toBe(restored[0]);

    history.redo();
    expect(restored[0] in store.roads).toBe(false);
  });
});
