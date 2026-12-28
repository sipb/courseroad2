// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import CookieConsent from "../../../src/components/shell/CookieConsent.vue";
import { cookies } from "../../../src/lib/cookies";
import { STORAGE_KEYS } from "../../../src/lib/appStorage";
import { newRoad } from "../../../src/lib/roads";
import { useAuthStore } from "../../../src/stores/auth";
import { useCourseDataStore } from "../../../src/stores/courseData";
import { storedEntry } from "../lib/fixtures";

/**
 * The consent flush. Every road save before the banner is answered is
 * skipped by saveLocal's consent guard, so accepting must write the roads
 * on screen, not only the consent marker.
 */
describe("CookieConsent accept", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
  });

  it("writes the roads held in memory when consent is granted", async () => {
    const store = useCourseDataStore();
    useAuthStore();
    store.setRoad({ id: "$0$", road: newRoad("Pre-consent"), ignoreSet: true });

    const wrapper = mount(CookieConsent);
    expect(localStorage.getItem(STORAGE_KEYS.newRoads)).toBeNull();

    await wrapper.get("[data-cy=acceptCookies]").trigger("click");

    const raw = localStorage.getItem(STORAGE_KEYS.newRoads);
    expect(raw).not.toBeNull();
    const saved = JSON.parse(raw as string).v as Record<
      string,
      { name: string }
    >;
    expect(saved["$0$"].name).toBe("Pre-consent");
    wrapper.unmount();
  });

  it("does not save on mount for a returning consented visitor", () => {
    // The stored-answer path runs during setup, before restoreFromStorage
    // has hydrated the roads. A flush here would overwrite the stored map
    // with the empty default road, so the accept click is the only path
    // that saves.
    localStorage.setItem(
      STORAGE_KEYS.newRoads,
      storedEntry({ $0$: newRoad("Kept") }),
    );
    localStorage.setItem(STORAGE_KEYS.consent, storedEntry("true"));
    const store = useCourseDataStore();
    useAuthStore();

    const wrapper = mount(CookieConsent);

    expect(store.cookiesAllowed).toBe(true);
    const saved = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.newRoads) as string,
    ).v as Record<string, { name: string }>;
    expect(saved["$0$"].name).toBe("Kept");
    wrapper.unmount();
  });
});

describe("CookieConsent opt out", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
  });

  const optedOut = () =>
    localStorage.getItem(STORAGE_KEYS.consent)?.includes("optout") ?? false;

  it("opts out at once when no roads are saved", async () => {
    const wrapper = mount(CookieConsent);
    await wrapper.get("[data-cy=optOutCookies]").trigger("click");
    expect(optedOut()).toBe(true);
    wrapper.unmount();
  });

  it("asks before deleting saved roads, and can be backed out of", async () => {
    const saved = storedEntry({ $0$: newRoad("A"), $1$: newRoad("B") });
    localStorage.setItem(STORAGE_KEYS.newRoads, saved);
    const wrapper = mount(CookieConsent, { attachTo: document.body });

    await wrapper.get("[data-cy=optOutCookies]").trigger("click");
    expect(wrapper.text()).toContain("2 roads");
    expect(localStorage.getItem(STORAGE_KEYS.newRoads)).toBe(saved);
    expect(document.activeElement?.textContent?.trim()).toBe("Go back");

    await (document.activeElement as HTMLElement).click();
    await wrapper.vm.$nextTick();
    expect(optedOut()).toBe(false);

    await wrapper.get("[data-cy=optOutCookies]").trigger("click");
    await wrapper.get("[data-cy=confirmOptOut]").trigger("click");
    expect(localStorage.getItem(STORAGE_KEYS.newRoads)).toBeNull();
    expect(optedOut()).toBe(true);
    wrapper.unmount();
  });

  it("leaves the old app's cookies in place", async () => {
    cookies.set("versionNumber", "1.0.0");
    const wrapper = mount(CookieConsent);
    await wrapper.get("[data-cy=optOutCookies]").trigger("click");
    expect(cookies.isKey("versionNumber")).toBe(true);
    cookies.remove("versionNumber");
    wrapper.unmount();
  });
});
