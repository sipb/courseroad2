<template>
  <div
    class="road-canvas"
    data-ui-scale
    :class="{ 'is-classic': store.roadLayout === 'classic' }"
    :data-cy="'road_' + roadID"
  >
    <!-- Zero-height and sticky: the banner floats over the toolbar instead
         of pushing the terms down when a move starts. -->
    <div class="banner-slot">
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
            Cancel<BaseKbd
              v-if="!isTouch"
              class="placement-keys"
              :keys="['Esc']"
            />
          </BaseButton>
        </div>
      </Transition>

      <Transition name="banner">
        <div v-if="moveSource !== null" class="placement-banner">
          <span class="placement-text">
            Moving
            <strong class="placement-id">{{ moveSourceSubjectId }}</strong>.
            Choose a term below<template v-if="!isTouch"
              >, or use the arrow keys and
              <BaseKbd class="placement-keys" :keys="['Enter']"
            /></template>
          </span>
          <BaseButton
            size="sm"
            variant="ghost"
            data-cy="cancelMove"
            @click="cancelMove"
          >
            Cancel<BaseKbd
              v-if="!isTouch"
              class="placement-keys"
              :keys="['Esc']"
            />
          </BaseButton>
        </div>
      </Transition>
    </div>

    <!-- First run: the road asks for the visitor's own year row in place
         of the toolbar, whose year control would ask the same thing. -->
    <div v-if="choosingYear" class="year-prompt" data-cy="yearPrompt">
      <h2 class="year-prompt-title">Which year are you?</h2>
      <p class="year-prompt-text">
        Pick your row below to put dates on every term. You can change it later.
        <BaseButton variant="link" size="sm" @click="skipChoosingYear">
          Not now
        </BaseButton>
      </p>
      <p class="year-prompt-text">
        In an MEng? Pick Fifth Year. Other grad students can choose Not now.
      </p>
    </div>
    <div v-else class="canvas-toolbar">
      <BasePopover v-model="settingsOpen" align="start" label="Class year">
        <template #anchor="{ triggerProps }">
          <button
            class="year-pill"
            data-cy="semester_title"
            v-bind="triggerProps"
            title="Change class year"
            @click="settingsOpen = !settingsOpen"
          >
            <BaseIcon name="calendar" :size="14" class="year-pill-icon" />
            <span class="year-pill-text meta-list">
              <span>{{ YEAR_NAMES[store.userYear] }}</span>
              <span class="year-pill-term">{{ termLabelNow }}</span>
            </span>
            <span class="sr-only">. Change class year</span>
            <BaseIcon name="chevronDown" :size="12" class="year-pill-icon" />
          </button>
        </template>
        <div class="settings-pop" @click.stop>
          <BaseSelect
            label="Class year"
            data-cy="selectClassYear"
            :model-value="store.userYear"
            :options="YEAR_OPTIONS"
            @update:model-value="changeYear"
          />
          <BaseCheckbox
            class="settings-check"
            :model-value="showFifthYear"
            :disabled="needsFifthYear"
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
      :move-target="!isTouch && moveTarget === 0"
      :move-eligible="eligibleMoveTargets.includes(0)"
      class="prior-credit-row"
      @place-here="placeHere"
      @move-here="moveHere"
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
        <button
          class="year-toggle"
          :aria-expanded="!yearFolded(year)"
          :title="
            yearFolded(year)
              ? 'Expand every term this year'
              : 'Collapse every term this year'
          "
          data-cy="yearCollapseToggle"
          @click="toggleYear(year)"
        >
          <span class="year-name">{{ YEAR_NAMES[year] }}</span>
          <BaseIcon name="chevronDown" :size="14" class="year-toggle-icon" />
        </button>
        <BaseButton
          v-if="choosingYear"
          size="sm"
          class="year-pick"
          :data-cy="`pickYear${year}`"
          :aria-label="yearPickLabel(year)"
          :loading="year === 0 && !store.subjectsLoaded && !catalogFailed"
          :disabled="year === 0 && !store.subjectsLoaded"
          @click="chooseYear(year)"
        >
          That's me
        </BaseButton>
        <!-- Until a row is picked, the span would date the wrong row. -->
        <span v-else class="year-span">’{{ yearSpan(year) }}</span>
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
        :move-target="!isTouch && moveTarget === termIndex"
        :move-eligible="eligibleMoveTargets.includes(termIndex)"
        :class="{
          'col-fall': termIndex % 3 === 1,
          'col-iap': termIndex % 3 === 2,
          'col-spring': termIndex % 3 === 0,
        }"
        @place-here="placeHere"
        @move-here="moveHere"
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
import { toast } from "../../design/toast";
import { useTouchDevice } from "../../composables/useIsMobile";
import {
  NUM_SEMESTERS,
  YEAR_NAMES,
  YEAR_OPTIONS,
  baseYear,
  bucketName,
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
import { configureDrag, type DragSource } from "../../stores/dragdrop";
import { clearHighlight, highlightSubject } from "../../stores/highlight";
import {
  expandTerm,
  isTermCollapsed,
  setTermsCollapsed,
} from "../../stores/collapsedTerms";
import { useCourseDataStore } from "../../stores/courseData";
import { useCatalogState } from "../../queries/catalog";
import {
  chooseYear,
  choosingYear,
  skipChoosingYear,
} from "../../stores/onboarding";

const props = defineProps<{
  selectedSubjects: SelectedSubject[][];
  roadID: string;
}>();

const emit = defineEmits<{
  (e: "change-year", year: number): void;
}>();

const store = useCourseDataStore();
// A failed catalog load has its own retry above the canvas; the pick waits.
const { failed: catalogFailed } = useCatalogState();
const isTouch = useTouchDevice();

const settingsOpen = ref(false);

const baseYearValue = computed(() => baseYear(store.userYear));

const termLabelNow = computed(() =>
  termYearLabel(store.currentSemester, baseYearValue.value),
);

const showFifthYearPref = ref(readRawFlag(STORAGE_KEYS.showFifthYear));
/** Hiding the row would hide classes or the student's own year. */
const needsFifthYear = computed(
  () =>
    store.userYear === 4 ||
    props.selectedSubjects
      .slice(13, NUM_SEMESTERS)
      .some((bucket) => bucket.length > 0),
);
const showFifthYear = computed(
  () => showFifthYearPref.value || needsFifthYear.value,
);
function setShowFifthYear(value: boolean) {
  showFifthYearPref.value = value;
  writeRawFlag(STORAGE_KEYS.showFifthYear, value);
}

const visibleYears = computed(() =>
  showFifthYear.value || choosingYear.value ? [0, 1, 2, 3, 4] : [0, 1, 2, 3],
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

/** A year reads as folded once every term it shows is folded. */
function yearFolded(year: number): boolean {
  return yearBuckets(year).every(isTermCollapsed);
}
function toggleYear(year: number) {
  const fold = !yearFolded(year);
  setTermsCollapsed(yearBuckets(year), fold);
  const name = YEAR_NAMES[year];
  const label = name.endsWith("Year") ? name : `${name} year`;
  announce(`${label} ${fold ? "collapsed" : "expanded"}`);
}

/** Starts with the visible words, so voice control can find the button. */
function yearPickLabel(year: number): string {
  return `That's me, ${YEAR_OPTIONS[year].label.toLowerCase()}`;
}

function changeYear(year: number) {
  emit("change-year", year);
  settingsOpen.value = false;
}

/* Click-to-place mode */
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

function placeHere(index: number) {
  const subjectId = itemAdding.value?.subject_id;
  expandTerm(index);
  store.addAtPlaceholder(index);
  if (subjectId !== undefined) {
    announce(`Added ${subjectId} to ${bucketName(index)}`);
  }
}

/* Keyboard move mode */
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
  for (let i = 0; i < NUM_SEMESTERS; i++) {
    if (i === moveSource.value.semester) {
      continue;
    }
    if (store.hideIAP && semesterType(i) === "IAP") {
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
  if (first === null) {
    const message = `${moveSourceSubjectId.value ?? "This subject"} has no other term it can go in.`;
    endKeyboardMove();
    announce(message);
    toast.warn(message);
    return;
  }
  moveTarget.value = first;
  // The banner is visual; this is the same instruction, spoken.
  announce(
    `Moving ${moveSourceSubjectId.value}. ${bucketName(first)}. Arrow keys choose a term, Enter places it, Escape cancels.`,
  );
}

function cancelMove() {
  announce(`Move cancelled. ${moveSourceSubjectId.value} stays put.`);
  endKeyboardMove();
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
      cancelMove();
      return;
    }
  }
  if (moveSource.value === null) {
    focusNeighborCard(event);
    return;
  }
  // A focused "Move here" button places in its own term, not the arrow target.
  if (
    (event.key === "Enter" || event.key === " ") &&
    event.target instanceof HTMLElement &&
    event.target.closest(".move-slot") !== null
  ) {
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
    announce(bucketName(moveTarget.value));
  } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
    event.preventDefault();
    moveTarget.value =
      targets[(position - 1 + targets.length) % targets.length];
    announce(bucketName(moveTarget.value));
  } else if (event.key === " ") {
    // Focus is still on the card being moved; Space would open it.
    event.preventDefault();
  } else if (event.key === "Enter") {
    event.preventDefault();
    commitMove();
  }
}

