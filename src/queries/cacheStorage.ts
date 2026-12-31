/** Pinia Colada's persisted query cache (IndexedDB). Catalog data, so it
 *  is kept like a preference: stored until an opt-out. */
import { get, set } from "idb-keyval";
import { storageAllowed } from "../lib/appStorage";

export const queryCacheStorage = {
  async getItem(key: string): Promise<string | null> {
    if (!storageAllowed("pref")) {
      return null;
    }
    return (await get<string>(key)) ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    if (!storageAllowed("pref")) {
      return;
    }
    await set(key, value);
  },
};
