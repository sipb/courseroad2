<template>
  <section
    :ref="setTermRef"
    class="term-cell"
    :class="[
      dragClass,
      {
        'is-prior-credit': index === 0,
        'is-collapsed-prior': collapsedPrior,
        'is-folded': folded,
        'is-empty': subjects.length === 0,
        'is-iap': isIAP,
        'is-current': isCurrentTerm,
        'is-move-target': moveTarget,
        'six-seven': info.totalUnits === 67,
        // Units and hours need the catalog; without it they read as zero.
        'load-unknown': !store.subjectsLoaded,
      },
    ]"
    :data-cy="'road_' + roadID + '__semester_' + index"
    :aria-label="isCurrentTerm ? `${termLabel}, current term` : termLabel"
  >
    <!-- Empty prior credit stays out of the way: one slim line that opens
         search, and grows back into a real cell whenever it can receive. -->
    <button
      v-if="collapsedPrior"
      class="prior-collapsed"
      @click.stop="openPaletteForTerm"
    >
      <span class="term-name is-prior">Prior credit</span>
      <span class="prior-hint">Add AP, transfer, or ASE from search</span>
      <BaseIcon name="plus" :size="13" class="prior-plus" />
    </button>

    <!-- Folded to one line; the label's hit area (::after) is the whole cell. -->
    <header v-if="folded" class="term-fold">
      <component
        :is="index === 0 ? 'h2' : 'h3'"
        class="term-name"
        :class="{ 'is-prior': index === 0 }"
      >
        <button
          class="term-fold-open"
          aria-expanded="false"
          title="Expand this term"
          data-cy="termCollapseToggle"
          @pointerdown.stop
          @click.stop="toggleFold"
        >
          <template v-if="index === 0">Prior credit</template>
          <template v-else>
            {{ termSeason }}<span class="term-year">’{{ termYearShort }}</span>
            <span v-if="isCurrentTerm" class="now-flag" aria-hidden="true"
              >Now</span
            >
          </template>
          <BaseIcon name="chevronDown" :size="12" class="term-toggle-icon" />
        </button>
      </component>
      <span v-if="subjects.length" class="fold-stats" data-cy="semesterUnits"
        ><span aria-hidden="true">{{ info.totalUnits }}u</span
        ><span class="sr-only">{{ info.totalUnits }} units, </span
        ><span class="term-hours" :class="loadTone"
          ><span aria-hidden="true"
            >{{ info.totalExpectedHours.toFixed(0) }}h</span
          ><span class="sr-only"
            >{{ info.totalExpectedHours.toFixed(0) }} expected hours per week{{
              loadToneLabel
            }}</span
          ></span
        ></span
      >
      <ul v-if="subjects.length" class="fold-chips">
        <li
          v-for="(subject, subjIndex) in subjects"
          :key="subjectKeys[subjIndex]"
          class="fold-chip"
          :style="courseColorStyle(subject)"
        >
          {{ subject.subject_id }}
        </li>
      </ul>
      <span
        v-if="subjects.length && index !== 0"
        class="fold-load"
        :class="loadTone"
        :style="{ width: `${loadPercent}%` }"
        aria-hidden="true"
      />
    </header>

    <header v-if="!collapsedPrior && !folded" class="term-head">
      <div class="term-title-row">
        <!-- Prior credit sits above every year, so it is a year-level
             heading itself; the terms are h3 under their year's h2. -->
        <component
          :is="index === 0 ? 'h2' : 'h3'"
          class="term-name"
          :class="{ 'is-prior': index === 0 }"
        >
          <template v-if="index === 0 && !subjects.length"
            >Prior credit</template
          >
          <button
            v-else
            class="term-toggle"
            aria-expanded="true"
            :aria-controls="classesId"
            title="Collapse this term"
            data-cy="termCollapseToggle"
            @pointerdown.stop
            @click.stop="toggleFold"
          >
            <template v-if="index === 0">Prior credit</template>
            <template v-else>
              {{ termSeason
              }}<span class="term-year">’{{ termYearShort }}</span>
              <span v-if="isCurrentTerm" class="now-flag" aria-hidden="true"
                >Now</span
              >
            </template>
            <BaseIcon name="chevronDown" :size="12" class="term-toggle-icon" />
          </button>
        </component>
        <BaseTooltip
          v-if="subjects.length && index !== 0"
          text="Build this term's schedule in Hydrant"
        >
          <BaseButton
            variant="ghost"
            size="xs"
            icon-only
            class="term-hydrant"
            :href="hydrantLink"
            external
            :aria-label="`Open ${termLabel} in Hydrant (opens in a new tab)`"
            @pointerdown.stop
            @click.stop
          >
            <span
              class="hydrant-icon"
              :style="{ '--hydrant-mask': `url(${hydrantIcon})` }"
              aria-hidden="true"
            />
          </BaseButton>
        </BaseTooltip>
      </div>
      <div v-if="subjects.length" class="term-stats">
        <span class="term-units" data-cy="semesterUnits"
          ><span aria-hidden="true">{{ info.totalUnits }}u</span
          ><span class="sr-only">{{ info.totalUnits }} units</span></span
        >
        <BaseTooltip placement="bottom" tap>
          <button type="button" class="term-hours" :class="loadTone">
            <span aria-hidden="true"
              >{{ info.totalExpectedHours.toFixed(0) }}h</span
            ><span class="sr-only"
              >{{ info.totalExpectedHours.toFixed(0) }} expected hours per
              week{{ loadToneLabel }}</span
            >
          </button>
          <template #content>
            <div class="hours-detail">
              <template v-if="info.anyClassInSingleQuarter">
                <div class="hours-quarter">
                  <strong>First half</strong>
                  <span
                    v-for="subj in info.expectedHoursQuarter1"
                    :key="subj.subject_id"
                    class="hours-row"
                  >
                    <span>{{ subj.subject_id }}</span>
                    <span>{{ subj.hours.toFixed(1) }}h</span>
                  </span>
                  <em
                    >{{ info.totalExpectedHoursQuarter1.toFixed(1) }}h total</em
                  >
                </div>
                <div class="hours-quarter">
                  <strong>Second half</strong>
                  <span
                    v-for="subj in info.expectedHoursQuarter2"
                    :key="subj.subject_id"
                    class="hours-row"
                  >
                    <span>{{ subj.subject_id }}</span>
                    <span>{{ subj.hours.toFixed(1) }}h</span>
                  </span>
                  <em
                    >{{ info.totalExpectedHoursQuarter2.toFixed(1) }}h total</em
                  >
                </div>
              </template>
              <template v-else>
                <span
                  v-for="subj in info.expectedHoursQuarter1"
                  :key="subj.subject_id"
                  class="hours-row"
                >
                  <span>{{ subj.subject_id }}</span>
                  <span>{{ subj.hours.toFixed(1) }}h</span>
                </span>
                <em>{{ info.totalExpectedHours.toFixed(1) }}h total</em>
              </template>
              <em v-if="index !== 0">{{ gaugeNote }}</em>
            </div>
          </template>
        </BaseTooltip>
      </div>
      <BaseTooltip
        v-if="index !== 0 && subjects.length"
        class="load-gauge-wrap"
        tap
        :text="gaugeNote"
      >
        <BaseProgress
          class="load-gauge"
          :class="loadTone"
          fill-class="load-fill"
          :value="loadPercent"
          :get-value-label="
            () =>
              `${info.totalExpectedHours.toFixed(0)} expected hours per week`
          "
        />
      </BaseTooltip>
    </header>

    <div v-if="!collapsedPrior && !folded" :id="classesId" class="term-classes">
      <ClassCard
        v-for="(subject, subjIndex) in subjects"
        :key="subjectKeys[subjIndex]"
        :subject="subject"
        :semester-index="index"
        :class-index="subjIndex"
        :warnings="warnings[subjIndex] ?? []"
        :move-selected="
          moveSource?.semester === index && moveSource?.index === subjIndex
        "
        @keyboard-move="emit('begin-keyboard-move', index, subjIndex)"
      />

      <button
        v-if="placementStatusKind !== null"
        class="place-slot"
        :class="placementStatusKind"
        :data-cy="'road_' + roadID + '__semester_' + index + '_dropZone'"
        :aria-label="placementAriaLabel"
        @click.stop="emit('place-here', index)"
      >
        <BaseIcon name="plus" :size="13" />
        <span>{{ placementMessage }}</span>
      </button>

      <button
        v-else-if="moveEligible"
        class="place-slot move-slot"
        :data-cy="'road_' + roadID + '__semester_' + index + '_moveHere'"
        :aria-label="`Move here, to ${termLabel}`"
        @click.stop="emit('move-here', index)"
      >
        <BaseIcon name="forward" :size="13" />
        <span>Move here</span>
      </button>

      <button
        v-else-if="!subjects.length && placementStatusKind === null"
        class="term-empty"
        :data-cy="'road_' + roadID + '__semester_' + index + '_emptyAdd'"
        :aria-label="`Add a subject to ${termLabel}`"
        @click.stop="openPaletteForTerm"
      >
        <BaseIcon name="plus" :size="13" class="term-empty-glyph" />
        <span class="term-empty-label">Add</span>
      </button>
    </div>

    <div v-if="dragClass !== ''" class="drop-veil" :class="dragClass">
      <span v-if="dragState.hoverTerm === index" class="drop-hint">
        {{ dropHint }}
      </span>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, watch } from "vue";
