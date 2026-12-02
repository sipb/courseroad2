<template>
  <div
    class="road-canvas"
    :class="{ 'is-classic': store.roadLayout === 'classic' }"
    :data-cy="'road_' + roadID"
  >
    <Transition name="banner">
      <div v-if="placing" class="placement-banner">
        <span class="placement-text">
          Placing
          <strong class="placement-id">{{ itemAdding?.subject_id }}</strong>.
          Choose a term below
        </span>
        <BaseButton
          size="sm"
          variant="ghost"
          @click="store.cancelAddFromCard()"
        >
          Cancel<span class="sep spaced">·</span
          ><BaseKbd class="placement-keys" :keys="['Esc']" />
        </BaseButton>
      </div>
    </Transition>

    <Transition name="banner">
      <div v-if="moveSource !== null" class="placement-banner">
        <span class="placement-text">
          Moving
          <strong class="placement-id">{{ moveSourceSubjectId }}</strong>. Arrow
          keys to choose a term,
          <BaseKbd class="placement-keys" :keys="['Enter']" /> to place,
          <BaseKbd class="placement-keys" :keys="['Esc']" /> to cancel
        </span>
      </div>
    </Transition>

    <div class="canvas-toolbar">
      <BasePopover v-model="settingsOpen" align="start" label="Class year">
        <template #anchor="{ triggerProps }">
          <button
            class="year-pill"
            data-cy="semester_title"
            v-bind="triggerProps"
            @click="settingsOpen = !settingsOpen"
          >
            <BaseIcon name="calendar" :size="14" class="year-pill-icon" />
            <span class="year-pill-text">
              {{ termLabelNow }} <span class="sep">·</span>
              {{ yearNames[store.userYear] }}
            </span>
            <span class="sr-only">, current term</span>
            <BaseIcon name="chevronDown" :size="12" class="year-pill-icon" />
          </button>
        </template>
        <div class="settings-pop" @click.stop>
          <BaseSelect
            label="I am a..."
            data-cy="selectClassYear"
            :model-value="store.userYear"
            :options="yearOptions"
            @update:model-value="changeYear"
          />
          <BaseCheckbox
            class="settings-check"
            :model-value="showFifthYear"
            @update:model-value="setShowFifthYear"
          >
            Show a fifth year
          </BaseCheckbox>
        </div>
      </BasePopover>
      <BaseButton
        variant="ghost"
        size="sm"
        data-cy="hideIapToggle"
        :title="
          store.hideIAP
            ? 'Show the IAP (January) term columns'
            : 'Hide the IAP (January) term columns'
        "
        @click="store.setHideIAP(!store.hideIAP)"
      >
        {{ store.hideIAP ? "Show IAP" : "Hide IAP" }}
      </BaseButton>
    </div>

    <TermCell
      :index="0"
      :road-i-d="roadID"
      :subjects="selectedSubjects[0]"
      :all-subjects="selectedSubjects"
      :base-year="baseYearValue"
      :placement-status-kind="placementKind(0)"
      :move-source="moveSource"
      :move-target="moveTarget === 0"
      class="prior-credit-row"
      @place-here="placeHere"
      @begin-keyboard-move="beginKeyboardMove"
    />

    <div
      v-for="year in visibleYears"
      :key="year"
      class="year-row"
      :class="{ 'no-iap': store.hideIAP }"
    >
      <!-- Each year heads its terms (h3) in the outline. -->
      <h2 class="year-label">
        <span class="year-name">{{ yearNames[year] }}</span>
        <span class="year-span">’{{ yearSpan(year) }}</span>
      </h2>
      <TermCell
        v-for="termIndex in yearBuckets(year)"
        :key="termIndex"
        :index="termIndex"
        :road-i-d="roadID"
        :subjects="selectedSubjects[termIndex]"
        :all-subjects="selectedSubjects"
        :base-year="baseYearValue"
        :placement-status-kind="placementKind(termIndex)"
        :move-source="moveSource"
        :move-target="moveTarget === termIndex"
        :class="{
          'col-fall': termIndex % 3 === 1,
          'col-iap': termIndex % 3 === 2,
          'col-spring': termIndex % 3 === 0,
        }"
        @place-here="placeHere"
        @begin-keyboard-move="beginKeyboardMove"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import TermCell from "./TermCell.vue";
