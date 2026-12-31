/**
 * Road lifecycle operations shared by the shell surfaces (header
 * switcher, palette, import dialog, onboarding seeding). A plain module,
 * not a Pinia store: each function resolves its stores at call time.
 */

import { toRaw } from "vue";
import { toast } from "../design/toast";
import { downloadRoadFile } from "../lib/download";
import {
  DEFAULT_ROAD_NAME,
  emptySelectedSubjects,
  isUnusedStarter,
  newRoad,
  renumberName,
} from "../lib/roads";
import type { ProgressAssertion, Road, SelectedSubject } from "../lib/types";
import { useAuthStore } from "./auth";
import { useCourseDataStore } from "./courseData";
import { history } from "./history";

export function switchRoad(roadID: string): void {
  useCourseDataStore().setActiveRoad(roadID);
}

/** Create a road under a temp id (promoted to a server id on save). */
export function addRoad(
  roadName: string,
  cos: string[] = ["girs"],
  ss: SelectedSubject[][] = emptySelectedSubjects(),
  overrides: Record<string, number> = {},
  assertions: Record<string, ProgressAssertion> = {},
): string {
  const store = useCourseDataStore();
  const auth = useAuthStore();
  const tempRoadID = nextTempRoadID();
  const road = newRoad(roadName, cos, ss, overrides, assertions);
  store.setRoad({ id: tempRoadID, road, ignoreSet: false });
  store.setActiveRoad(tempRoadID);
  auth.newRoads.push(tempRoadID);
  return tempRoadID;
}

/** First free "$n$": the newRoads length alone reissues a live id after a
 *  delete-then-create. */
function nextTempRoadID(): string {
  const store = useCourseDataStore();
  const auth = useAuthStore();
  let tempNumber = auth.newRoads.length;
  while (
    "$" + tempNumber + "$" in store.roads ||
    auth.newRoads.includes("$" + tempNumber + "$")
  ) {
    tempNumber++;
  }
  return "$" + tempNumber + "$";
}

export function createRoad(): void {
  const store = useCourseDataStore();
  const existingNames = Object.values(store.roads).map((r) => r.name);
  const name = existingNames.includes("Untitled road")
    ? renumberName("Untitled road", existingNames)
    : "Untitled road";
  const id = addRoad(name);
  history.record(
    `Created road “${name}”`,
    () => removeRoadEverywhere(id),
    () => {
      store.setRoad({ id, road: newRoad(name), ignoreSet: false });
      store.setActiveRoad(id);
      reregisterLocalRoad(id);
    },
    id,
  );
}

/**
 * Loads a road that is still the blank placeholder getUserData left.
 * Acting on the placeholder would save it over the server copy, so on
 * failure (or a delete meanwhile) this says the action didn't happen and
 * returns false. `outcome` is the past-tense verb, e.g. "deleted".
 */
export async function loadRoadFor(
  roadID: string,
  outcome: string,
): Promise<boolean> {
  const store = useCourseDataStore();
  await useAuthStore().retrieveRoad(roadID);
  if (store.unretrieved.includes(roadID) || !(roadID in store.roads)) {
    toast.warn(
      `This road hasn't loaded yet, so it wasn't ${outcome}`,
      "Check your connection and try again.",
    );
    return false;
  }
  return true;
}