import ClassCard from "./ClassCard.vue";
import BaseIcon from "../../design/components/BaseIcon.vue";
import BaseButton from "../../design/components/BaseButton.vue";
import BaseProgress from "../../design/components/BaseProgress.vue";
import BaseTooltip from "../../design/components/BaseTooltip.vue";
import { announce } from "../../design/announce";
import { semesterInformation } from "../../lib/hours";
import { hydrantURL } from "../../lib/hydrant";
import hydrantIcon from "../../assets/hydrant.png?w=48&format=webp&inline";
import {
  isSameYear,
  scheduledSemester,
  semesterCalendarYearShort,
  semesterType,
  termYearLabel,
  type PlacementStatus,
} from "../../lib/offering";
import { semesterWarnings } from "../../lib/warnings";
import { courseColorStyle } from "../../lib/colors";
import type { SelectedSubject } from "../../lib/types";
import { dragState, registerTermElement } from "../../stores/dragdrop";
import { requestPalette } from "../../stores/palette";
import {
  isTermCollapsed,
  toggleTermCollapsed,
} from "../../stores/collapsedTerms";
import { useCourseDataStore } from "../../stores/courseData";

const props = defineProps<{
  index: number;
  roadID: string;
  subjects: SelectedSubject[];
  allSubjects: SelectedSubject[][];
  baseYear: number;
  /** Placement-mode status (null when not placing). */
  placementStatusKind: PlacementStatus["kind"] | null;
  moveSource: { semester: number; index: number } | null;
  moveTarget: boolean;
  /** A keyboard or tap move is under way and can land in this term. */
  moveEligible: boolean;
}>();

