// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import BaseComboboxRoot from "../../../src/design/components/BaseCombobox/BaseComboboxRoot.vue";
import BaseComboboxInput from "../../../src/design/components/BaseCombobox/BaseComboboxInput.vue";
import BaseComboboxList from "../../../src/design/components/BaseCombobox/BaseComboboxList.vue";
import BaseComboboxItem from "../../../src/design/components/BaseCombobox/BaseComboboxItem.vue";

/**
 * The input's aria-controls comes from Reka UI (2.12+). It must name the
 * list as soon as the list shows, before any keystroke, and be absent
 * while the list is closed.
 */

let wrapper: VueWrapper | undefined;

beforeAll(() => {
  // jsdom has no scrollIntoView; Reka calls it on the highlighted item.
  Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  document.body.innerHTML = "";
});

describe("BaseCombobox aria-controls", () => {
  it("points at the list while open and is absent while closed", async () => {
    const open = ref(true);
    const query = ref("");
    wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(BaseComboboxRoot, { open: open.value }, () => [
            h(BaseComboboxInput, {
              modelValue: query.value,
              "onUpdate:modelValue": (v: string) => (query.value = v),
              "aria-label": "Search",
            }),
            h(BaseComboboxList, { label: "Results" }, () =>
              h(BaseComboboxItem, { value: "6.100A" }, () => "6.100A"),
            ),
          ]),
      }),
      { attachTo: document.body },
    );
    await flushPromises();

    const input = wrapper.get("input").element;
    const listId = () => document.querySelector('[role="listbox"]')?.id;
    expect(listId()).toBeTruthy();
    expect(input.getAttribute("aria-controls")).toBe(listId());

    open.value = false;
    await nextTick();
    await flushPromises();
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(input.hasAttribute("aria-controls")).toBe(false);

    open.value = true;
    await nextTick();
    await flushPromises();
    expect(input.getAttribute("aria-controls")).toBe(listId());
  });
});