import BaseButton from "../../design/components/BaseButton.vue";
import BaseCheckbox from "../../design/components/BaseCheckbox.vue";
import BaseIcon from "../../design/components/BaseIcon.vue";
import BasePopover from "../../design/components/BasePopover.vue";
import BaseSelect from "../../design/components/BaseSelect.vue";
import BaseKbd from "../../design/components/BaseKbd.vue";
import { announce } from "../../design/announce";
import {
  NUM_SEMESTERS,
  baseYear,
  placementEligibility,
  placementStatus,
  semesterCalendarYearShort,
  semesterType,
  termYearLabel,
  type PlacementStatus,
} from "../../lib/offering";
import { STORAGE_KEYS, readRawFlag, writeRawFlag } from "../../lib/appStorage";
import {
  getSubject,
  type SelectedSubject,
  type Subject,
} from "../../lib/types";
import {
  configureDrag,
  dragState,
  type DragSource,
} from "../../stores/dragdrop";
import { clearHighlight, highlightSubject } from "../../stores/highlight";
import { useCourseDataStore } from "../../stores/courseData";

const props = defineProps<{
  selectedSubjects: SelectedSubject[][];
  roadID: string;
}>();

const emit = defineEmits<{
  (e: "change-year", year: number): void;
}>();

const store = useCourseDataStore();

const yearNames = ["Freshman", "Sophomore", "Junior", "Senior", "Fifth year"];
const yearOptions = [
  { value: 0, label: "First year / Freshman" },
  { value: 1, label: "Sophomore" },
  { value: 2, label: "Junior" },
  { value: 3, label: "Senior" },
  { value: 4, label: "Super senior" },
];
const settingsOpen = ref(false);

const baseYearValue = computed(() => baseYear(store.userYear));

const termLabelNow = computed(() =>
  termYearLabel(store.currentSemester, baseYearValue.value),
);

const showFifthYearPref = ref(readRawFlag(STORAGE_KEYS.showFifthYear));
const showFifthYear = computed(
  () =>
    showFifthYearPref.value ||
    props.selectedSubjects
      .slice(13, NUM_SEMESTERS)
      .some((bucket) => bucket.length > 0),
);
function setShowFifthYear(value: boolean) {
  showFifthYearPref.value = value;
  writeRawFlag(STORAGE_KEYS.showFifthYear, value);
}

const visibleYears = computed(() =>
  showFifthYear.value ? [0, 1, 2, 3, 4] : [0, 1, 2, 3],
);

function yearBuckets(year: number): number[] {
  const start = 1 + year * 3;
  return store.hideIAP ? [start, start + 2] : [start, start + 1, start + 2];
}

function yearSpan(year: number): string {
  const fallYear = semesterCalendarYearShort(1 + year * 3, baseYearValue.value);
  const springYear = semesterCalendarYearShort(
    3 + year * 3,
    baseYearValue.value,
  );
  return `${fallYear}–’${springYear}`;
}

function changeYear(year: number) {
  emit("change-year", year);
  settingsOpen.value = false;
}

/* ---- click-to-place mode ---- */
const placing = computed(() => store.addingFromCard);
const itemAdding = computed(() => store.itemAdding);

function statusFor(subject: Subject, index: number): PlacementStatus["kind"] {
  return placementStatus(
    subject,
    index,
    store.currentSemester,
    baseYearValue.value,
  ).kind;
}

function placementKind(index: number): PlacementStatus["kind"] | null {
  if (!placing.value || itemAdding.value === undefined) {
    return null;
  }
  return statusFor(itemAdding.value, index);
}