const emit = defineEmits<{
  (e: "place-here", index: number): void;
  (e: "move-here", index: number): void;
  (e: "begin-keyboard-move", semester: number, index: number): void;
}>();

const store = useCourseDataStore();

let rootEl: HTMLElement | null = null;
function setTermRef(el: unknown) {
  rootEl = (el as HTMLElement) ?? null;
  registerTermElement(props.index, rootEl);
}

onBeforeUnmount(() => {
  registerTermElement(props.index, null);
});

const isIAP = computed(() => semesterType(props.index) === "IAP");
const termSeason = computed(() => semesterType(props.index));
const termYearShort = computed(() =>
  semesterCalendarYearShort(props.index, props.baseYear),
);
const termLabel = computed(() => termYearLabel(props.index, props.baseYear));

const isCurrentTerm = computed(
  () =>
    props.index === store.currentSemester &&
    isSameYear(props.index, store.currentSemester),
);

/* Empty prior credit collapses to a single line and expands the instant
   it could receive something (drag, placement, keyboard move); rects are
   captured a frame after drag start. */
const collapsedPrior = computed(
  () =>
    props.index === 0 &&
    props.subjects.length === 0 &&
    props.placementStatusKind === null &&
    props.moveSource === null &&
    !dragState.active,
);

/* Opens while a placement or move could land here; a drag keeps it folded
   so the drop targets don't reflow under the pointer. */
const folded = computed(
  () =>
    !collapsedPrior.value &&
    isTermCollapsed(props.index) &&
    props.placementStatusKind === null &&
    !props.moveEligible &&
    props.moveSource?.semester !== props.index,
);
const classesId = computed(
  () => `road-${props.roadID}-term-${props.index}-classes`,
);

/* Animates the height between the two layouts (measure, patch, measure).
   Reduced motion zeroes the tokens, which skips it. */
