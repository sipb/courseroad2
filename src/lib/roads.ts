/**
 * Road data plumbing: bucket conversion, sanitizing roads from FireRoad
 * or `.road` files, save/export formatting, renumbered subject-id
 * migration, road-name deduplication. The flattened save format is
 * FireRoad's contract; keep it byte-compatible.
 */

import type {
  ProgressAssertion,
  CatalogView,
  FlatRoadContents,
  Road,
  RoadContents,
  SelectedSubject,
} from "./types";
import { flatten, subjectByOldId } from "./types";
import { isCustomColor } from "./colors";
import { formatFireroadDate } from "./dates";
import { NUM_SEMESTERS } from "./offering";
import {
  cleanPrimitiveRecord,
  cleanProgressAssertions,
} from "./persistedStore";

export const DEFAULT_ROAD_ID = "$defaultroad$";
export const DEFAULT_ROAD_NAME = "My First Road";

/** Empty 16-bucket selected-subjects array. */
export function emptySelectedSubjects(): SelectedSubject[][] {
  return Array.from(Array(NUM_SEMESTERS), () => []);
}

/** A fresh road (default contents = GIRs only). */
export function newRoad(
  name: string,
  coursesOfStudy: string[] = ["girs"],
  selectedSubjects: SelectedSubject[][] = emptySelectedSubjects(),
  progressOverrides: Record<string, number> = {},
  progressAssertions: Record<string, ProgressAssertion> = {},
): Road {
  return {
    downloaded: formatFireroadDate(),
    changed: formatFireroadDate(),
    name,
    agent: "",
    contents: {
      coursesOfStudy,
      selectedSubjects,
      progressOverrides,
      progressAssertions,
    },
  };
}

/**
 * Convert a flat selected-subjects list into the 16-bucket layout
 * (subjects with missing/negative semesters land in Prior Credit).
 */
export function getSimpleSelectedSubjects(
  selectedSubjects: SelectedSubject[],
): SelectedSubject[][] {
  const simpless = emptySelectedSubjects();
  for (let i = 0; i < selectedSubjects.length; i++) {
    const s = selectedSubjects[i];
    // Write back an integer bucket in [0, 15] (Number() lets null, "" and []
    // through): missing, negative or NaN is prior credit, other junk the last.
    const n = Number(s.semester);
    const sem = !Number.isFinite(n) || n < 0 ? 0 : Math.min(15, Math.floor(n));
    s.semester = sem;
    simpless[sem].push(s);
  }
  return simpless;
}

/**
 * Normalize one incoming subject: the legacy `id` field becomes
 * `subject_id`, and a `custom_color` that names no palette entry is
 * dropped. Imports and cloud payloads carry arbitrary JSON, and the render
 * paths read `custom_color` directly.
 */
function normalizeIncomingSubject(s: SelectedSubject): SelectedSubject {
  if ("id" in s && s.id !== undefined) {
    s.subject_id = s.id;
    delete s.id;
  }
  if (!isCustomColor(s.custom_color)) {
    delete s.custom_color;
  }
  return s;
}

/**
 * Bring a road's typed counts back in step. This app writes each count to
 * both an assertion's override and progressOverrides; the old CourseRoad
 * writes only progressOverrides, and FireRoad applies the override first.
 * So a progressOverrides value that disagrees with its assertion is an
 * old-app edit, and wins (0 clears). An override with no progressOverrides
 * entry (another FireRoad client) is copied across. Ignored requirements
 * are left alone. Mutates; returns whether anything changed.
 */
export function reconcileManualProgress(contents: {
  progressOverrides: Record<string, number>;
  progressAssertions: Record<string, ProgressAssertion>;
}): boolean {
  let changed = false;
  const overrides = contents.progressOverrides;
  const assertions = contents.progressAssertions;
  for (const [id, count] of Object.entries(overrides)) {
    const assertion = assertions[id];
    if (
      assertion === undefined ||
      assertion.ignore === true ||
      assertion.override === count
    ) {
      continue;
    }
    if (count > 0) {
      assertions[id] = { override: count };
    } else {
      delete assertions[id];
      delete overrides[id];
    }
    changed = true;
  }
  for (const [id, assertion] of Object.entries(assertions)) {
    if (assertion.override !== undefined && !(id in overrides)) {
      overrides[id] = assertion.override;
      changed = true;
    }
  }
  return changed;
}