function bucketLabel(index: number): string {
  return index === 0
    ? "Prior credit"
    : `${yearNames[Math.floor((index - 1) / 3)]} ${semesterType(index)}`;
}

function placeHere(index: number) {
  const subjectId = itemAdding.value?.subject_id;
  store.addAtPlaceholder(index);
  if (subjectId !== undefined) {
    announce(`Added ${subjectId} to ${bucketLabel(index)}`);
  }
}

/* ---- keyboard move mode ---- */
const moveSource = ref<{ semester: number; index: number } | null>(null);
const moveTarget = ref<number | null>(null);
// Captured at move start, so a later index shift cannot swap in a
// different subject.
const moveSourceSubjectId = ref<string | undefined>(undefined);

const eligibleMoveTargets = computed<number[]>(() => {
  if (moveSource.value === null) {
    return [];
  }
  // The source card can vanish or change identity mid-move (deleting an
  // earlier card in the same term): bail.
  const placedSubject =
    props.selectedSubjects[moveSource.value.semester][moveSource.value.index];
  if (
    placedSubject === undefined ||
    placedSubject.subject_id !== moveSourceSubjectId.value
  ) {
    return [];
  }
  const buckets: number[] = [];
  for (let i = 0; i < 16; i++) {
    if (i === moveSource.value.semester) {
      continue;
    }
    if (store.hideIAP && i !== 0 && (i - 1) % 3 === 1) {
      continue;
    }
    buckets.push(i);
  }
  return buckets;
});

function beginKeyboardMove(semester: number, index: number) {
  moveSource.value = { semester, index };
  moveSourceSubjectId.value =
    props.selectedSubjects[semester][index]?.subject_id;
  const targets = eligibleMoveTargets.value;
  const first = targets.find((t) => t > semester) ?? targets[0] ?? null;
  moveTarget.value = first;
  // The banner is visual; this is the same instruction, spoken.
  announce(
    first === null
      ? `${moveSourceSubjectId.value} has no other term it can go in.`
      : `Moving ${moveSourceSubjectId.value}. ${bucketLabel(first)}. Arrow keys choose a term, Enter places it, Escape cancels.`,
  );
}

function endKeyboardMove() {
  moveSource.value = null;
  moveTarget.value = null;
  moveSourceSubjectId.value = undefined;
}

/** A moved card remounts in its new term; focus follows it there. */
function focusMovedCard(subjectId: string, term: number) {
  void nextTick(() => {
    const cards = document.querySelectorAll<HTMLElement>(
      `[data-cy="classInSemester${term}_${subjectId.replace(".", "_")}"] .card-body`,
    );
    cards[cards.length - 1]?.focus();
  });
}

function onCanvasKeydown(event: KeyboardEvent) {
  // A layer above this one (palette, popover) that consumed the Escape
  // marks it defaultPrevented; one keypress closes one layer.
  if (event.defaultPrevented) {
    return;
  }
  if (event.key === "Escape") {
    if (store.addingFromCard) {
      store.cancelAddFromCard();
      return;
    }
    if (moveSource.value !== null) {
      announce(`Move cancelled. ${moveSourceSubjectId.value} stays put.`);
      endKeyboardMove();
      return;
    }
  }
  if (moveSource.value === null) {
    return;
  }
  const targets = eligibleMoveTargets.value;
  if (targets.length === 0) {
    return;
  }
  const current = moveTarget.value ?? targets[0];
  const position = targets.indexOf(current);
  if (event.key === "ArrowRight" || event.key === "ArrowDown") {
    event.preventDefault();
    moveTarget.value = targets[(position + 1) % targets.length];
    announce(bucketLabel(moveTarget.value));
  } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
    event.preventDefault();
    moveTarget.value =
      targets[(position - 1 + targets.length) % targets.length];
    announce(bucketLabel(moveTarget.value));
  } else if (event.key === " ") {
    // Focus is still on the card being moved; Space would open it.
    event.preventDefault();
  } else if (event.key === "Enter") {
    event.preventDefault();
    const source = moveSource.value;
    const target = moveTarget.value;
    const currentClass =
      source !== null
        ? props.selectedSubjects[source.semester][source.index]
        : undefined;
    // Re-verify identity, not just presence: a card removed earlier in
    // the same term shifts a different subject into this index.
    if (
      source !== null &&
      target !== null &&
      currentClass !== undefined &&
      currentClass.subject_id === moveSourceSubjectId.value
    ) {
      store.moveClass({
        currentClass,
        classIndex: source.index,
        semester: target,
      });
      announce(`Moved ${currentClass.subject_id} to ${bucketLabel(target)}`);
      focusMovedCard(currentClass.subject_id, target);
    }
    endKeyboardMove();
  }
}

