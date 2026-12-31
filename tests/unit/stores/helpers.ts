/** Store-spec setup; vitest skips it, as it is not a *.spec.ts. */

import { createPinia, setActivePinia } from "pinia";
import { toast } from "../../../src/design/toast";
import type { CatalogView } from "../../../src/lib/types";
import { useCourseDataStore } from "../../../src/stores/courseData";
import { chainCatalog } from "../lib/fixtures";

/** Toast state is module-level, so a new Pinia alone keeps old toasts. */
export function freshPinia(): void {
  setActivePinia(createPinia());
  for (const t of [...toast.state.toasts]) {
    toast.dismiss(t.id);
  }
}

/** Loads a catalog (the chain by default) into the course data store. */
export function loadCatalog(
  catalog: CatalogView = chainCatalog(),
): ReturnType<typeof useCourseDataStore> {
  const courseData = useCourseDataStore();
  courseData.subjectsInfo = catalog.subjectsInfo;
  courseData.subjectsIndex = catalog.subjectsIndex;
  return courseData;
}