/**
 * Normalize a road object arriving from FireRoad (legacy `id` field,
 * missing progress maps, flat subject list → buckets). Mutates and
 * returns the road.
 */
export function sanitizeRoad(road: Road): Road {
  const flatSubjects = road.contents
    .selectedSubjects as unknown as SelectedSubject[];
  const newss = flatSubjects.map(normalizeIncomingSubject);
  // convert selected subjects to more convenient format
  road.contents.selectedSubjects = getSimpleSelectedSubjects(newss);
  // A legacy `[]` loses every count set on it when stringified.
  road.contents.progressOverrides = cleanPrimitiveRecord<number>(
    road.contents.progressOverrides,
    "number",
  );
  const assertions: unknown = road.contents.progressAssertions;
  if (
    typeof assertions !== "object" ||
    assertions === null ||
    Array.isArray(assertions)
  ) {
    road.contents.progressAssertions = {};
  }
  return road;
}

/**
 * Road contents flattened for saving to FireRoad / exporting as `.road`.
 * Matches the legacy byte format exactly (including the odd
 * `progressOverrides: []` default for exports).
 */
export function formatRoadContents(contents: RoadContents): FlatRoadContents {
  return Object.assign(
    {
      coursesOfStudy: ["girs"],
      progressOverrides: [] as never[],
      progressAssertions: {},
    },
    contents,
    { selectedSubjects: flatten(contents.selectedSubjects) },
  );
}

/** Renumber missing or historical subjects via `old_id`, in place.
 *  Returns whether anything changed. */
export function migrateOldSubjects(road: Road, catalog: CatalogView): boolean {
  let changed = false;
  for (let i = 0; i < NUM_SEMESTERS; i++) {
    for (let j = 0; j < road.contents.selectedSubjects[i].length; j++) {
      const subject = road.contents.selectedSubjects[i][j];
      const subjectIndex = catalog.subjectsIndex[subject.subject_id];
      const genericIndex = catalog.genericIndex[subject.subject_id];
      const notInCatalog =
        subjectIndex === undefined && genericIndex === undefined;
      const isHistorical =
        subjectIndex !== undefined &&
        catalog.subjectsInfo[subjectIndex].is_historical;
      if (notInCatalog || isHistorical) {
        // Look for subject with old ID
        const oldSubject = subjectByOldId(catalog, subject.subject_id);
        if (oldSubject !== undefined) {
          subject.subject_id = oldSubject.subject_id;
          subject.title = oldSubject.title;
          subject.units = oldSubject.total_units;
          changed = true;
        }
      }
    }
  }
  return changed;
}

/** Fields every imported subject must carry (back-filled from catalog). */
const EXPECTED_IMPORT_FIELDS = [
  "index",
  "title",
  "overrideWarnings",
  "semester",
  "units",
  "subject_id",
] as const;

export class RoadImportError extends Error {}

/**
 * Parse and sanitize `.road` file text into road pieces ready for
 * addRoad. Custom activities (`public: false`) carry their own units and
 * hours and pass through without catalog resolution. Other unknown
 * subjects are rescued via old_id or dropped and reported; missing fields
 * are back-filled from the catalog. Throws RoadImportError on malformed
 * input.
 */