let foldAnimations: Animation[] = [];
/** A CSS time in ms; the build may minify "220ms" to ".22s". */
function durationMs(value: string): number {
  const trimmed = value.trim();
  const amount = parseFloat(trimmed);
  return trimmed.endsWith("ms") ? amount : amount * 1000;
}
let heightBeforeFold = 0;
watch(
  folded,
  () => {
    if (!rootEl) return;
    heightBeforeFold = rootEl.getBoundingClientRect().height;
    for (const animation of foldAnimations) animation.cancel();
    foldAnimations = [];
  },
  { flush: "pre" },
);
watch(
  folded,
  (isFolded) => {
    if (!rootEl) return;
    const heightAfter = rootEl.getBoundingClientRect().height;
    const tokens = getComputedStyle(rootEl);
    const standard = durationMs(tokens.getPropertyValue("--motion-standard"));
    const quick = durationMs(tokens.getPropertyValue("--motion-quick"));
    if (!(standard > 1)) return;
    const easing = tokens.getPropertyValue("--ease-out").trim() || "ease-out";

    if (Math.abs(heightAfter - heightBeforeFold) >= 1) {
      foldAnimations.push(
        rootEl.animate(
          [
            {
              height: `${heightBeforeFold}px`,
              minHeight: "0px",
              overflow: "hidden",
            },
            {
              height: `${heightAfter}px`,
              minHeight: "0px",
              overflow: "hidden",
            },
          ],
          { duration: standard, easing },
        ),
      );
    }
    for (const el of rootEl.querySelectorAll<HTMLElement>(
      ":scope > .term-fold, :scope > .term-head, :scope > .term-classes",
    )) {
      foldAnimations.push(
        el.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: quick,
          easing,
        }),
      );
    }
    const icon = rootEl.querySelector<HTMLElement>(".term-toggle-icon");
    if (icon) {
      const [from, to] = isFolded ? ["0deg", "-90deg"] : ["-90deg", "0deg"];
      foldAnimations.push(
        icon.animate(
          [{ transform: `rotate(${from})` }, { transform: `rotate(${to})` }],
          { duration: standard, easing },
        ),
      );
    }
  },
  { flush: "post" },
);

/** The folded and open headers are different buttons, so focus follows
 *  the toggle across the swap. */
function toggleFold() {
  const hadFocus = rootEl?.contains(document.activeElement) ?? false;
  toggleTermCollapsed(props.index);
  if (hadFocus) {
    void nextTick(() =>
      rootEl
        ?.querySelector<HTMLElement>('[data-cy="termCollapseToggle"]')
        ?.focus(),
    );
  }
}

/** Open the add palette scoped to this term's season. Prior credit has
 *  no season, so it opens the palette unscoped. */
function openPaletteForTerm() {
  if (props.index === 0) {
    requestPalette({ query: "" });
  } else {
    requestPalette({ tokens: [semesterType(props.index).toLowerCase()] });
  }
}

const info = computed(() => semesterInformation(props.subjects, store.catalog));

/**
 * Stable per-card keys: subject_id alone, so reordering within a term
 * patches the moved card instead of recreating every row. Suffixed only
 * for a genuine duplicate id (two identically-named custom activities).
 */
const subjectKeys = computed<string[]>(() => {
  const seen = new Map<string, number>();
  return props.subjects.map((subject) => {
    const id = subject.subject_id;
    const occurrence = seen.get(id) ?? 0;
    seen.set(id, occurrence + 1);
    return occurrence === 0 ? id : `${id}-${occurrence}`;
  });
});

/** The gauge measures expected hours, not units; its tooltip says so. */
const gaugeNote =
  "Expected hours per week. The notch marks a typical load (48h), while a full bar (60h) is heavy.";

/** 60h/week ≈ a death semester; the gauge tops out there. */
const loadPercent = computed(() =>
  Math.min(100, (info.value.totalExpectedHours / 60) * 100),
);

const loadTone = computed(() => {
  const hours = info.value.totalExpectedHours;
  if (hours >= 60) {
    return "load-danger";
  }
  if (hours >= 48) {
    return "load-warn";
  }
  return "load-ok";
});
/** The load tone in words: the color alone does not say it. */
const loadToneLabel = computed(() =>
  loadTone.value === "load-danger"
    ? ", a heavy load"
    : loadTone.value === "load-warn"
      ? ", above a typical load"
      : "",
);

// Announce a rise in load only once loaded, so the catalog or a road
// arriving doesn't read out every heavy term.
const LOAD_ORDER = ["load-ok", "load-warn", "load-danger"];
const settled = computed(
  () => store.subjectsLoaded && !store.unretrieved.includes(props.roadID),
);
watch([loadTone, settled], ([tone, isSettled], [previous, wasSettled]) => {
  if (
    isSettled &&
    wasSettled &&
    LOAD_ORDER.indexOf(tone) > LOAD_ORDER.indexOf(previous)
  ) {
    announce(`${termLabel.value}${loadToneLabel.value}`);
  }
});

const warnings = computed(() =>
  semesterWarnings({
    catalog: store.catalog,
    selectedSubjects: props.allSubjects,
    index: props.index,
    baseYear: props.baseYear,
    scheduledSemesterIndex: scheduledSemester(store.currentSemester),
  }),
);

