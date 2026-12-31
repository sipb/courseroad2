// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  agentLabel,
  claimTabID,
  getAgent,
  randomTabID,
} from "../../../src/lib/agent";
import {
  STORAGE_KEYS,
  readValue,
  setConsentSource,
} from "../../../src/lib/appStorage";
import { storedEntry } from "./fixtures";

/**
 * FireRoad stores the agent string with each road and compares it to decide
 * whether a save conflicts.
 */

// Storage mechanics, not the consent rule: consent is granted.
beforeEach(() => setConsentSource(() => true));

afterEach(() => {
  setConsentSource(() => undefined);
  sessionStorage.clear();
  localStorage.clear();
});

describe("getAgent", () => {
  afterEach(() => vi.restoreAllMocks());

  it("stamps platform, browser, tab id, and a code", () => {
    // jsdom reports its own platform/browser; the shape is what matters.
    expect(getAgent("3")).toMatch(/^.* .* Tab 3 #[0-9a-z]{5}$/);
  });

  it("names an unrecognized browser", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (X11; Linux x86_64) Something",
    );
    expect(agentLabel(getAgent("1"))).toBe("Linux Browser Tab 1");
  });

  it("stays the same within a page load", () => {
    expect(getAgent("1")).toBe(getAgent("1"));
  });

  it("differs between page loads with the same tab id", async () => {
    vi.resetModules();
    const other = await import("../../../src/lib/agent");
    expect(other.getAgent("1")).not.toBe(getAgent("1"));
  });

  it("fits FireRoad's 50-character column with the tab and code whole", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Safari/537.36",
    );
    const agent = getAgent("a1b2c3d4e5");
    expect(agent.length).toBeLessThanOrEqual(50);
    expect(agent).toMatch(/ Tab a1b2c3d4e5 #[0-9a-z]{5}$/);
  });
});

describe("agentLabel", () => {
  it("hides the code", () => {
    expect(agentLabel(getAgent("2"))).toMatch(/ Tab 2$/);
  });

  it("leaves other clients' and older labels alone", () => {
    expect(agentLabel("Win32 Chrome Tab 2")).toBe("Win32 Chrome Tab 2");
    expect(agentLabel("iPhone")).toBe("iPhone");
  });
});

describe("randomTabID", () => {
  it("returns lowercase hex", () => {
    for (let i = 0; i < 20; i++) {
      expect(randomTabID()).toMatch(/^[0-9a-f]+$/);
    }
  });
});

describe("claimTabID", () => {
  it("claims id 1 in a fresh browser and registers it", () => {
    expect(claimTabID()).toBe("1");
    expect(sessionStorage.tabID).toBe("1");
    expect(readValue(STORAGE_KEYS.tabs)).toEqual({ ids: [1] });
  });

  it("allocates max+1 when other tabs exist", () => {
    claimTabID();
    sessionStorage.clear(); // a second tab: same origin storage, new session
    expect(claimTabID()).toBe("2");
    expect(readValue(STORAGE_KEYS.tabs)).toEqual({ ids: [1, 2] });
  });

  it("reuses this tab's existing id and re-registers it if dropped", () => {
    sessionStorage.tabID = "7";
    expect(claimTabID()).toBe("7");
    expect(readValue(STORAGE_KEYS.tabs)).toEqual({ ids: [7] });
    expect(claimTabID()).toBe("7");
    expect(readValue(STORAGE_KEYS.tabs)).toEqual({ ids: [7] });
  });

  it("retries when a concurrently-opening tab claims the same number first", () => {
    // Simulate a second tab stealing the claim for tab number 1 right
    // after our write, before we read it back.
    let claimWrites = 0;
    const originalSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      originalSetItem.call(this, key, value);
      if (this === localStorage && key === STORAGE_KEYS.tabClaim) {
        claimWrites++;
        if (claimWrites === 1) {
          originalSetItem.call(
            this,
            STORAGE_KEYS.tabClaim,
            storedEntry({ n: 1, token: "other-tab" }),
          );
        }
      }
    });

    expect(claimTabID()).toBe("2");
    expect(readValue(STORAGE_KEYS.tabs)).toEqual({ ids: [1, 2] });

    vi.restoreAllMocks();
  });

  it("still returns an id where sessionStorage access throws", () => {
    // Safari's block-all setting makes the sessionStorage global itself
    // throw on access. The claim must degrade to an unpersisted id, the
    // way appStorage treats unreadable localStorage as absent.
    vi.stubGlobal(
      "sessionStorage",
      new Proxy(
        {},
        {
          get() {
            throw new DOMException("blocked", "SecurityError");
          },
          set(): boolean {
            throw new DOMException("blocked", "SecurityError");
          },
        },
      ),
    );
    try {
      expect(claimTabID()).toBe("1");
      expect(readValue(STORAGE_KEYS.tabs)).toEqual({ ids: [1] });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
