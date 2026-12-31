import { beforeEach, describe, expect, it } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { toast } from "../../../src/design/toast";
import { STORAGE_KEYS } from "../../../src/lib/appStorage";
import { newRoad } from "../../../src/lib/roads";
import { useAuthStore } from "../../../src/stores/auth";
import { useCourseDataStore } from "../../../src/stores/courseData";
import { storedEntry } from "../lib/fixtures";

/** restoreFromStorage against damaged storage: recovery must be reported, not silent. */
describe("auth.restoreFromStorage", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    while (toast.state.toasts.length > 0) {
      toast.dismiss(toast.state.toasts[0].id);
    }
  });

  it("restores a valid stored road map without comment", () => {
    const store = useCourseDataStore();
    localStorage.setItem(
      STORAGE_KEYS.newRoads,
      storedEntry({ $0$: newRoad("Saved") }),
    );
    useAuthStore().restoreFromStorage();
    expect(store.roads["$0$"].name).toBe("Saved");
    expect(store.activeRoad).toBe("$0$");
    expect(toast.state.toasts).toHaveLength(0);
  });

  it("says so when the stored roads are unreadable (N8)", () => {
    localStorage.setItem(STORAGE_KEYS.newRoads, '{"v":{"$0$"');
    useAuthStore().restoreFromStorage();
    const messages = toast.state.toasts.map((t) => t.message);
    expect(messages).toContain("Saved roads couldn't be read");
  });

  it("says so when some stored roads are dropped by sanitization (N8)", () => {
    const store = useCourseDataStore();
    localStorage.setItem(
      STORAGE_KEYS.newRoads,
      storedEntry({ $0$: newRoad("Saved"), $1$: "not a road" }),
    );
    useAuthStore().restoreFromStorage();
    expect(store.roads["$0$"].name).toBe("Saved");
    const messages = toast.state.toasts.map((t) => t.message);
    expect(messages).toContain("A saved road couldn't be read");
  });
});