/** Arrows move focus between cards: up/down in a term, left/right to the
 *  nearest card in the next term. Tab order is unchanged. */
function focusNeighborCard(event: KeyboardEvent) {
  const card = event.target;
  if (
    !(card instanceof HTMLElement) ||
    !card.classList.contains("card-body") ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return;
  }
  const term = card.closest(".term-cell");
  const root = card.closest(".road-canvas");
  if (term === null || root === null) {
    return;
  }
  const inTerm = [...term.querySelectorAll<HTMLElement>(".card-body")];
  const here = inTerm.indexOf(card);
  let next: HTMLElement | undefined;
  if (event.key === "ArrowDown") {
    next = inTerm[here + 1];
  } else if (event.key === "ArrowUp") {
    next = inTerm[here - 1];
  } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
    const terms = [...root.querySelectorAll<HTMLElement>(".term-cell")].filter(
      (t) => t.querySelector(".card-body") !== null,
    );
    const step = event.key === "ArrowRight" ? 1 : -1;
    const neighbor = terms[terms.indexOf(term as HTMLElement) + step];
    if (neighbor !== undefined) {
      const top = card.getBoundingClientRect().top;
      next = [...neighbor.querySelectorAll<HTMLElement>(".card-body")].reduce(
        (best, c) =>
          Math.abs(c.getBoundingClientRect().top - top) <
          Math.abs(best.getBoundingClientRect().top - top)
            ? c
            : best,
      );
    }
  } else {
    return;
  }
  event.preventDefault();
  next?.focus();
}