export function parseRoadFile(
  text: string,
  catalog: CatalogView,
): {
  coursesOfStudy: string[];
  selectedSubjects: SelectedSubject[][];
  progressOverrides: Record<string, number>;
  /** Petitions, chosen subjects and typed counts. */
  progressAssertions: Record<string, ProgressAssertion>;
  /** subject_ids that resolved nowhere and were left out of the road. */
  droppedSubjects: string[];
} {
  let obj: FlatRoadContents;
  try {
    obj = JSON.parse(text);
  } catch (error) {
    throw new RoadImportError(`not valid JSON: ${error}`);
  }
  // JSON.parse also accepts null and bare primitives, which must surface
  // as RoadImportError.
  if (obj === null || typeof obj !== "object") {
    throw new RoadImportError("not a road object");
  }
  if (!Array.isArray(obj.selectedSubjects)) {
    throw new RoadImportError("missing selectedSubjects");
  }
  // legacy `id` field issue
  const newss = obj.selectedSubjects.map(normalizeIncomingSubject);

  const droppedSubjects: string[] = [];
  const ss = newss
    .map((s) => {
      // A custom activity carries its own units and hours and its id is
      // user-chosen, so the catalog can never resolve it; it passes through
      // whole.
      if (s.public === false) {
        if (s.overrideWarnings === undefined) {
          s.overrideWarnings = false;
        }
        return s;
      }
      // make sure it has everything; if not, fill from the catalog
      let subject;
      if (catalog.subjectsIndex[s.subject_id] !== undefined) {
        subject = catalog.subjectsInfo[catalog.subjectsIndex[s.subject_id]];
      } else if (catalog.genericIndex[s.subject_id] !== undefined) {
        subject = catalog.genericCourses[catalog.genericIndex[s.subject_id]];
      }
      if (subject === undefined) {
        subject = subjectByOldId(catalog, s.subject_id);
        if (subject !== undefined) {
          s.subject_id = subject.subject_id;
        }
      }
      if (subject !== undefined) {
        for (const f of EXPECTED_IMPORT_FIELDS) {
          if (s[f] === undefined) {
            if (f === "units") {
              s[f] = subject.total_units;
            } else {
              (s as unknown as Record<string, unknown>)[f] = (
                subject as unknown as Record<string, unknown>
              )[f];
            }
          }
        }
        return s;
      }
      if (typeof s.subject_id === "string") {
        droppedSubjects.push(s.subject_id);
      }
      return undefined;
    })
    .filter((s): s is SelectedSubject => s !== undefined);

  return {
    coursesOfStudy: Array.isArray(obj.coursesOfStudy)
      ? obj.coursesOfStudy.filter((c): c is string => typeof c === "string")
      : ["girs"],
    selectedSubjects: getSimpleSelectedSubjects(ss),
    // The legacy export writes `[]`, on which a count is dropped when saved.
    progressOverrides: cleanPrimitiveRecord<number>(
      obj.progressOverrides,
      "number",
    ),
    progressAssertions: cleanProgressAssertions(obj.progressAssertions),
    droppedSubjects,
  };
}

/** "Name (2)", "Name (3)", ...: first numbered name not in otherNames. */
export function renumberName(name: string, otherNames: string[]): string {
  let newName;
  let copyIndex = 2;
  while (newName === undefined) {
    const copyName = name + " (" + copyIndex + ")";
    if (otherNames.indexOf(copyName) === -1) {
      newName = copyName;
    }
    copyIndex++;
  }
  return newName;
}

/**
 * The first free name from `base`: `base` itself, then "base (2)",
 * "base (3)". Compared case-insensitively, like otherRoadHasName.
 */
export function uniqueRoadName(
  roads: Record<string, Road>,
  base: string,
): string {
  const taken = new Set(
    Object.values(roads).map((road) => road.name.toLowerCase()),
  );
  if (!taken.has(base.toLowerCase())) {
    return base;
  }
  let copyIndex = 2;
  while (taken.has(`${base} (${copyIndex})`.toLowerCase())) {
    copyIndex++;
  }
  return `${base} (${copyIndex})`;
}

/** Case-insensitive check that another road already uses `roadName`. */
export function otherRoadHasName(
  roads: Record<string, Road>,
  roadID: string,
  roadName: string,
): boolean {
  const otherRoadNames = Object.keys(roads).map((road) =>
    road === roadID ? undefined : roads[road].name.toLowerCase(),
  );
  return otherRoadNames.indexOf(roadName.toLowerCase()) >= 0;
}

/** An untouched starter road: no subjects placed, only the GIRs program. */
export function isPristineRoad(road: Road): boolean {
  const programs = road.contents.coursesOfStudy;
  return (
    road.contents.selectedSubjects.every((bucket) => bucket.length === 0) &&
    programs.length === 1 &&
    programs[0] === "girs"
  );
}

/** Key for the road that replaces the only one. Never reused, so undo
 *  entries for an earlier starter don't land on it. */
export function newStarterID(): string {
  return `$defaultroad${Date.now()}$`;
}

/** A road the app made that nobody has touched: not worth saving. */
export function isUnusedStarter(id: string, road: Road): boolean {
  return /^\$defaultroad\d*\$$/.test(id) && isPristineRoad(road);
}
