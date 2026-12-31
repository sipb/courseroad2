import { beforeEach, describe, expect, it, vi } from "vitest";

const idb = vi.hoisted(() => ({
  get: vi.fn(async () => "cached"),
  set: vi.fn(async () => {}),
}));
vi.mock("idb-keyval", () => idb);

import { setConsentSource } from "../../../src/lib/appStorage";
import { queryCacheStorage } from "../../../src/queries/cacheStorage";

beforeEach(() => {
  idb.get.mockClear();
  idb.set.mockClear();
});

describe("the persisted query cache", () => {
  it("is written before the banner is answered", async () => {
    setConsentSource(() => undefined);
    await queryCacheStorage.setItem("k", "v");
    expect(idb.set).toHaveBeenCalledWith("k", "v");
  });

  it("is neither written nor read after an opt-out", async () => {
    setConsentSource(() => false);
    await queryCacheStorage.setItem("k", "v");
    expect(idb.set).not.toHaveBeenCalled();
    expect(await queryCacheStorage.getItem("k")).toBeNull();
  });
});