function moveHere(termIndex: number) {
  if (
    moveSource.value === null ||
    !eligibleMoveTargets.value.includes(termIndex)
  ) {
    return;
  }
  moveTarget.value = termIndex;
  commitMove();
}

function commitMove() {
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
    expandTerm(target);
    store.moveClass({
      currentClass,
      classIndex: source.index,
      semester: target,
    });
    announce(`Moved ${currentClass.subject_id} to ${bucketName(target)}`);
    focusMovedCard(currentClass.subject_id, target);
  }
  endKeyboardMove();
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

/* Pointer drag wiring */
function handleDrop(termIndex: number, source: DragSource) {
  clearHighlight();
  expandTerm(termIndex);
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
    announce(`Added ${subject.subject_id} to ${bucketName(termIndex)}`);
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
    announce(`Moved ${currentClass.subject_id} to ${bucketName(termIndex)}`);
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
  --year-col: 92px;
}

.canvas-toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
/* The first-run question, left-aligned over the year column it points
   at. It stands in for the page's empty state until it is answered. */
.year-prompt {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-4) 0 var(--space-2);
}
.year-prompt-title {
  font: var(--text-title);
  letter-spacing: var(--tracking-tight);
  margin: 0;
}
.year-prompt-text {
  margin: 0;
  font: var(--text-body);
  color: var(--base-ink-2);
}
.year-pick {
  align-self: flex-start;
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
@media (pointer: coarse) {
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
.year-pill-term {
  color: var(--base-ink-3);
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

.banner-slot {
  position: sticky;
  top: 0;
  z-index: 30;
  height: 0;
  /* cancels the column gap, so the slot adds no space at rest */
  margin-bottom: calc(-1 * var(--space-3));
}
.placement-banner {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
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
  margin-inline-start: var(--space-2);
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
  grid-template-columns:
    var(--year-col) minmax(0, 1.2fr) minmax(0, 0.55fr)
    minmax(0, 1.2fr);
  gap: var(--space-3);
  align-items: stretch;
}
.year-row.no-iap {
  grid-template-columns: var(--year-col) minmax(0, 1fr) minmax(0, 1fr);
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
.year-toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  align-self: flex-start;
  background: transparent;
  border: none;
  border-radius: var(--radius-xs);
  padding: 0;
  cursor: pointer;
  text-align: left;
}
.year-toggle:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
}
.year-toggle-icon {
  flex-shrink: 0;
  color: var(--base-ink-3);
  transition:
    opacity var(--motion-quick) var(--ease-out),
    transform var(--motion-standard) var(--ease-out);
}
.year-toggle[aria-expanded="false"] .year-toggle-icon {
  transform: rotate(-90deg);
}
.year-toggle:hover .year-toggle-icon {
  color: var(--base-ink);
}
/* Shown while the year is hovered or focused, and always once folded. */
@media (hover: hover) {
  .year-row:not(:hover)
    .year-toggle[aria-expanded="true"]:not(:focus-visible)
    .year-toggle-icon {
    opacity: 0;
  }
}
/* Touch: a 44px target without growing the heading. */
@media (pointer: coarse) {
  .year-toggle {
    position: relative;
  }
  .year-toggle::before {
    content: "";
    position: absolute;
    inset: -12px -8px;
  }
}
.year-span {
  font: var(--text-small);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--base-ink-3);
}

/* Beside the panel (860 to ~1180px windows) the year column starves IAP
   until its ids clip, so the year moves above its terms. Measured: ids
   with a warning mark clip below ~730px of canvas. */
@media (min-width: 860px) {
  @container road (max-width: 760px) {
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
/* Tablets: from 720px a year's terms sit side by side again, the year
   above them. Below that, the 44px card end zones starve the IAP ids. */
@media (min-width: 720px) and (max-width: 859px) {
  .year-row {
    grid-template-columns: minmax(0, 1fr) minmax(0, 0.7fr) minmax(0, 1fr);
  }
  .year-row.no-iap {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
  .year-label {
    grid-column: 1 / -1;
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
/* Large monitors: a wider canvas alone just spreads small cards out, so
   the canvas scales its own type and spacing (tokens.css re-declares
   them on [data-ui-scale]). On 4K the shell zoom (--app-zoom) multiplies
   on top of this. */
@media (min-width: 2200px) {
  .road-canvas {
    --ui-scale: 1.15;
    max-width: calc(1500px * var(--ui-scale));
    --year-col: calc(92px * var(--ui-scale));
  }
}
</style>
