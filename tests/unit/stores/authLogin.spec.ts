import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

// Mock the FireRoad client singleton before the auth store imports it.
const mocks = vi.hoisted(() => ({
  fetchToken: vi.fn(),
  verify: vi.fn(),
  setSemester: vi.fn(),
  getRoads: vi.fn(),
  setFireroadToken: vi.fn(),
}));

vi.mock("../../../src/stores/fireroadClient", () => ({
  setFireroadToken: mocks.setFireroadToken,
  fireroad: {
    fetchToken: mocks.fetchToken,
    verify: mocks.verify,
    setSemester: mocks.setSemester,
    getRoads: mocks.getRoads,
  },
}));

import { toast } from "../../../src/design/toast";
import { STORAGE_KEYS, readValue } from "../../../src/lib/appStorage";
import { captureLoginCode } from "../../../src/lib/loginCode";
import { persistedCurrentSemester } from "../../../src/lib/persistedStore";
import { useAuthStore } from "../../../src/stores/auth";
import { useCourseDataStore } from "../../../src/stores/courseData";

// FireRoad sends the browser back to VITE_URL with ?code=...
describe("auth.attemptLogin (OAuth callback)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    mocks.fetchToken.mockReset();
    mocks.verify.mockReset();
    mocks.setSemester.mockReset();
    mocks.setSemester.mockResolvedValue({
      status: 200,
      data: { success: true },
    });
    mocks.getRoads.mockReset();
    mocks.setFireroadToken.mockReset();
    while (toast.state.toasts.length > 0) {
      toast.dismiss(toast.state.toasts[0].id);
    }
    window.history.replaceState({}, "", "/");
  });

  it("redeems the captured ?code= and stores the token", async () => {
    window.history.replaceState({}, "", "/?code=abc123");
    captureLoginCode();
    mocks.fetchToken.mockResolvedValue({
      data: { success: true, access_info: { access_token: "tok" } },
    });
    mocks.verify.mockResolvedValue({
      data: { success: true, current_semester: 4 },
    });
    mocks.getRoads.mockResolvedValue({
      status: 200,
      data: { success: true, files: {} },
    });
    const store = useCourseDataStore();
    store.allowCookies();
    const auth = useAuthStore();

    auth.attemptLogin();

    expect(mocks.fetchToken).toHaveBeenCalledWith("abc123");

    await vi.waitFor(() => expect(auth.loggedIn).toBe(true));
    expect(mocks.setFireroadToken).toHaveBeenCalledWith("tok");
    expect(readValue(STORAGE_KEYS.accessInfo)).toEqual({
      access_token: "tok",
    });
    await vi.waitFor(() => expect(mocks.getRoads).toHaveBeenCalledOnce());
  });

  it("does not persist the token when storage consent was declined", async () => {
    window.history.replaceState({}, "", "/?code=abc123");
    captureLoginCode();
    mocks.fetchToken.mockResolvedValue({
      data: { success: true, access_info: { access_token: "tok" } },
    });
    mocks.verify.mockResolvedValue({
      data: { success: true, current_semester: 4 },
    });
    mocks.getRoads.mockResolvedValue({
      status: 200,
      data: { success: true, files: {} },
    });
    useCourseDataStore().disallowCookies();
    const auth = useAuthStore();

    auth.attemptLogin();

    await vi.waitFor(() => expect(auth.loggedIn).toBe(true));
    expect(readValue(STORAGE_KEYS.accessInfo)).toBeUndefined();
  });

  it("keeps a login made with the consent banner unanswered", async () => {
    window.history.replaceState({}, "", "/?code=abc123");
    captureLoginCode();
    mocks.fetchToken.mockResolvedValue({
      data: { success: true, access_info: { access_token: "tok" } },
    });
    mocks.verify.mockResolvedValue({
      data: { success: true, current_semester: 4 },
    });
    mocks.getRoads.mockResolvedValue({
      status: 200,
      data: { success: true, files: {} },
    });
    const store = useCourseDataStore();
    const auth = useAuthStore();

    auth.attemptLogin();
    await vi.waitFor(() => expect(auth.loggedIn).toBe(true));

    // Only an explicit opt-out declines; logging in counts as consent.
    expect(store.cookiesAllowed).toBe(true);
    expect(readValue(STORAGE_KEYS.accessInfo)).toEqual({
      access_token: "tok",
    });
    expect(readValue(STORAGE_KEYS.hasLoggedIn)).toBe("true");
  });

  it("keeps the login as long as FireRoad's week-long token", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      window.history.replaceState({}, "", "/?code=abc123");
      captureLoginCode();
      mocks.fetchToken.mockResolvedValue({
        data: { success: true, access_info: { access_token: "tok" } },
      });
      mocks.verify.mockResolvedValue({
        data: { success: true, current_semester: 4 },
      });
      mocks.getRoads.mockResolvedValue({
        status: 200,
        data: { success: true, files: {} },
      });
      useCourseDataStore().allowCookies();
      const auth = useAuthStore();

      auth.attemptLogin();
      await vi.waitFor(() => expect(auth.loggedIn).toBe(true));

      const DAY = 24 * 60 * 60 * 1000;
      vi.setSystemTime(Date.now() + 6 * DAY);
      expect(readValue(STORAGE_KEYS.accessInfo)).toEqual({
        access_token: "tok",
      });
      vi.setSystemTime(Date.now() + 1 * DAY);
      expect(readValue(STORAGE_KEYS.accessInfo)).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports a failed redemption instead of failing silently", async () => {
    window.history.replaceState({}, "", "/?code=bad");
    captureLoginCode();
    mocks.fetchToken.mockRejectedValue(new Error("Network Error"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const auth = useAuthStore();

    auth.attemptLogin();

    await vi.waitFor(() =>
      expect(toast.state.toasts.map((t) => t.message)).toContain(
        "Couldn't log you in. Try again.",
      ),
    );
    expect(auth.loggedIn).toBe(false);
    expect(mocks.setFireroadToken).not.toHaveBeenCalled();
  });

  it("does nothing on a plain visit with no code and no prior login", () => {
    const auth = useAuthStore();

    auth.attemptLogin();

    expect(mocks.fetchToken).not.toHaveBeenCalled();
    expect(auth.loggedIn).toBe(false);
  });

  it("writes an advanced semester back to FireRoad", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      useCourseDataStore().allowCookies();
      const auth = useAuthStore();
      // Sophomore Fall, saved last October, read in March.
      vi.setSystemTime(new Date(2027, 2, 10));
      mocks.verify.mockResolvedValue({
        data: { success: true, current_semester: 4 },
      });
      await auth.verify();
      expect(useCourseDataStore().currentSemester).toBe(6);
      expect(mocks.setSemester).toHaveBeenCalledWith(6);
      expect(persistedCurrentSemester()).toBe(6);

      // Already today's value: no write.
      mocks.setSemester.mockClear();
      mocks.verify.mockResolvedValue({
        data: { success: true, current_semester: 6 },
      });
      await auth.verify();
      expect(mocks.setSemester).not.toHaveBeenCalled();

      // An IAP value another client wrote in January is current: no write.
      vi.setSystemTime(new Date(2027, 0, 10));
      mocks.verify.mockResolvedValue({
        data: { success: true, current_semester: 5 },
      });
      await auth.verify();
      expect(useCourseDataStore().currentSemester).toBe(5);
      expect(mocks.setSemester).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
