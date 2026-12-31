// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import CommandPalette from "../../../src/components/palette/CommandPalette.vue";
import { useAuditStore } from "../../../src/stores/audit";
import { useCourseDataStore } from "../../../src/stores/courseData";
import { makeSubject, pressEscape, reqTree } from "../lib/fixtures";

// The catalog query needs the Pinia Colada plugin; tests set its state.
const catalogState = vi.hoisted(() => ({ loading: false, failed: false }));
vi.mock("../../../src/queries/catalog", async () => {
  const { computed } = await import("vue");
  return {
    useCatalogState: () => ({
      loading: computed(() => catalogState.loading),
      failed: computed(() => catalogState.failed),
      fetching: computed(() => false),
      refetch: () => {},
    }),
  };
});

/**
 * The palette's Escape contract: closes it wherever focus is (clicking a
 * result row can move focus off the input) and marked consumed so the
 * window listeners in ClassDetail and RoadCanvas skip the same keypress.
 * The palette is a Reka Dialog around a Reka Combobox: the dialog renders
 * a tick after mount, and the listbox scrolls its highlight into view,
 * which jsdom (no layout) doesn't implement.
 */

let wrapper: VueWrapper | undefined;

/** What the palette emitted for v-model, if anything. */
function closeEmissions(): boolean[] {
  return ((wrapper?.emitted("update:modelValue") ?? []) as boolean[][]).map(
    (args) => args[0],
  );
}

beforeEach(() => {
  catalogState.loading = false;
  catalogState.failed = false;
  setActivePinia(createPinia());
  Element.prototype.scrollIntoView = () => {};
});

/** Mount the palette and let the dialog render. */
async function mountPalette(modelValue = true): Promise<void> {
  wrapper = mount(CommandPalette, {
    props: { modelValue },
    attachTo: document.body,
  });
  await flushPromises();
}

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  document.body.innerHTML = "";
});

describe("CommandPalette Escape", () => {
  it("closes when Escape arrives with focus off the input", async () => {
    await mountPalette();
    // focus anywhere that is not the search input
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).not.toBe(
      document.querySelector(".palette-input"),
    );

    const event = pressEscape();

    expect(closeEmissions()).toEqual([false]);
    // marked consumed, so the canvas and the detail stack skip this keypress
    expect(event.defaultPrevented).toBe(true);
  });

  it("still closes when Escape arrives from the input", async () => {
    await mountPalette();
    const input = document.querySelector<HTMLElement>(".palette-input");
    expect(input).not.toBeNull();
    input?.focus();

    input?.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );

    expect(closeEmissions()).toEqual([false]);
  });

  it("ignores Escape while closed, leaving it for the layer below", async () => {
    await mountPalette(false);

    const event = pressEscape();

    expect(closeEmissions()).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });
});

describe("CommandPalette filter-grammar hint", () => {
  it("shows the hint on an empty query and hides it once typing starts", async () => {
    // An empty query always renders the base actions, so the empty state
    // never appears; the grammar has to be documented elsewhere.
    await mountPalette();
    const hint = () => document.querySelector(".palette-hint");
    expect(hint()).not.toBeNull();
    expect(hint()?.textContent).toContain("hass-a");

    const input = document.querySelector<HTMLInputElement>(".palette-input");
    expect(input).not.toBeNull();
    input!.value = "8.01";
    input!.dispatchEvent(new Event("input", { bubbles: true }));
    await flushPromises();
    expect(hint()).toBeNull();
  });

  it("names the key that applies a filter", async () => {
    // Typed literally, "hass-a spring" dead-ends: words never become
    // filters on their own. The hint has to state the mechanism, Tab.
    await mountPalette();
    expect(document.querySelector(".palette-hint")?.textContent).toContain(
      "Tab",
    );
  });

  it("states the Tab mechanism at the dead end itself", async () => {
    // A query whose words are filter aliases matches nothing as text.
    // With a filter suggestion pending, the empty state has to say how
    // to apply it, not only that nothing matches.
    await mountPalette();
    const input = document.querySelector<HTMLInputElement>(".palette-input");
    input!.value = "hass-a spring";
    input!.dispatchEvent(new Event("input", { bubbles: true }));
    await flushPromises();

    const empty = document.querySelector(".palette-empty");
    expect(empty?.textContent).toContain("No subjects match");
    expect(empty?.textContent).toContain("Tab applies the suggested filter");

    // Without a pending suggestion the plain sentence stands alone.
    input!.value = "zzzz";
    input!.dispatchEvent(new Event("input", { bubbles: true }));
    await flushPromises();
    expect(document.querySelector(".palette-empty")?.textContent).not.toContain(
      "Tab",
    );
  });
});