const hydrantLink = computed(() =>
  hydrantURL(props.index, props.baseYear, props.subjects),
);

/** During a drag, the cell communicates eligibility. */
const dragClass = computed(() => {
  if (!dragState.active) {
    return "";
  }
  const kind = dragState.eligibility[props.index];
  if (kind === null) {
    return "";
  }
  const hover = dragState.hoverTerm === props.index ? " is-hover" : "";
  if (kind === "ok") {
    return "drag-ok" + hover;
  }
  if (kind === "unavailable") {
    return "drag-unavailable" + hover;
  }
  return "drag-maybe" + hover;
});

const dropHint = computed(() => {
  const kind = dragState.eligibility[props.index];
  if (kind === "ok") {
    return "Drop to place";
  }
  if (kind === "unavailable") {
    return "Not offered this term. Drop anyway";
  }
  if (kind === "no-longer-offered") {
    return "No longer offered";
  }
  if (kind === "not-this-year") {
    return "Not offered this year";
  }
  return "May not be offered";
});

const placementMessage = computed(() => {
  switch (props.placementStatusKind) {
    case "ok":
      return "Add here";
    case "no-longer-offered":
      return "No longer offered. Add anyway";
    case "not-this-year":
      return "Not offered this year. Add anyway";
    case "maybe":
      return "May not be offered. Add anyway";
    case "unavailable":
      return "Not offered this term. Add anyway";
    default:
      return "";
  }
});

/* The visible text stays short; the accessible name carries the term. */
const placementAriaLabel = computed(() => {
  switch (props.placementStatusKind) {
    case "ok":
      return `Add to ${termLabel.value}`;
    case "no-longer-offered":
      return `No longer offered. Add to ${termLabel.value} anyway`;
    case "not-this-year":
      return `Not offered this year. Add to ${termLabel.value} anyway`;
    case "maybe":
      return `May not be offered. Add to ${termLabel.value} anyway`;
    case "unavailable":
      return `Not offered this term. Add to ${termLabel.value} anyway`;
    default:
      return "";
  }
});
</script>

<style scoped>
.term-cell {
  position: relative;
  display: flex;
  flex-direction: column;
  background: var(--base-cell);
  border: 1px solid var(--base-line);
  border-radius: var(--radius-md);
  min-height: 96px;
  transition:
    border-color var(--motion-quick) var(--ease-out),
    box-shadow var(--motion-quick) var(--ease-out);
}
/* The flag alone marks the current term; a cardinal ring as well would
   spend the color twice. */
.term-cell.is-current {
  border-color: var(--base-line-strong);
}
/* The current term's mark: one cardinal word beside the season, the only
   place the brand color appears on the canvas. */
.now-flag {
  margin-left: var(--space-2);
  color: var(--base-brand-ink);
  font: var(--text-micro);
  font-weight: 700;
}
.term-cell.is-empty {
  background: var(--base-bg);
}
.term-cell.is-prior-credit {
  background: var(--base-bg);
  border-style: dashed;
  min-height: 64px;
}
.term-cell.is-collapsed-prior {
  min-height: 0;
}
@media (pointer: coarse) {
  .prior-collapsed {
    min-height: 44px;
  }
}
.prior-collapsed {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  padding: var(--space-2) var(--space-3);
  cursor: pointer;
  text-align: left;
}
.prior-collapsed .term-name {
  flex-shrink: 0;
}
.prior-hint {
  font: var(--text-small);
  color: var(--base-ink-3);
  opacity: 0;
  transition: opacity var(--motion-quick) var(--ease-out);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.prior-plus {
  color: var(--base-ink-3);
  margin-left: auto;
  opacity: 0;
  transition: opacity var(--motion-quick) var(--ease-out);
  flex-shrink: 0;
}
.prior-collapsed:hover .prior-hint,
.prior-collapsed:focus-visible .prior-hint,
.prior-collapsed:hover .prior-plus,
.prior-collapsed:focus-visible .prior-plus {
  opacity: 1;
}
.prior-collapsed:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
}
.term-cell.is-move-target {
  border-color: var(--base-accent);
  box-shadow: 0 0 0 2px var(--base-accent-tint-strong);
}

.term-head {
  padding: var(--space-2) var(--space-3) var(--space-1);
}
.term-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
/* Season labels are labels, not identifiers: body face with tabular figures
   so the year stays aligned down a column of terms. */
