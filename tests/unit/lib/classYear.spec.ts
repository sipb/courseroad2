import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchClassYear } from "../../../src/lib/classYear";

function stubFetch(impl: () => Promise<Response>) {
  const fetchMock = vi.fn((_url: string, _init?: RequestInit) => impl());
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe("fetchClassYear", () => {
  it("looks up the kerb, keeping 0 for freshmen", async () => {
    const fetchMock = stubFetch(() => json({ year: 0 }));
    expect(await fetchClassYear("tim@mit.edu")).toBe(0);
    expect(fetchMock.mock.calls[0][0]).toBe("/cgi-bin/people.py?kerb=tim");
  });

  it("does not ask about an address that isn't MIT's", async () => {
    const fetchMock = stubFetch(() => json({ year: 2 }));
    expect(await fetchClassYear("user12@fireroad.mit.edu")).toBeUndefined();
    expect(await fetchClassYear(undefined)).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["a refusal", () => json({ error: "user is not a student" }, 400)],
    ["an error body", () => json({ error: "x" })],
    ["null", () => json(null)],
    ["a year out of range", () => json({ year: -1 })],
    ["a year past the fifth", () => json({ year: 5 })],
    ["a page", () => Promise.resolve(new Response("<!doctype html>"))],
    ["a network error", () => Promise.reject(new TypeError("offline"))],
  ])("reads %s as no year", async (_name, impl) => {
    stubFetch(impl);
    expect(await fetchClassYear("tim@mit.edu")).toBeUndefined();
  });
});
