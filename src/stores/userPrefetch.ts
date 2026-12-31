/** A returning student's FireRoad reads, sent from main.ts in parallel.
 *  Each is taken once; leftovers are dropped so none outlives boot sync. */

import { APP_VERSION, STORAGE_KEYS, readValue } from "../lib/appStorage";
import { hasLoginCode } from "../lib/loginCode";
import type { AccessInfo } from "../lib/types";
import { fireroad, setFireroadToken } from "./fireroadClient";

const requests = {
  verify: () => fireroad.verify(),
  roads: () => fireroad.getRoads(),
  notes: () => fireroad.getNotes(),
  favorites: () => fireroad.getFavorites(),
};

type RequestKey = keyof typeof requests;
type RequestResult<K extends RequestKey> = ReturnType<(typeof requests)[K]>;
type RoadResult = ReturnType<typeof fireroad.getRoad>;

/** Backstop for a path that never reaches discardUserPrefetch. */
const MAX_AGE_MS = 30_000;

const pending: { [K in RequestKey]?: RequestResult<K> } = {};
let pendingRoad: { id: string; result: RoadResult } | undefined;
let startedAt = 0;

function dropIfOld(): void {
  if (Date.now() - startedAt > MAX_AGE_MS) {
    discardUserPrefetch();
  }
}

/** Silences an unused prefetch's rejection; whoever takes it still sees it. */
function quiet<T>(promise: Promise<T>): Promise<T> {
  promise.catch(() => {});
  return promise;
}

/** The login boot will use; none on a version change, which clears it. */
function storedLogin(): AccessInfo | undefined {
  const version = readValue<string>(STORAGE_KEYS.versionNumber);
  if (version !== undefined && version !== APP_VERSION) {
    return undefined;
  }
  const accessInfo = readValue<AccessInfo>(STORAGE_KEYS.accessInfo);
  return accessInfo !== undefined && typeof accessInfo === "object"
    ? accessInfo
    : undefined;
}

/** No-op without a stored login. Also fetches `roadID` if it is a server
 *  road (local ids carry a "$"). */
export function prefetchUserData(roadID?: string): void {
  const accessInfo = storedLogin();
  // A login return replaces the stored token.
  if (accessInfo === undefined || hasLoginCode()) {
    return;
  }
  setFireroadToken(accessInfo.access_token);
  startedAt = Date.now();
  pending.verify = quiet(requests.verify());
  pending.roads = quiet(requests.roads());
  pending.notes = quiet(requests.notes());
  pending.favorites = quiet(requests.favorites());
  if (roadID !== undefined && roadID !== "" && !roadID.includes("$")) {
    pendingRoad = { id: roadID, result: quiet(fireroad.getRoad(roadID)) };
  }
}

/** The prefetched response for `key` the first time, else a new fetch. */
export function fetchUser<K extends RequestKey>(key: K): RequestResult<K> {
  dropIfOld();
  const prefetched = pending[key];
  if (prefetched !== undefined) {
    delete pending[key];
    return prefetched;
  }
  return requests[key]() as RequestResult<K>;
}

/** The prefetched road if it is `roadID` and unused, else a new fetch. */
export function fetchRoad(roadID: string): RoadResult {
  dropIfOld();
  if (pendingRoad?.id === roadID) {
    const { result } = pendingRoad;
    pendingRoad = undefined;
    return result;
  }
  return fireroad.getRoad(roadID);
}

/** Drops whatever boot sync did not use. */
export function discardUserPrefetch(): void {
  for (const key of Object.keys(pending) as RequestKey[]) {
    delete pending[key];
  }
  pendingRoad = undefined;
}