.term-name {
  font: var(--text-small);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--base-ink-3);
  margin: 0;
  white-space: nowrap;
}
.term-name.is-prior {
  font-weight: 400;
}
/* The season label is the disclosure control. Its chevron shows on hover
   or focus like the Hydrant link, and always on a folded term. */
.term-toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font: inherit;
  color: inherit;
  background: transparent;
  border: none;
  border-radius: var(--radius-xs);
  padding: 0;
  cursor: pointer;
}
.term-toggle:hover {
  color: var(--base-ink);
}
.term-toggle:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
}
.term-toggle-icon {
  flex-shrink: 0;
  color: var(--base-ink-3);
  transition: opacity var(--motion-quick) var(--ease-out);
}
.term-fold .term-toggle-icon {
  transform: rotate(-90deg);
}
@media (hover: hover) {
  .term-cell:not(.is-folded):not(:hover):not(:focus-within) .term-toggle-icon {
    opacity: 0;
  }
}
/* Touch: a 44px hit area that grows into the cell's top padding, so it
   neither changes the layout nor reaches the hours or Add slot below. */
@media (pointer: coarse) {
  .term-toggle {
    position: relative;
  }
  .term-toggle::before {
    content: "";
    position: absolute;
    top: -14px;
    left: -8px;
    right: -8px;
    height: 44px;
  }
  /* The hours tap area starts below the label's and runs down over the
     gauge, whose note the hours tooltip repeats; the head grows 4px so it
     stops short of the first card. */
  button.term-hours {
    position: relative;
  }
  button.term-hours::before {
    content: "";
    position: absolute;
    top: 1px;
    left: 50%;
    width: 44px;
    height: 44px;
    transform: translateX(-50%);
  }
  .term-head:has(button.term-hours) {
    padding-bottom: calc(var(--space-1) + 4px);
  }
}

/* Label and totals left, chips right, load gauge along the bottom edge.
   In a grid row it keeps its own height rather than stretching. */
.term-cell.is-folded {
  min-height: 0;
  overflow: hidden;
}
.year-row > .term-cell.is-folded {
  align-self: start;
}
.term-cell.is-folded:hover {
  border-color: var(--base-line-strong);
}
.term-fold {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  min-height: 36px;
  padding: var(--space-1) var(--space-3);
}
@media (pointer: coarse) {
  .term-fold {
    min-height: 44px;
  }
}
.term-fold .term-name {
  flex-shrink: 0;
}
.term-fold-open {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font: inherit;
  color: inherit;
  background: transparent;
  border: none;
  padding: 0;
  cursor: pointer;
}
/* The whole cell is the hit area. */
.term-fold-open::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
}
.term-fold-open:focus-visible {
  outline: none;
}
/* Inset: the folded cell clips overflow (for the load gauge's corners), so
   an outer ring would be cut off. */
.term-fold-open:focus-visible::after {
  box-shadow: inset 0 0 0 2px var(--base-focus);
  border-radius: var(--radius-md);
}
.fold-chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-1);
  flex: 1 1 auto;
  min-width: 0;
  margin: 0 0 0 auto;
  padding: 0;
  list-style: none;
}
.fold-chip {
  font: var(--text-id-micro);
  color: var(--dept-on);
  background: var(--dept-color, var(--base-line-strong));
  border-radius: var(--radius-xs);
  padding: 1px var(--space-1);
  white-space: nowrap;
}
.fold-stats {
  display: inline-flex;
  gap: var(--space-2);
  font: var(--text-small);
  font-variant-numeric: tabular-nums;
  color: var(--base-ink-2);
}
.fold-load {
  position: absolute;
  left: 0;
  bottom: 0;
  height: 2px;
  background: var(--base-ink-3);
  transition: width var(--motion-standard) var(--ease-out);
}
/* Hidden, not removed, so the header doesn't jump when they arrive. */
.load-unknown :is(.fold-stats, .fold-load, .term-stats, .load-gauge) {
  visibility: hidden;
}
.fold-load.load-warn {
  background: var(--base-warn);
}
.fold-load.load-danger {
  background: var(--base-danger);
}
/* An empty folded term recedes to its label. */
.term-cell.is-folded.is-empty {
  background: transparent;
  border-color: transparent;
}
.term-cell.is-folded.is-empty:hover {
  border-color: var(--base-line);
}
.is-current .term-name {
  color: var(--base-ink);
}
/* --base-ink-3 at full strength: it is tuned to clear 4.5:1 at this size,
   and any opacity on top takes it under. */
.term-year {
  margin-left: 3px;
  color: var(--base-ink-3);
}
/* Keeps the title row as tall as the text beside it. Parent-prefixed to
   outrank BaseButton's ghost ink. */