describe("CommandPalette audit suggestions", () => {
  it("skips an attribute whose requirement group is already met", async () => {
    // Two CI-Hs meet "2 of [CI-H, CI-HW]"; the CI-HW leaf stays unmet.
    useAuditStore().reqTrees = {
      girs: reqTree({
        reqs: [
          { req: "HASS-A", fulfilled: false },
          {
            threshold: { cutoff: 2, criterion: "subjects", type: "GTE" },
            fulfilled: true,
            reqs: [
              { req: "CI-H", fulfilled: true },
              { req: "CI-HW", fulfilled: false },
            ],
          },
        ],
      }),
    };
    await mountPalette();

    const text = document.body.textContent ?? "";
    expect(text).toContain("HASS-A still needed");
    expect(text).not.toContain("CI-HW still needed");
  });
});

describe("CommandPalette catalog state", () => {
  async function typeQuery(text: string): Promise<string | undefined> {
    await mountPalette();
    const input = document.querySelector<HTMLInputElement>(".palette-input");
    input!.value = text;
    input!.dispatchEvent(new Event("input", { bubbles: true }));
    await flushPromises();
    return document.querySelector(".palette-empty")?.textContent ?? undefined;
  }

  it("says the catalog is loading rather than that nothing matches", async () => {
    catalogState.loading = true;
    const text = await typeQuery("6.006");
    expect(text).toContain("Loading the subject catalog");
    expect(text).not.toContain("No subjects match");
  });

  it("offers a retry when the catalog failed", async () => {
    catalogState.failed = true;
    const text = await typeQuery("6.006");
    expect(text).toContain("The subject catalog didn't load");
    expect(text).toContain("Try again");
  });
});

describe("CommandPalette show more", () => {
  const rowCount = () => document.querySelectorAll(".class-row").length;
  const moreRow = () =>
    document.querySelector<HTMLElement>('[data-cy="paletteShowMore"]');
  const highlightedText = () =>
    document.querySelector(".palette-row[data-highlighted]")?.textContent;

  async function typeQuery(text: string): Promise<void> {
    const input = document.querySelector<HTMLInputElement>(".palette-input");
    input!.value = text;
    input!.dispatchEvent(new Event("input", { bubbles: true }));
    await flushPromises();
  }

  async function press(key: string): Promise<void> {
    document
      .querySelector(".palette-input")
      ?.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
      );
    await flushPromises();
  }

  beforeEach(async () => {
    useCourseDataStore().subjectsInfo = Array.from({ length: 120 }, (_, i) =>
      makeSubject({
        subject_id: `99.${String(i).padStart(3, "0")}`,
        title: "Paged",
      }),
    );
    await mountPalette();
    await typeQuery("paged");
  });

  it("reveals a page at a time until every match is shown", async () => {
    expect(rowCount()).toBe(50);
    expect(moreRow()?.textContent).toContain("Show 50 more");

    moreRow()?.click();
    await flushPromises();
    expect(rowCount()).toBe(100);
    expect(moreRow()?.textContent).toContain("Show 20 more");

    moreRow()?.click();
    await flushPromises();
    expect(rowCount()).toBe(120);
    expect(moreRow()).toBeNull();
    expect(closeEmissions()).toEqual([]);
  });

  it("carries the highlight to the first new subject on Enter", async () => {
    for (let i = 0; i < 50; i++) {
      await press("ArrowDown");
    }
    expect(highlightedText()).toContain("Show 50 more");

    await press("Enter");
    expect(highlightedText()).toContain("99.050");
    await press("ArrowDown");
    expect(highlightedText()).toContain("99.051");
  });

  it("goes back to one page when the query changes", async () => {
    moreRow()?.click();
    await flushPromises();
    expect(rowCount()).toBe(100);

    await typeQuery("page");
    expect(rowCount()).toBe(50);
  });
});
