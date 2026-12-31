/**
 * Pinia Colada queries for the subject catalog and requirements list.
 * The cache, cross-reload persistence (IndexedDB via idb-keyval), and
 * retry are Colada plugins wired in main.ts.
 *
 * Applying happens in a `watch(query.data, ...)`, not inside `query`:
 * data the cache persister restores lands in `data` without `query`
 * running.
 */
import {
  defineQuery,
  defineQueryOptions,
  useQuery,
  useQueryCache,
  type DefineQueryOptionsTagged,
} from "@pinia/colada";
import { del } from "idb-keyval";
import { computed, watch } from "vue";
import { fireroad } from "../stores/fireroadClient";
import { useAuditStore } from "../stores/audit";
import { useCourseDataStore } from "../stores/courseData";

// Institutional data that changes on its own schedule; a few minutes of
// staleness avoids a multi-MB refetch on every route mount.
const STALE_TIME = 5 * 60 * 1000;

function catalogQueryOptions<Data>(key: string, fetch: () => Promise<Data>) {
  return defineQueryOptions({
    key: [key],
    query: fetch,
    staleTime: STALE_TIME,
    // Colada refetches on window focus by default; wasteful for a
    // multi-MB catalog.
    refetchOnWindowFocus: false,
  });
}

const subjectsQuery = catalogQueryOptions(
  "subjects",
  async () => (await fireroad.getFullCatalog()).data,
);

const reqListQuery = catalogQueryOptions(
  "reqList",
  async () => (await fireroad.getRequirementsList()).data,
);

/** Both queries are "fetch from FireRoad, apply to a store". */
function defineCatalogQuery<Data>(
  options: DefineQueryOptionsTagged<Data>,
  apply: (data: Data) => void,
) {
  return defineQuery(() => {
    const query = useQuery(options);
    watch(
      query.data,
      (data) => {
        if (data !== undefined) {
          apply(data);
        }
      },
      { immediate: true },
    );
    return query;
  });
}

export const useSubjectsQuery = defineCatalogQuery(subjectsQuery, (subjects) =>
  useCourseDataStore().applyCatalog(subjects),
);

/** Catalog state for the UI: loading and failed count only while no
 *  subjects are in yet, so a failed background refresh stays quiet. */
export function useCatalogState(
  query: ReturnType<typeof useSubjectsQuery> = useSubjectsQuery(),
) {
  const store = useCourseDataStore();
  const empty = computed(() => store.subjectsInfo.length === 0);
  return {
    loading: computed(() => empty.value && query.status.value === "pending"),
    failed: computed(() => empty.value && query.error.value !== null),
    fetching: computed(() => query.asyncStatus.value === "loading"),
    refetch: () => query.refetch(),
  };
}

export const useReqListQuery = defineCatalogQuery(reqListQuery, (data) =>
  useAuditStore().applyReqList(data),
);

/**
 * Starts both fetches before the app mounts, so a cold visit doesn't hold
 * the multi-MB catalog until the route chunks arrive. Call it after
 * isCacheReady(): refresh() skips data the persister restored fresh.
 * Needs an injection context (app.runWithContext). The queries above
 * still apply the data once App.vue mounts.
 */
export function prefetchCatalog(): void {
  const queryCache = useQueryCache();
  // A failure surfaces through the query's error when App.vue mounts.
  queryCache.refresh(queryCache.ensure(subjectsQuery)).catch(() => {});
  queryCache.refresh(queryCache.ensure(reqListQuery)).catch(() => {});
}

/** Storage key the cache persister (see main.ts) keeps both queries under. */
export const QUERY_CACHE_KEY = "courseroad-query-cache";

/** Wipes the persisted cache (cookie-consent opt-out). Best-effort. */
export async function clearPersistedQueryCache(): Promise<void> {
  try {
    return await del(QUERY_CACHE_KEY);
  } catch {
    /* best-effort */
  }
}