.term-head .term-hydrant {
  margin: -4px -4px -4px 0;
  color: var(--base-ink-3);
  transition:
    opacity var(--motion-quick) var(--ease-out),
    color var(--motion-quick) var(--ease-out);
}
.term-head .term-hydrant:hover {
  color: var(--base-ink);
}
/* One ink in both themes: the logo's two colors competed with the flag.
   Shown at rest in the current term only, elsewhere on hover or focus. */
@media (hover: hover) {
  .term-cell:not(.is-current):not(:hover):not(:focus-within) .term-hydrant {
    opacity: 0;
  }
}
.hydrant-icon {
  display: block;
  width: 16px;
  height: 16px;
  background: currentColor;
  mask: var(--hydrant-mask) center / contain no-repeat;
}

.term-stats {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  font: var(--text-small);
  /* totals tick as classes move; tabular figures keep them from jittering */
  font-variant-numeric: tabular-nums;
  color: var(--base-ink-2);
  margin-top: var(--space-05);
}
/* Reads as text, not a button. Hover underlines rather than recolors: the
   hours carry the load tone's color. */
button.term-hours {
  appearance: none;
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  color: inherit;
  cursor: pointer;
  border-radius: var(--radius-xs);
}
button.term-hours:hover {
  text-decoration: underline dotted;
  text-underline-offset: 3px;
}
.term-hours:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
}
.term-hours.load-warn {
  color: var(--base-warn);
  font-weight: 600;
}
.term-hours.load-danger {
  color: var(--base-danger);
  font-weight: 600;
}

/* BaseTooltip's trigger is a grandchild through TooltipProvider/TooltipRoot,
   which render no DOM node, so it never receives this component's scope
   attribute; :deep() reaches it. Its inline-flex default let the gauge
   collapse to zero width. */
:deep(.load-gauge-wrap) {
  display: block;
  width: 100%;
}
.load-gauge {
  position: relative;
  height: 3px;
  border-radius: var(--radius-full);
  background: var(--base-line);
  margin-top: var(--space-2);
  overflow: hidden;
}
/* A notch at 48h of the 60h scale, where the tone turns amber; danger's
   threshold is the cap itself. Sits above the fill so it cuts it. */
.load-gauge::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: 80%;
  width: 2px;
  background: var(--base-cell);
  z-index: 1;
}
/* :deep(): BaseProgress's own indicator, a grandchild from here. */
:deep(.load-fill) {
  display: block;
  height: 100%;
  border-radius: var(--radius-full);
  background: var(--base-ink-3);
  transition: width var(--motion-standard) var(--ease-out);
}
.load-warn :deep(.load-fill) {
  background: var(--base-warn);
}
.load-danger :deep(.load-fill) {
  background: var(--base-danger);
}

.term-classes {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3) var(--space-3);
  flex: 1;
}
.is-prior-credit .term-classes {
  flex-direction: row;
  flex-wrap: wrap;
}
.is-prior-credit .term-classes > * {
  min-width: 180px;
  flex: 0 1 auto;
}
/* On a phone, prior credit stacks full-width like the other terms
   instead of wrapping 180px-min cards, which never fit more than one
   per row anyway. */
@media (max-width: 859px) {
  .is-prior-credit .term-classes {
    flex-direction: column;
  }
  .is-prior-credit .term-classes > * {
    /* flex: 0 1 auto above assumes a row; it no longer stretches width
       once flex-direction flips to column, so width is set explicitly. */
    min-width: 0;
    width: 100%;
  }
}

/* Classic layout (RoadCanvas .is-classic): classes sit in equal-width
   tracks, and a wide enough canvas puts the term's header beside them. */
.is-classic .term-cell {
  min-height: 0;
}
.is-classic .term-classes,
.is-classic .is-prior-credit .term-classes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  align-content: start;
}
.is-classic .is-prior-credit .term-classes > * {
  min-width: 0;
}
.is-classic .term-empty {
  grid-column: 1 / -1;
}
@container road (min-width: 560px) {
  .is-classic .term-cell:not(.is-collapsed-prior) {
    flex-direction: row;
  }
  .is-classic .term-head {
    flex: 0 0 152px;
    padding-bottom: var(--space-2);
  }
  .is-classic .term-classes,
  .is-classic .is-prior-credit .term-classes {
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    padding-top: var(--space-2);
    padding-left: 0;
  }
}

