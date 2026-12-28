// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import AboutSheet from "../../../src/components/sheets/AboutSheet.vue";

async function oldVersion(url: string): Promise<HTMLElement | null> {
  vi.stubEnv("VITE_LEGACY_URL", url);
  mount(AboutSheet, { props: { modelValue: true }, attachTo: document.body });
  await flushPromises();
  return document.querySelector("[data-cy=oldVersion]");
}

afterEach(() => {
  vi.unstubAllEnvs();
  document.body.innerHTML = "";
});

describe("AboutSheet's link to the old CourseRoad", () => {
  it("points at the configured address", async () => {
    const link = (
      await oldVersion("https://courseroad.mit.edu/legacy/")
    )?.querySelector("a");
    expect(link?.getAttribute("href")).toBe(
      "https://courseroad.mit.edu/legacy/",
    );
    expect(link?.textContent).toContain("courseroad.mit.edu/legacy");
  });

  it("is hidden while there is no address", async () => {
    expect(await oldVersion("")).toBeNull();
    expect(document.body.textContent).toContain("Built by");
  });
});