export async function duplicateRoad(sourceID: string): Promise<void> {
  const store = useCourseDataStore();
  if (store.roads[sourceID] === undefined) {
    return;
  }
  if (
    store.unretrieved.includes(sourceID) &&
    !(await loadRoadFor(sourceID, "duplicated"))
  ) {
    return;
  }
  const src = store.roads[sourceID];
  const name = renumberName(
    src.name,
    Object.values(store.roads).map((r) => r.name),
  );
  const id = addRoad(
    name,
    src.contents.coursesOfStudy.slice(0),
    JSON.parse(JSON.stringify(src.contents.selectedSubjects)),
    { ...src.contents.progressOverrides },
    structuredClone(toRaw(src.contents.progressAssertions)),
  );
  history.record(
    `Duplicated “${src.name}”`,
    () => removeRoadEverywhere(id),
    () => {
      store.setRoad({
        id,
        road: newRoad(
          name,
          src.contents.coursesOfStudy.slice(0),
          JSON.parse(JSON.stringify(src.contents.selectedSubjects)),
          { ...src.contents.progressOverrides },
          structuredClone(toRaw(src.contents.progressAssertions)),
        ),
        ignoreSet: false,
      });
      store.setActiveRoad(id);
      reregisterLocalRoad(id);
    },
    id,
  );
}

function removeRoadEverywhere(roadID: string): void {
  useAuthStore().deleteRoad(roadID);
}

/**
 * A replayed redo that recreates a road must re-register its id in
 * auth.newRoads, which the undo spliced out.
 */
function reregisterLocalRoad(roadID: string): void {
  const auth = useAuthStore();
  if (roadID.includes("$") && !auth.newRoads.includes(roadID)) {
    auth.newRoads.push(roadID);
  }
}

export async function deleteRoadWithUndo(roadID: string): Promise<void> {
  const store = useCourseDataStore();
  const auth = useAuthStore();
  // Undo restores a snapshot, which must be the real road.
  if (
    store.unretrieved.includes(roadID) &&
    !(await loadRoadFor(roadID, "deleted"))
  ) {
    return;
  }
  const road = store.roads[roadID];
  if (road === undefined) {
    return;
  }
  const name = road.name;
  const snapshot: Road = JSON.parse(JSON.stringify(road));
  const restore = () => {
    // FireRoad already deleted a saved road: it returns under a temporary
    // key to be created again, aliased so older history still finds it.
    const id = roadID.includes("$") ? roadID : nextTempRoadID();
    if (id !== roadID) {
      store.aliasRoadKey(roadID, id);
    }
    store.setRoad({
      id,
      road: JSON.parse(JSON.stringify(snapshot)),
      ignoreSet: false,
    });
    store.setActiveRoad(id);
    if (!auth.newRoads.includes(id)) {
      auth.newRoads.push(id);
    }
    // The empty stand-in goes, unless it has been used or renamed.
    if (
      starterID !== undefined &&
      store.roads[starterID]?.name === DEFAULT_ROAD_NAME &&
      isUnusedStarter(starterID, store.roads[starterID])
    ) {
      store.deleteRoad(starterID);
    }
  };
  let starterID = auth.deleteRoad(roadID);
  history.record(
    `Deleted road “${name}”`,
    restore,
    () => {
      const previous = starterID;
      starterID = auth.deleteRoad(roadID);
      if (previous !== undefined && starterID !== undefined) {
        // Later redo entries still name the previous one.
        store.aliasRoadKey(previous, starterID);
      }
    },
    roadID,
  );
  // Captured by identity: matching on the label can hit a different road
  // with the same name and leave the real entry armed for a later redo.
  const stack = history.state.undoStack;
  const deletionEntry = stack.at(-1);
  toast.undoable(`Deleted “${name}”`, () => {
    if (stack.at(-1) === deletionEntry) {
      history.undo();
    } else {
      history.silence(restore);
      if (deletionEntry !== undefined) {
        history.drop(deletionEntry);
      }
    }
  });
}

export async function exportActiveRoad(): Promise<void> {
  const store = useCourseDataStore();
  const road = store.roads[store.activeRoad];
  if (road === undefined) {
    return;
  }
  try {
    const outcome = await downloadRoadFile(road.name, road.contents);
    if (outcome !== "cancelled") {
      toast.ok(
        outcome === "shared"
          ? "Road file ready to share"
          : `Exported “${road.name}.road”`,
      );
    }
  } catch (e) {
    console.warn("Failed to export road:", e);
    toast.danger("Couldn't export your road.");
  }
}
