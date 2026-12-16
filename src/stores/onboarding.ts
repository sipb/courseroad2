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
  useAuthStore().changeSemester(year);
  if (year === 0) {
    const store = useCourseDataStore();
    // Seed the active (default) road in place so we don't fork a road.
    const id = store.activeRoad;
    const current = store.roads[id];
    store.setRoad({
      id,
      road: newRoad(
        current?.name ?? DEFAULT_ROAD_NAME,
        current?.contents.coursesOfStudy ?? ["girs"],
        seedSelectedSubjects(0, store.catalog),
      ),
      ignoreSet: false,
    });
    store.fulfillmentNeeded = "all";
    history.clear();
    toast.ok(
      "Starting plan added",
      "Freshman GIRs are in place. Move or swap them as you like.",
    );
  } else {
    // Named where the button is: on a phone the audit is the Progress tab
    // (the shell's 860px breakpoint), otherwise the side panel.
    const side = useCourseDataStore().panelSide;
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
