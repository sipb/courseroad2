// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const mocks = vi.hoisted(() => ({
  loginUrl: vi.fn(() => "https://fireroad.example/login"),
}));

vi.mock("../../../src/stores/fireroadClient", () => ({
  setFireroadToken: vi.fn(),
  fireroad: { loginUrl: mocks.loginUrl },
}));

import { STORAGE_KEYS, readValue } from "../../../src/lib/appStorage";
import { newRoad } from "../../../src/lib/roads";
import { useAuthStore } from "../../../src/stores/auth";
import { useCourseDataStore } from "../../../src/stores/courseData";

beforeEach(() => {
  setActivePinia(createPinia());
  localStorage.clear();
});

describe("logging in with the storage banner unanswered", () => {
  it("stores the road built so far before leaving for FireRoad", () => {
    const store = useCourseDataStore();
    const auth = useAuthStore();
    const road = newRoad("My First Road");
    road.contents.selectedSubjects[1].push({
      subject_id: "6.1010",
      title: "6.1010",
      units: 12,
      overrideWarnings: false,
      semester: 1,
    } as never);
    store.setRoad({ id: "$defaultroad$", road, ignoreSet: true });
    expect(auth.cookiesAllowed).toBeUndefined();

    auth.loginUser();

    const saved = readValue<Record<string, { name: string }>>(
      STORAGE_KEYS.newRoads,
    );
    expect(saved?.["$defaultroad$"]?.name).toBe("My First Road");
    expect(auth.cookiesAllowed).toBe(true);
  });
});

describe("accepting the banner while logged in", () => {
  it("keeps a server road's download date", () => {
    const store = useCourseDataStore();
    const auth = useAuthStore();
    auth.loggedIn = true;
    const road = newRoad("Saved");
    road.downloaded = "2026-08-01T00:00:00.001Z";
    store.setRoad({ id: "42", road, ignoreSet: true });

    auth.grantStorageConsent();

    expect(store.roads["42"].downloaded).toBe("2026-08-01T00:00:00.001Z");
  });
});
