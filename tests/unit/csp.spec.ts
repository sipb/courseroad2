import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The CSP allows the inline scripts in index.html by hash. The build's meta
// tag computes its hashes; the .htaccess headers are static, so editing an
// inline script (even its whitespace) must update them too.
const read = (path: string) => readFileSync(path, "utf8");

const inlineHashes = [
  ...read("index.html").matchAll(
    /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g,
  ),
].map(
  ([, body]) =>
    `'sha256-${createHash("sha256").update(body!).digest("base64")}'`,
);

describe.each(["development", "production"])("%s .htaccess CSP", (env) => {
  const scriptSrc = read(`deploy/${env}/.htaccess`).match(
    /script-src ([^;"]*)/,
  )?.[1];

  it("allows every inline script in index.html by its hash", () => {
    expect(inlineHashes.length).toBeGreaterThan(0);
    for (const hash of inlineHashes) expect(scriptSrc).toContain(hash);
  });

  it("allows no stale hashes", () => {
    const listed = scriptSrc?.match(/'sha256-[^']+'/g) ?? [];
    expect(listed.sort()).toEqual([...inlineHashes].sort());
  });
});
