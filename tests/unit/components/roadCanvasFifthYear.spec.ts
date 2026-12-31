// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";

vi.mock("../../../src/queries/catalog", async () => {
  const { computed } = await import("vue");
  return {
    useCatalogState: () => ({
      loading: computed(() => false),
      failed: computed(() => false),
      refetch: () => {},
    }),
  };
});

import RoadCanvas from "../../../src/components/canvas/RoadCanvas.vue";
import { emptySelectedSubjects } from "../../../src/lib/roads";
import { useCourseDataStore } from "../../../src/stores/courseData";
import {
  skipChoosingYear,
  startChoosingYear,
} from "../../../src/stores/onboarding";

let wrapper: VueWrapper | undefined;

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  skipChoosingYear();
  document.body.innerHTML = "";
});

async function mountCanvas() {
  wrapper = mount(RoadCanvas, {
    props: {
      selectedSubjects: emptySelectedSubjects(),
      roadID: useCourseDataStore().activeRoad,
    },
    attachTo: document.body,
  });
  await flushPromises();
  return wrapper;
}

const rows = () => document.querySelectorAll(".year-row").length;

describe("the fifth-year row", () => {
  it("can be picked in the year prompt, and goes once another year is", async () => {
    startChoosingYear();
    await mountCanvas();
    expect(document.querySelector('[data-cy="pickYear4"]')).not.toBeNull();

    skipChoosingYear();
    await nextTick();
    expect(rows()).toBe(4);
  });

  it("shows for a fifth-year, who can't hide their own row", async () => {
    // Fall of the fifth year.
    useCourseDataStore().setCurrentSemester(13);
    const canvas = await mountCanvas();
    expect(rows()).toBe(5);

    await canvas.get('[data-cy="semester_title"]').trigger("click");
    await flushPromises();
    const box = document.querySelector<HTMLButtonElement>('[role="checkbox"]');
    expect(box?.getAttribute("aria-checked")).toBe("true");
    expect(box?.disabled).toBe(true);
  });
});
