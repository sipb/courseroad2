/**
 * FireRoad's login return: the browser lands on VITE_URL with a single-use
 * ?code=. Left in the address, a reload would redeem it again and fail.
 */
let pendingCode: string | undefined;

/** Must run before the router is created: it reads the address once, and its
 *  boot navigations carry the query along. */
export function captureLoginCode(): void {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("code");
  if (code === null) {
    return;
  }
  pendingCode = code;
  url.searchParams.delete("code");
  window.history.replaceState(window.history.state, "", url);
}

export function hasLoginCode(): boolean {
  return pendingCode !== undefined;
}

/** The captured code, the first time only. */
export function takeLoginCode(): string | undefined {
  const code = pendingCode;
  pendingCode = undefined;
  return code;
}
