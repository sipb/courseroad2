// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  captureLoginCode,
  hasLoginCode,
  takeLoginCode,
} from "../../../src/lib/loginCode";

describe("login code", () => {
  beforeEach(() => {
    takeLoginCode();
    window.history.replaceState({}, "", "/");
  });

  it("moves the code out of the address, keeping the rest", () => {
    window.history.replaceState({ a: 1 }, "", "/road/x?code=abc&demo=1#top");
    captureLoginCode();
    expect(window.location.pathname).toBe("/road/x");
    expect(window.location.search).toBe("?demo=1");
    expect(window.location.hash).toBe("#top");
    expect(window.history.state).toEqual({ a: 1 });
    expect(hasLoginCode()).toBe(true);
  });

  it("hands the code out once", () => {
    window.history.replaceState({}, "", "/?code=abc");
    captureLoginCode();
    expect(takeLoginCode()).toBe("abc");
    expect(takeLoginCode()).toBeUndefined();
    expect(hasLoginCode()).toBe(false);
  });

  it("leaves an address without a code alone", () => {
    window.history.replaceState({}, "", "/road?demo=1");
    captureLoginCode();
    expect(window.location.search).toBe("?demo=1");
    expect(hasLoginCode()).toBe(false);
  });
});
