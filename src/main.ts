import { createApp } from "vue";
import { createPinia } from "pinia";
import { PiniaColada } from "@pinia/colada";
import {
  PiniaColadaCachePersister,
  isCacheReady,
} from "@pinia/colada-plugin-cache-persister";
import { PiniaColadaRetry } from "@pinia/colada-plugin-retry";
import { DataLoaderPlugin } from "vue-router/experimental";

import { router } from "./router.ts";
import App from "./App.vue";
import { QUERY_CACHE_KEY, prefetchCatalog } from "./queries/catalog";
import { queryCacheStorage } from "./queries/cacheStorage";

import "./css/fonts.css";
import "./design/tokens.css";
import "virtual:department-colors.css";
import "./css/app.css";
import {
  applyThemeAttribute,
  resolveTheme,
  systemPrefersDark,
} from "./design/tokens";
import {
  fatalError,
  isChunkLoadError,
  recoverFromChunkLoadError,
} from "./lib/errorBoundary";
import {
  migrateLegacyCookies,
  recordOldAppUse,
  separateStoreSnapshot,
} from "./lib/legacyStorage";
import { persistedThemeMode } from "./lib/persistedStore";
import { trackVisibleViewport } from "./lib/platform";
import { prefetchUserData } from "./stores/userPrefetch";

// Move any legacy cookie state into origin-isolated storage before
// anything reads it. After these three the app never reads document.cookie.
migrateLegacyCookies();
// Off the old app's snapshot key, before the theme reads it.
separateStoreSnapshot();
// Before the store reads its default road layout.
recordOldAppUse();

// Sizes the command palette above the on-screen keyboard.
trackVisibleViewport();

// Apply the persisted theme before first paint to avoid a flash.
applyThemeAttribute(resolveTheme(persistedThemeMode(), systemPrefersDark()));

const pinia = createPinia();
const app = createApp(App);
app.use(pinia);
app.use(PiniaColada, {
  plugins: [
    // IndexedDB (idb-keyval), not localStorage: the catalog alone runs
    // several MB, more than localStorage should carry.
    PiniaColadaCachePersister({
      key: QUERY_CACHE_KEY,
      storage: queryCacheStorage,
    }),
    // Plain GETs against FireRoad; worth a few retries with backoff
    // before surfacing an error.
    PiniaColadaRetry(),
  ],
});
// Before the router: adds the navigation guards useAppBootLoader runs in.
app.use(DataLoaderPlugin, { router });
app.use(router);

// Last resort: an uncaught error in render, a watcher, or a lifecycle
// hook otherwise leaves the crashed screen up. Roads are persisted as
// they're edited, so a reload is safe.
app.config.errorHandler = (err, _instance, info) => {
  console.error("Unhandled error:", err, info);
  fatalError.value = true;
};

// A lazy chunk that fails to load: Vite reports it as vite:preloadError,
// the router when it was a route component.
window.addEventListener("vite:preloadError", () => {
  recoverFromChunkLoadError();
});
router.onError((error) => {
  if (isChunkLoadError(error)) {
    recoverFromChunkLoadError();
  }
});

// Only (app) pages prefetch: their boot loader takes or drops the reads.
// history.location omits the /dev base; resolve() skips catch-all redirects.
let initialRoute = router.resolve(router.options.history.location);
const initialRedirect = initialRoute.matched.at(-1)?.redirect;
if (initialRedirect !== undefined && typeof initialRedirect !== "function") {
  initialRoute = router.resolve(initialRedirect);
}
if (initialRoute.matched.some((record) => record.name === "/(app)")) {
  prefetchUserData(
    "road" in initialRoute.params ? initialRoute.params.road : undefined,
  );
}

// The catalog fetch starts once the persisted cache is restored, without
// waiting for router.isReady() (route chunks and the boot loader).
const catalogStarted = isCacheReady().then(() => {
  app.runWithContext(prefetchCatalog);
});

// router.isReady() rejects if the initial navigation fails; catch so the
// app still mounts.
void Promise.all([catalogStarted, router.isReady()])
  .catch(() => {})
  .then(() => {
    app.mount("#app");
  });