/* "open" mode: the detail panel's class drives the highlight, only while
   it is on the road (an unplaced class would dim every card). */
watch(
  () =>
    [
      store.prereqHighlight,
      store.classInfoStack[store.activeClassIndex],
      props.selectedSubjects,
    ] as const,
  ([mode, openId, selected], previous) => {
    if (mode !== "open") {
      if (previous?.[0] === "open") {
        clearHighlight();
      }
      return;
    }
    const onRoad =
      openId !== undefined &&
      selected.some((bucket) => bucket.some((s) => s.subject_id === openId));
    const subject = onRoad ? getSubject(store.catalog, openId) : undefined;
    if (subject === undefined) {
      clearHighlight();
    } else {
      highlightSubject(subject, selected, store.catalog, 0);
    }
  },
  { immediate: true, deep: true },
);

/* ---- pointer drag wiring ---- */
function handleDrop(termIndex: number, source: DragSource) {
  clearHighlight();
  if (source.isNew) {
    const subject = source.subject;
    store.addClass({
      overrideWarnings: false,
      semester: termIndex,
      title: subject.title,
      subject_id: subject.subject_id,
      units: subject.total_units,
      ...(subject.public === false
        ? {
            in_class_hours: subject.in_class_hours,
            out_of_class_hours: subject.out_of_class_hours,
            custom_color: subject.custom_color,
            public: false as const,
          }
        : {}),
    });
    announce(`Added ${subject.subject_id} to ${bucketLabel(termIndex)}`);
  } else if (
    source.fromSemester !== undefined &&
    source.fromIndex !== undefined &&
    source.fromSemester !== termIndex
  ) {
    const currentClass =
      props.selectedSubjects[source.fromSemester][source.fromIndex];
    store.moveClass({
      currentClass,
      classIndex: source.fromIndex,
      semester: termIndex,
    });
    announce(`Moved ${currentClass.subject_id} to ${bucketLabel(termIndex)}`);
  }
}

function eligibilityFor(subject: Subject): PlacementStatus["kind"][] {
  return placementEligibility(
    subject,
    store.currentSemester,
    baseYearValue.value,
  );
}

onMounted(() => {
  configureDrag({
    onDrop: handleDrop,
    eligibility: eligibilityFor,
    scrollEl: document.getElementById("canvasScroll"),
  });
  window.addEventListener("keydown", onCanvasKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onCanvasKeydown);
  if (store.prereqHighlight === "open") {
    clearHighlight();
  }
});

void dragState;
</script>

<style scoped>
.road-canvas {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  max-width: 1140px;
  margin: 0 auto;
  /* queried by the year rows and term cells: beside the panel on a small
     laptop, the canvas width (not the window) is what runs out */
  container: road / inline-size;
}

.canvas-toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
/* A disclosure control: ringed, no shadow. */
.year-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  font: var(--text-small);
  font-weight: 500;
  color: var(--base-ink-2);
  background: var(--base-surface);
  border: none;
  border-radius: var(--radius-full);
  box-shadow: inset 0 0 0 1px var(--base-line-strong);
  height: 28px;
  padding: 0 var(--space-3);
  cursor: pointer;
  transition:
    box-shadow var(--motion-quick) var(--ease-out),
    color var(--motion-quick) var(--ease-out);
}
/* Touch tier (tokens.css). Hide IAP beside it is a BaseButton and grows
   on its own. */
