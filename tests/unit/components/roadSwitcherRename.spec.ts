// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import RoadSwitcher from "../../../src/components/shell/RoadSwitcher.vue";
import { newRoad } from "../../../src/lib/roads";
import { useCourseDataStore } from "../../../src/stores/courseData";

let wrapper: VueWrapper | undefined;

beforeEach(() => {
  setActivePinia(createPinia());
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  document.body.innerHTML = "";
});

type RenameInternals = {
  startRename: (id: string) => void;
  commitRename: () => Promise<void>;
  renameValue: string;
};

describe("RoadSwitcher rename", () => {
  // The dialog opens on creation under the temporary key; the first save
  // moves the road to its server id while the student is still typing.
  it("renames a new road whose first save finished while the dialog was open", async () => {
    const store = useCourseDataStore();
    store.setRoad({
      id: "$0$",
      road: newRoad("Untitled road"),
      ignoreSet: true,
    });
    store.setActiveRoad("$0$");
    wrapper = mount(RoadSwitcher, { attachTo: document.body });
    const vm = wrapper.vm as unknown as RenameInternals;

    vm.startRename("$0$");
    store.resetID({ oldid: "$0$", newid: 123 });
    vm.renameValue = "Course 6 plan";
    await vm.commitRename();

    expect(store.roads["123"].name).toBe("Course 6 plan");
  });
});
