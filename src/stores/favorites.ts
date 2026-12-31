/**
 * Favorite subjects, in order. Logged in, FireRoad holds them, shared with
 * its other clients. Logged out, they stay in this browser under the storage
 * consent and merge into FireRoad at login (cloudSync.ts).
 */

import { defineStore } from "pinia";
import { STORAGE_KEYS, readValue } from "../lib/appStorage";
import { createCloudSync, expectSuccess, type SyncedState } from "./cloudSync";
import { fireroad } from "./fireroadClient";
import { fetchUser } from "./userPrefetch";

function readLocalFavorites(): string[] {
  const stored = readValue<string[]>(STORAGE_KEYS.favorites);
  return Array.isArray(stored)
    ? stored.filter((id): id is string => typeof id === "string")
    : [];
}

interface FavoritesState extends SyncedState<boolean> {
  /** Subject ids, oldest favorite first. */
  ids: string[];
}

const sync = createCloudSync<string[], boolean, FavoritesState>({
  name: "favorites",
  storageKey: STORAGE_KEYS.favorites,
  readLocal: readLocalFavorites,
  current: (store) => [...store.ids],
  replace: (store, ids) => {
    store.ids = ids;
  },
  async fetchCloud() {
    const data = expectSuccess(await fetchUser("favorites"), "favorites");
    return (data.favorites ?? []).filter(
      (id): id is string => typeof id === "string",
    );
  },
  async saveCloud(ids) {
    expectSuccess(await fireroad.setFavorites(ids), "set_favorites");
  },
  // Favorites made logged out are appended, in their order; toggles made
  // while the fetch was in flight win.
  merge(cloud, local, edits) {
    let merged = [...cloud];
    for (const id of local) {
      if (!merged.includes(id)) {
        merged.push(id);
      }
    }
    for (const [id, favorite] of Object.entries(edits)) {
      merged = merged.filter((existing) => existing !== id);
      if (favorite) {
        merged.push(id);
      }
    }
    const changed =
      merged.length !== cloud.length || merged.some((id, i) => id !== cloud[i]);
    return { value: merged, changed };
  },
  saveFailed: [
    "Couldn't save your favorites",
    "They're kept in this tab and will be saved with your next change.",
  ],
});

export const useFavoritesStore = defineStore("favorites", {
  state: (): FavoritesState => ({
    ids: readLocalFavorites(),
    cloudLoaded: false,
    editsBeforeLoad: {},
  }),

  actions: {
    isFavorite(subjectId: string): boolean {
      return this.ids.includes(subjectId);
    },

    /** Add or remove one subject. A new favorite goes to the end. */
    setFavorite(subjectId: string, favorite: boolean) {
      if (this.isFavorite(subjectId) === favorite) {
        return;
      }
      this.ids = favorite
        ? [...this.ids, subjectId]
        : this.ids.filter((id) => id !== subjectId);
      sync.afterEdit(this, subjectId, favorite);
    },

    toggleFavorite(subjectId: string) {
      this.setFavorite(subjectId, !this.isFavorite(subjectId));
    },

    /** After login: fetch the cloud list and fold in local changes. */
    loadFromCloud(): Promise<void> {
      return sync.load(this);
    },
  },
});
