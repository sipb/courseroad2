import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { flushPromises } from "@vue/test-utils";

// Mock the FireRoad client singleton before anything imports it.
const mocks = vi.hoisted(() => ({
  setFireroadToken: vi.fn(),
  verify: vi.fn(),
  setSemester: vi.fn(),
  getRoads: vi.fn(),
  getRoad: vi.fn(),
  getNotes: vi.fn(),
  getFavorites: vi.fn(),
  syncRoad: vi.fn(),
  // retrieveRoad → waitAndMigrateOldSubjects lazily loads the catalog;
  // keep it pending so that path never settles.
  getFullCatalog: vi.fn(() => new Promise(() => {})),
}));

vi.mock("../../../src/stores/fireroadClient", () => {
  const { setFireroadToken, ...fireroad } = mocks;
  return { setFireroadToken, fireroad };
});

import {
  APP_VERSION,
  STORAGE_KEYS,
  migrateValue,
} from "../../../src/lib/appStorage";
import { captureLoginCode, takeLoginCode } from "../../../src/lib/loginCode";
import { useAuthStore } from "../../../src/stores/auth";
import { useCourseDataStore } from "../../../src/stores/courseData";
import {
  discardUserPrefetch,
  fetchRoad,
  fetchUser,
  prefetchUserData,
} from "../../../src/stores/userPrefetch";

const ok = <T>(data: T) => ({ status: 200, data: { success: true, ...data } });

const cloudFile = (name: string) => ({
  name,
  changed: "2024-01-01T00:00:00",
  agent: "",
  contents: {
    coursesOfStudy: ["girs"],
    selectedSubjects: [] as unknown[],
    progressOverrides: {},
    progressAssertions: {},
  },
});

function respondNormally(): void {
  mocks.verify.mockResolvedValue(ok({ current_semester: 1 }));
  mocks.setSemester.mockResolvedValue(ok({}));
  mocks.getRoads.mockResolvedValue(
    ok({ files: { "100": { name: "Cloud road", changed: "", agent: "" } } }),
  );
  mocks.getRoad.mockResolvedValue(ok({ file: cloudFile("Cloud road") }));
  mocks.getNotes.mockResolvedValue(ok({ notes: {} }));
  mocks.getFavorites.mockResolvedValue(ok({ favorites: [] }));
}

beforeEach(() => {
  setActivePinia(createPinia());
  for (const mock of Object.values(mocks)) {
    if (mock !== mocks.getFullCatalog) {
      mock.mockReset();
    }
  }
  discardUserPrefetch();
  localStorage.clear();
  migrateValue(STORAGE_KEYS.accessInfo, { access_token: "t" });
  respondNormally();
});

afterEach(() => {
  window.history.replaceState({}, "", "/");
});

