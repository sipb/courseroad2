// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";

const catalogState = vi.hoisted(() => ({ loading: false, failed: false }));
vi.mock("../../../src/queries/catalog", async () => {
  const { computed } = await import("vue");
  return {
    useCatalogState: () => ({
      loading: computed(() => catalogState.loading),
      failed: computed(() => catalogState.failed),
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
  setActivePinia(createPinia());
  catalogState.loading = false;
  catalogState.failed = false;
  startChoosingYear();
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  skipChoosingYear();
  document.body.innerHTML = "";
});

async function freshmanPick(): Promise<HTMLButtonElement> {
  const store = useCourseDataStore();
  wrapper = mount(RoadCanvas, {
    props: {
      selectedSubjects: emptySelectedSubjects(),
      roadID: store.activeRoad,
    },
    attachTo: document.body,
  });
  await flushPromises();
  const button = document.querySelector<HTMLButtonElement>(
    '[data-cy="pickYear0"]',
  );
  expect(button).not.toBeNull();
  return button!;
}

describe("the freshman year pick", () => {
  it("shows a spinner while the catalog loads", async () => {
    catalogState.loading = true;
    const button = await freshmanPick();
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
  });

  it("drops the spinner but stays disabled when the catalog failed", async () => {
    catalogState.failed = true;
    const button = await freshmanPick();
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-busy")).toBeNull();
  });

  it("is enabled once the catalog is in", async () => {
    useCourseDataStore().subjectsLoaded = true;
    const button = await freshmanPick();
    expect(button.disabled).toBe(false);
  });
});
