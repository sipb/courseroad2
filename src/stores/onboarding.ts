/**
 * First run, done on the road itself: a fresh visitor picks their own
 * year row on the canvas instead of filling in a wizard. Picking sets the
 * class year (which dates every term) and, for a first-year, lays in the
 * freshman GIR scaffold. Programs are added from the audit panel. A plain
 * module, like roadOps: each function resolves its stores at call time.
 */

import { ref } from "vue";
import { toast } from "../design/toast";
import { STORAGE_KEYS, writeValue } from "../lib/appStorage";
import { seedSelectedSubjects } from "../lib/onboarding";
import { YEAR_OPTIONS } from "../lib/offering";
import { DEFAULT_ROAD_NAME, newRoad } from "../lib/roads";
import type { Road } from "../lib/types";
import { useAuthStore } from "./auth";
import { useCourseDataStore } from "./courseData";
import { panelCollapsed } from "./panelCollapsed";
import { history } from "./history";

/** True while the canvas is asking which year row is the visitor's. */
export const choosingYear = ref(false);

export function startChoosingYear(): void {
  choosingYear.value = true;
}

/** The visitor's row: `year` is 0-based (0 is freshman). */
export function chooseYear(year: number): void {
  const store = useCourseDataStore();
  if (year === 0 && !store.subjectsLoaded) {
    // The seed is looked up in the catalog; the button waits for it too.
    return;
  }
  useAuthStore().changeSemester(year);
  const current = store.roads[store.activeRoad];
  const noClasses =
    current === undefined ||
    current.contents.selectedSubjects.every((term) => term.length === 0);
  if (year === 0 && noClasses) {
    seedFreshmanRoad();
    toast.ok(
      "Starting plan added",
      "Freshman GIRs are in place. Move or swap them as you like.",
    );
  } else {
    // A road that already has classes keeps them: no seed.
    // Named where the button is: on a phone the audit is the Progress tab
    // (the shell's 860px breakpoint), otherwise the side panel.
    const side = store.panelSide;
    const where =
      window.innerWidth < 860
        ? "under Progress"
        : panelCollapsed.value
          ? `under Progress on the ${side}`
          : `on the ${side}`;
    toast.ok(
      `Class year: ${YEAR_OPTIONS[year].label}`,
      `Next, add a program ${where} to see what's left.`,
    );
  }
  finish();
}

/** Lay the freshman GIRs into the active road in place, as one undo step. */
function seedFreshmanRoad(): void {
  const store = useCourseDataStore();
  const id = store.activeRoad;
  const current = store.roads[id];
  const prior: Road | undefined =
    current === undefined ? undefined : JSON.parse(JSON.stringify(current));
  const seeded = () =>
    newRoad(
      prior?.name ?? DEFAULT_ROAD_NAME,
      prior?.contents.coursesOfStudy ?? ["girs"],
      seedSelectedSubjects(0, store.catalog),
    );
  // The first save can move the road to a server id; follow it.
  const put = (road: Road) =>
    store.setRoad({ id: store.liveRoadKey(id), road, ignoreSet: false });
  put(seeded());
  if (prior !== undefined) {
    history.record(
      "Added freshman GIRs",
      () => put(JSON.parse(JSON.stringify(prior))),
      () => put(seeded()),
      id,
    );
  }
}

export function skipChoosingYear(): void {
  finish();
}

// Either way counts as having seen it. Not gated on consent: on a first
// run the cookie banner is still unanswered, and gating would bring the
// question back on every load.
function finish(): void {
  choosingYear.value = false;
  writeValue(STORAGE_KEYS.hasOnboarded, "true");
}
