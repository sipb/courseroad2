// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const mocks = vi.hoisted(() => ({
  verify: vi.fn(),
  setSemester: vi.fn(),
  fetchClassYear: vi.fn(),
}));

vi.mock("../../../src/stores/fireroadClient", () => ({
  setFireroadToken: vi.fn(),
  fireroad: { verify: mocks.verify, setSemester: mocks.setSemester },
}));
vi.mock("../../../src/lib/classYear", () => ({
  fetchClassYear: mocks.fetchClassYear,
}));

import { STORAGE_KEYS, writeValue } from "../../../src/lib/appStorage";
import { useAuthStore } from "../../../src/stores/auth";
import { useCourseDataStore } from "../../../src/stores/courseData";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function signIn(semester: number) {
  mocks.verify.mockResolvedValue({
    status: 200,
    data: { success: true, current_semester: semester },
  });
  const store = useCourseDataStore();
  store.allowCookies();
  const auth = useAuthStore();
  auth.setAccessInfo({ access_token: "t", academic_id: "tim@mit.edu" });
  return { auth, store };
}

describe("class year for an account that has none", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 8, 15));
    setActivePinia(createPinia());
    localStorage.clear();
    mocks.verify.mockReset();
    mocks.fetchClassYear.mockReset();
    mocks.setSemester.mockReset();
    mocks.setSemester.mockResolvedValue({
      status: 200,
      data: { success: true },
    });
  });
  afterEach(() => vi.useRealTimers());

  it.each([0, -2])("saves the directory's year over %i", async (semester) => {
    const { auth, store } = signIn(semester);
    mocks.fetchClassYear.mockResolvedValue(2);

    await auth.verify();
    await flush();

    expect(mocks.fetchClassYear).toHaveBeenCalledWith("tim@mit.edu");
    expect(mocks.setSemester.mock.calls).toEqual([[7]]);
    expect(store.currentSemester).toBe(7);
    expect(auth.needsClassYear).toBe(false);
  });

  it("asks, writing nothing, when the directory has no year", async () => {
    const { auth, store } = signIn(0);
    mocks.fetchClassYear.mockResolvedValue(undefined);

    await auth.verify();
    await flush();

    expect(auth.needsClassYear).toBe(true);
    expect(mocks.setSemester).not.toHaveBeenCalled();
    expect(store.currentSemester).toBe(1);
  });

  it("does not ask again someone who answered or skipped", async () => {
    const { auth } = signIn(0);
    writeValue(STORAGE_KEYS.hasOnboarded, "true");
    mocks.fetchClassYear.mockResolvedValue(undefined);

    await auth.verify();
    await flush();

    expect(auth.needsClassYear).toBe(false);
  });

  it("keeps a year picked before logging in", async () => {
    const { auth, store } = signIn(0);
    store.setCurrentSemester(10);

    await auth.verify();
    await flush();

    expect(mocks.fetchClassYear).not.toHaveBeenCalled();
    expect(mocks.setSemester.mock.calls).toEqual([[10]]);
  });

  it("keeps a year picked during the lookup", async () => {
    const { auth, store } = signIn(0);
    let answer!: (year: number) => void;
    mocks.fetchClassYear.mockReturnValue(
      new Promise<number>((resolve) => (answer = resolve)),
    );

    await auth.verify();
    store.setCurrentSemester(4);
    answer(2);
    await flush();

    expect(store.currentSemester).toBe(4);
    expect(mocks.setSemester).not.toHaveBeenCalled();
  });

  it("leaves an account with a year alone", async () => {
    const { auth, store } = signIn(4);

    await auth.verify();
    await flush();

    expect(mocks.fetchClassYear).not.toHaveBeenCalled();
    expect(store.currentSemester).toBe(4);
  });
});
