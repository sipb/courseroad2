import { afterEach, describe, expect, it, vi } from "vitest";
import { markPlaced, takePlaced } from "../../../src/lib/placement";

describe("placement marks", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reports a class just placed in that term, once", () => {
    markPlaced("6.1010", 3);
    expect(takePlaced("6.1010", 3)).toBe(true);
    expect(takePlaced("6.1010", 3)).toBe(false);
  });

  it("keys by term: the same class elsewhere is not placed", () => {
    markPlaced("18.06", 2);
    expect(takePlaced("18.06", 4)).toBe(false);
    expect(takePlaced("18.06", 2)).toBe(true);
  });

  it("is false for a render with no placement", () => {
    expect(takePlaced("8.01", 0)).toBe(false);
  });

  it("expires, so a later remount does not replay the settle", () => {
    vi.useFakeTimers();
    markPlaced("7.012", 4);
    vi.advanceTimersByTime(1500);
    expect(takePlaced("7.012", 4)).toBe(false);
  });
});