/* Touch in classic, cards get wider tracks, since their touch badges take 44px each. */
@media (pointer: coarse) {
  .is-classic .term-head .term-hydrant {
    position: relative;
    width: 24px;
    height: 24px;
  }
  .is-classic .term-head .term-hydrant::before {
    content: "";
    position: absolute;
    top: 50%;
    left: 50%;
    width: 44px;
    height: 44px;
    transform: translate(-50%, -50%);
  }
  .is-classic .term-classes,
  .is-classic .is-prior-credit .term-classes {
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  }
}

/* Opens the palette scoped to this term; the label surfaces on cell
   hover or its own focus. */
.term-empty {
  flex: 1;
  min-height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  font: var(--text-small);
  color: var(--base-ink-3);
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  padding: 0;
  cursor: pointer;
}
.term-empty-glyph,
.term-empty-label {
  opacity: 0;
  transition: opacity var(--motion-quick) var(--ease-out);
}
.term-cell:hover .term-empty-glyph,
.term-cell:hover .term-empty-label,
.term-empty:focus-visible .term-empty-glyph,
.term-empty:focus-visible .term-empty-label {
  opacity: 1;
}
/* Touch: without a hover state to name it, an empty term read as inert. */
@media (hover: none) {
  .term-empty-glyph,
  .term-empty-label {
    opacity: 1;
  }
}
.term-empty:hover {
  color: var(--base-ink-2);
}
.term-empty:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
}

/* An eligible slot stays neutral; the warn variants carry the doubt in
   their words. */
.place-slot {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  font: var(--text-small);
  font-weight: 500;
  color: var(--base-ink-2);
  border: 1.5px dashed var(--base-line-strong);
  border-radius: var(--radius-sm);
  background: transparent;
  padding: var(--space-2);
  cursor: pointer;
  min-height: 36px;
  transition: background-color var(--motion-quick) var(--ease-out);
}
.place-slot:hover {
  background: var(--base-surface-sunken);
}
.place-slot.maybe,
.place-slot.no-longer-offered,
.place-slot.not-this-year {
  color: var(--base-warn);
}
.place-slot.unavailable {
  color: var(--base-danger);
}

/* drag eligibility veil */
.drop-veil {
  position: absolute;
  inset: 0;
  border-radius: var(--radius-md);
  pointer-events: none;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: var(--space-2);
}
.drop-veil.drag-ok {
  box-shadow: inset 0 0 0 1.5px var(--base-ok);
  background: var(--base-ok-tint);
}
.drop-veil.drag-maybe {
  box-shadow: inset 0 0 0 1.5px var(--base-warn);
  background: var(--base-warn-tint);
}
.drop-veil.drag-unavailable {
  box-shadow: inset 0 0 0 1.5px var(--base-danger);
  background: var(--base-danger-tint);
}
.drop-veil.is-hover.drag-ok {
  box-shadow: inset 0 0 0 2.5px var(--base-ok);
}
.drop-veil.is-hover.drag-maybe {
  box-shadow: inset 0 0 0 2.5px var(--base-warn);
}
.drop-veil.is-hover.drag-unavailable {
  box-shadow: inset 0 0 0 2.5px var(--base-danger);
}
.drop-hint {
  font: var(--text-small);
  font-weight: 600;
  background: var(--base-surface);
  color: var(--base-ink);
  border-radius: var(--radius-full);
  padding: var(--space-05) var(--space-3);
  box-shadow: var(--shadow-2);
}

/* A narrow card: the tooltip is nowrap, so the gauge note would set its width. */
.hours-detail {
  display: flex;
  flex-direction: column;
  gap: var(--space-05);
  font: var(--text-small);
  width: max-content;
  max-width: 200px;
  white-space: normal;
}
.hours-detail em {
  color: inherit;
  opacity: 0.75;
  font-style: normal;
}
/* one subject's hours: id left, figure right, so the column of hours
   adds up by eye */
.hours-row {
  display: flex;
  justify-content: space-between;
  gap: var(--space-4);
}
.hours-quarter {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: var(--space-05) 0;
}

/* shake a term when it hits 67 units :3 */
.six-seven {
  animation: shake-term 0.5s ease-in-out;
}
@keyframes shake-term {
  0% {
    transform: translateX(0) rotate(0deg);
    scale: 1;
  }
  25% {
    transform: translateX(-5px) rotate(-1deg);
    scale: 1.05;
  }
  50% {
    transform: translateX(5px) rotate(1deg);
    scale: 1.05;
  }
  75% {
    transform: translateX(-5px) rotate(-1deg);
    scale: 1.05;
  }
  100% {
    transform: translateX(0) rotate(0deg);
    scale: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .six-seven {
    animation: none;
  }
}
</style>
