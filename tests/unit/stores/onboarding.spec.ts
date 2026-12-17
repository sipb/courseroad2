// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/stores/fireroadClient", () => ({
  setFireroadToken: vi.fn(),
  fireroad: {
    setSemester: vi.fn(() => Promise.resolve({ status: 200, data: {} })),
  },
}));

import { STORAGE_KEYS, readValue } from "../../../src/lib/appStorage";
import { history } from "../../../src/stores/history";
import {
  chooseYear,
  choosingYear,
  startChoosingYear,
} from "../../../src/stores/onboarding";
import { makeCatalog } from "../lib/fixtures";
import { freshPinia, loadCatalog } from "./helpers";
import { useCourseDataStore } from "../../../src/stores/courseData";

const subjectIds = () =>
  useCourseDataStore()
    .roads[useCourseDataStore().activeRoad].contents.selectedSubjects.flat()
    .map((s) => s.subject_id);

beforeEach(() => {
  freshPinia();
  localStorage.clear();
  history.clear();
  startChoosingYear();
});

describe("picking the freshman row", () => {
  it("keeps classes already placed on the road, and their undo history", () => {
    const store = loadCatalog(makeCatalog());
    store.subjectsLoaded = true;
    store.addClass({
      overrideWarnings: false,
      semester: 1,
      title: "6.100A",
      subject_id: "6.100A",
      units: 12,
    });

    chooseYear(0);

    expect(subjectIds()).toContain("6.100A");
    expect(history.state.undoStack.length).toBeGreaterThan(0);
  });

  it("seeds a pristine road as one undoable step", () => {
    const store = loadCatalog(makeCatalog());
    store.subjectsLoaded = true;

    chooseYear(0);
    expect(subjectIds()).toContain("8.01");

    history.undo();
    expect(subjectIds()).toEqual([]);
  });

  it("still seeds a road that has a program but no classes", () => {
    const store = loadCatalog(makeCatalog());
    store.subjectsLoaded = true;
    const road = store.roads[store.activeRoad];
    road.contents.coursesOfStudy.push("major6-3");

    chooseYear(0);

    expect(subjectIds()).toContain("8.01");
    expect(store.roads[store.activeRoad].contents.coursesOfStudy).toEqual([
      "girs",
      "major6-3",
    ]);
  });

  it("waits for the catalog instead of seeding nothing", () => {
    expect(useCourseDataStore().subjectsLoaded).toBe(false);

    chooseYear(0);

    expect(choosingYear.value).toBe(true);
    expect(readValue(STORAGE_KEYS.hasOnboarded)).toBeUndefined();
  });
});
