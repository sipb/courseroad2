/** Terms folded to one line, keyed by term index (not road), so a finished
 *  year stays folded across roads. */

import { reactive } from "vue";
import { STORAGE_KEYS, readValue, writeValue } from "../lib/appStorage";
import { useCourseDataStore } from "./courseData";

function load(): Set<number> {
  const stored = readValue<unknown>(STORAGE_KEYS.collapsedTerms);
  if (!Array.isArray(stored)) {
    return new Set();
  }
  return new Set(
    stored.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < 16),
  );
}

const state = reactive({ terms: load() });

function save() {
  // Opted out: the fold still applies, but only for this session.
  if (useCourseDataStore().cookiesAllowed === false) {
    return;
  }
  writeValue(STORAGE_KEYS.collapsedTerms, [...state.terms]);
}

export function isTermCollapsed(index: number): boolean {
  return state.terms.has(index);
}

export function setTermsCollapsed(indices: number[], collapsed: boolean) {
  for (const index of indices) {
    if (collapsed) {
      state.terms.add(index);
    } else {
      state.terms.delete(index);
    }
  }
  save();
}

export function toggleTermCollapsed(index: number) {
  setTermsCollapsed([index], !isTermCollapsed(index));
}

/** Putting a class into a folded term opens it, so the class is seen. */
export function expandTerm(index: number) {
  if (isTermCollapsed(index)) {
    setTermsCollapsed([index], false);
  }
}