describe("prefetchUserData: when it starts", () => {
  it("sends every read at once for a returning login", () => {
    prefetchUserData("100");

    expect(mocks.setFireroadToken).toHaveBeenCalledWith("t");
    expect(mocks.verify).toHaveBeenCalledOnce();
    expect(mocks.getRoads).toHaveBeenCalledOnce();
    expect(mocks.getNotes).toHaveBeenCalledOnce();
    expect(mocks.getFavorites).toHaveBeenCalledOnce();
    expect(mocks.getRoad).toHaveBeenCalledExactlyOnceWith("100");
  });

  it("does nothing without a stored login", () => {
    localStorage.clear();

    prefetchUserData("100");

    expect(mocks.verify).not.toHaveBeenCalled();
    expect(mocks.getRoad).not.toHaveBeenCalled();
  });

  it("does nothing when a version change is about to drop the login", () => {
    migrateValue(STORAGE_KEYS.versionNumber, `${APP_VERSION}-old`);

    prefetchUserData("100");

    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it("does nothing on a ?code= return, which replaces the token", () => {
    window.history.replaceState({}, "", "/?code=abc");
    captureLoginCode();

    prefetchUserData("100");
    takeLoginCode();

    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it("skips the road for a local id or none, still sending the rest", () => {
    prefetchUserData("$0$");
    prefetchUserData(undefined);

    expect(mocks.getRoad).not.toHaveBeenCalled();
    expect(mocks.getRoads).toHaveBeenCalledTimes(2);
  });
});

describe("prefetchUserData: using the responses", () => {
  it("hands each prefetch out once, then fetches afresh", async () => {
    prefetchUserData();
    expect(mocks.getRoads).toHaveBeenCalledOnce();

    await fetchUser("roads");
    expect(mocks.getRoads).toHaveBeenCalledOnce();

    await fetchUser("roads");
    expect(mocks.getRoads).toHaveBeenCalledTimes(2);
  });

  it("hands out the prefetched road only for its own id", async () => {
    prefetchUserData("100");

    await fetchRoad("200");
    expect(mocks.getRoad).toHaveBeenLastCalledWith("200");
    expect(mocks.getRoad).toHaveBeenCalledTimes(2);

    await fetchRoad("100");
    expect(mocks.getRoad).toHaveBeenCalledTimes(2);
  });

  it("fetches afresh after a discard", async () => {
    prefetchUserData("100");
    discardUserPrefetch();

    await fetchUser("verify");
    await fetchRoad("100");

    expect(mocks.verify).toHaveBeenCalledTimes(2);
    expect(mocks.getRoad).toHaveBeenCalledTimes(2);
  });

  it("fetches afresh once a prefetch is past its max age", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      prefetchUserData("100");
      vi.setSystemTime(Date.now() + 31_000);

      await fetchUser("roads");
      await fetchRoad("100");

      expect(mocks.getRoads).toHaveBeenCalledTimes(2);
      expect(mocks.getRoad).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("an unused failed prefetch is not an unhandled rejection", async () => {
    // Vitest fails the run on an unhandled rejection.
    mocks.getNotes.mockRejectedValue(new Error("Network Error"));

    prefetchUserData();
    discardUserPrefetch();
    await flushPromises();
  });
});

describe("prefetchUserData with the auth store", () => {
  it("boot sync uses each prefetched read instead of sending its own", async () => {
    prefetchUserData("100");
    const auth = useAuthStore();
    const store = useCourseDataStore();

    auth.restoreFromStorage("100");
    await vi.waitFor(() => {
      expect(store.roads["100"]?.name).toBe("Cloud road");
      expect(store.unretrieved).not.toContain("100");
    });
    await flushPromises();

    expect(mocks.verify).toHaveBeenCalledOnce();
    expect(mocks.getRoads).toHaveBeenCalledOnce();
    expect(mocks.getRoad).toHaveBeenCalledOnce();
    expect(mocks.getNotes).toHaveBeenCalledOnce();
    expect(mocks.getFavorites).toHaveBeenCalledOnce();
    expect(store.activeRoad).toBe("100");
  });

  it("a prefetched verify that gets a 401 still logs out", async () => {
    mocks.verify.mockRejectedValue({ response: { status: 401 } });
    prefetchUserData();
    const auth = useAuthStore();
    auth.loggedIn = true;

    await expect(auth.verify()).rejects.toBeDefined();

    expect(mocks.verify).toHaveBeenCalledOnce();
    expect(auth.loggedIn).toBe(false);
  });

  it("boot sync drops the prefetched road when FireRoad no longer lists it", async () => {
    mocks.getRoads.mockResolvedValue(ok({ files: {} }));
    prefetchUserData("100");

    useAuthStore().restoreFromStorage("100");
    // Every mock resolves in a microtask, so one macrotask settles sync.
    await flushPromises();
    expect(mocks.getRoads).toHaveBeenCalledOnce();

    // Discarded at the end of boot sync, so a later open fetches afresh.
    await fetchRoad("100");
    expect(mocks.getRoad).toHaveBeenCalledTimes(2);
  });
});