@media (max-width: 859px) and (pointer: coarse) {
  .year-pill {
    height: 44px;
  }
}
.year-pill:hover {
  box-shadow: inset 0 0 0 1px var(--base-ink-3);
  color: var(--base-ink);
}
.year-pill:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
}
.year-pill-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.year-pill-icon {
  flex-shrink: 0;
}

.settings-pop {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 220px;
}
.settings-check {
  font: var(--text-body);
  color: var(--base-ink-2);
}

.placement-banner {
  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  background: var(--base-ink);
  color: var(--base-bg);
  border-radius: var(--radius-md);
  padding: var(--space-2) var(--space-4);
  box-shadow: var(--shadow-2);
}
.placement-text {
  font: var(--text-body);
}
.placement-keys {
  color: var(--text-body);
}
.placement-id {
  /* inherits the banner's inverted ink; the accent on this near-black bar
     measured ~1.6:1 */
  font: var(--text-id);
  font-weight: 550;
  color: inherit;
}
.placement-banner :deep(.base-button) {
  color: var(--base-bg) !important;
}

.banner-enter-active {
  transition:
    opacity var(--motion-standard) var(--ease-out),
    transform var(--motion-standard) var(--ease-out);
}
.banner-leave-active {
  transition: opacity var(--motion-quick) var(--ease-in);
}
.banner-enter-from {
  opacity: 0;
  transform: translateY(-6px);
}
.banner-leave-to {
  opacity: 0;
}

.year-row {
  display: grid;
  grid-template-columns: 92px minmax(0, 1.2fr) minmax(0, 0.55fr) minmax(
      0,
      1.2fr
    );
  gap: var(--space-3);
  align-items: stretch;
}
.year-row.no-iap {
  grid-template-columns: 92px minmax(0, 1fr) minmax(0, 1fr);
}

.year-label {
  display: flex;
  flex-direction: column;
  gap: var(--space-05);
  padding-top: var(--space-2);
  margin: 0;
  font: inherit;
}
.year-name {
  font: var(--text-heading);
  color: var(--base-ink);
}
.year-span {
  font: var(--text-small);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--base-ink-3);
}

/* Beside the panel (860 to ~1080px windows) the year column starves IAP
   until its ids clip, so the year moves above its terms. */
@media (min-width: 860px) {
  @container road (max-width: 660px) {
    .year-row {
      grid-template-columns: minmax(0, 1fr) minmax(0, 0.7fr) minmax(0, 1fr);
      row-gap: var(--space-2);
    }
    .year-row.no-iap {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    }
    .year-label {
      grid-column: 1 / -1;
      flex-direction: row;
      align-items: baseline;
      gap: var(--space-2);
      padding-top: var(--space-2);
    }
  }
}

/* On a phone, the year grid stacks into a single column. minmax(0, 1fr),
   not bare 1fr: a bare track's minimum comes from its content and can
   force the column wider than the viewport. */
@media (max-width: 859px) {
  .year-row,
  .year-row.no-iap {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
  }
  .year-label {
    flex-direction: row;
    align-items: baseline;
    gap: var(--space-2);
    padding-top: var(--space-3);
  }
  .road-canvas {
    gap: var(--space-2);
  }
}

/* Classic: every term a full-width row under its year, like the old
   CourseRoad. Outranks the grid, container and phone rules above. */
.road-canvas.is-classic .year-row,
.road-canvas.is-classic .year-row.no-iap {
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2);
}
.road-canvas.is-classic .year-label {
  flex-direction: row;
  align-items: baseline;
  gap: var(--space-2);
  padding-top: var(--space-3);
}

@media (min-width: 1600px) {
  .road-canvas {
    max-width: 1320px;
  }
}
@media (min-width: 2200px) {
  .road-canvas {
    max-width: 1500px;
  }
}
</style>
