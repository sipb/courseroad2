<template>
  <div
    class="class-card"
    :class="{
      'is-ancestor': relation === 'ancestor',
      'is-dependent': relation === 'dependent',
      'is-dimmed': relation === 'dimmed',
      'is-audit-lit': auditLit,
      'is-dragging': isDragSource,
      'is-move-selected': moveSelected,
      'is-settling': settling,
      'has-warnings': warnings.length > 0 && !subject.overrideWarnings,
      'has-warning-mark': warnings.length > 0,
      'has-note': note !== undefined,
    }"
    :style="cardColor"
    :data-cy="
      'classInSemester' +
      semesterIndex +
      '_' +
      subject.subject_id.replace('.', '_')
    "
    @pointerdown="onPointerDown"
    @click.stop="onClick"
    @mouseenter="onHoverStart"
    @mouseleave="onHoverEnd"
  >
    <!-- The note popover anchors to the card's main button: a
         double-click (or N) opens it, a single click opens the class. -->
    <BasePopover
      v-model="noteOpen"
      class="card-note-anchor"
      align="start"
      placement="bottom"
      :label="`Note for ${subject.subject_id}`"
      @close-auto-focus="onNoteCloseFocus"
    >
      <template #anchor>
        <button
          ref="bodyEl"
          type="button"
          class="card-body"
          :aria-label="cardAriaLabel"
          :aria-describedby="hintId"
          aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight M N Delete"
          @keydown.m.exact.prevent="emit('keyboard-move')"
          @keydown.n.exact.prevent="noteOpen = true"
          @keydown.delete.prevent="removeSelf"
          @focus="onHoverStart"
          @blur="onHoverEnd"
        >
          <span class="card-id">
            {{ subject.subject_id
            }}<sub v-if="oldID !== undefined" class="card-old-id"
              >[{{ oldID }}]</sub
            >
          </span>
          <span class="card-title">{{ subject.title }}</span>
          <BaseIcon
            v-if="note !== undefined"
            name="message"
            :size="11"
            class="card-note-mark"
          />
        </button>
      </template>
      <div class="note-pop" @pointerdown.stop @click.stop>
        <BaseTextarea
          v-model="noteDraft"
          :label="`Note on ${subject.subject_id}`"
          placeholder="Check prereqs with the professor..."
          :rows="3"
          :maxlength="NOTE_MAX_LENGTH"
          hint="Private to you. Shows on every road."
          @keydown.enter.exact.prevent="noteOpen = false"
        />
        <div class="note-actions">
          <BaseButton
            v-if="note !== undefined"
            size="sm"
            variant="ghost"
            @click="clearNote"
          >
            Remove note
          </BaseButton>
          <BaseButton size="sm" variant="primary" @click="noteOpen = false">
            Done
          </BaseButton>
        </div>
      </div>
    </BasePopover>
    <span :id="hintId" hidden>
      Arrow keys go to the next subject. Press M to move it to another term, N
      to
      {{ note !== undefined ? "edit its note" : "add a note" }}, Delete to
      remove it.
    </span>

    <button
      type="button"
      class="card-remove"
      :aria-label="`Remove ${subject.subject_id}`"
      tabindex="-1"
      @pointerdown.stop
      @click.stop="removeSelf"
    >
      <BaseIcon name="close" :size="11" />
    </button>

    <BasePopover
      v-if="warnings.length > 0"
      v-model="warningsOpen"
      class="card-warning-anchor"
      align="end"
      placement="bottom"
      :label="`Warnings for ${subject.subject_id}`"
    >
      <template #anchor="{ triggerProps }">
        <button
          type="button"
          class="card-warning"
          :class="{
            'is-quiet': subject.overrideWarnings && !hovering && !warningsOpen,
          }"
          :aria-label="`${warnings.length} ${
            warnings.length === 1 ? 'warning' : 'warnings'
          } for ${subject.subject_id}`"
          v-bind="triggerProps"
          @pointerdown.stop
          @click.stop="warningsOpen = !warningsOpen"
        >
          <BaseIcon name="warn" :size="13" />
        </button>
      </template>
      <div class="warning-pop" @pointerdown.stop>
        <!-- warning strings embed only FireRoad catalog data -->
        <!-- eslint-disable-next-line vue/no-v-html -->
        <p v-for="warning in warnings" :key="warning" v-html="warning" />
        <div class="warning-fixes">
          <BaseButton size="sm" variant="subtle" @click="fixByMoving">
            Move to another term
          </BaseButton>
          <BaseButton size="sm" variant="ghost" @click="fixByOpening">
            See requirements
          </BaseButton>
        </div>
        <BaseCheckbox
          class="warning-mute"
          :model-value="subject.overrideWarnings"
          @update:model-value="
            (override: boolean) =>
              store.overrideWarnings({ override, classInfo: subject })
          "
        >
          Hide warnings for this subject
        </BaseCheckbox>
      </div>
    </BasePopover>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  ref,
  useId,
  useTemplateRef,
  watch,
} from "vue";
import BaseButton from "../../design/components/BaseButton.vue";
import BaseCheckbox from "../../design/components/BaseCheckbox.vue";
import BaseIcon from "../../design/components/BaseIcon.vue";
import BasePopover from "../../design/components/BasePopover.vue";
import BaseTextarea from "../../design/components/BaseTextarea.vue";
import { courseColorStyle } from "../../lib/colors";
import { placedKey } from "../../lib/consequences";
import { takePlaced } from "../../lib/placement";
import type { SelectedSubject, Subject } from "../../lib/types";
import { getSubject } from "../../lib/types";
import { dragState, pointerDown } from "../../stores/dragdrop";
import {
  clearHighlightIfOwnedBy,
  highlightState,
  highlightSubject,
} from "../../stores/highlight";
import { useCourseDataStore } from "../../stores/courseData";
import { NOTE_MAX_LENGTH, useNotesStore } from "../../stores/notes";

const props = defineProps<{
  subject: SelectedSubject;
  semesterIndex: number;
  classIndex: number;
  warnings: string[];
  moveSelected?: boolean;
}>();

const emit = defineEmits<{
  (e: "keyboard-move"): void;
}>();

const store = useCourseDataStore();

// The highlight begins on a 120ms timer; a card removed inside that
// window must not fire it after unmount. Scoped to this subject.
onBeforeUnmount(() => clearHighlightIfOwnedBy(props.subject.subject_id));

const hintId = `card-hint-${useId()}`;
const warningsOpen = ref(false);
const hovering = ref(false);

const cardColor = computed(() => courseColorStyle(props.subject));

const oldID = computed(() => {
  if (props.subject.public === false) {
    return undefined;
  }
  const subjectIndex = store.subjectsIndex[props.subject.subject_id];
  return subjectIndex !== undefined
    ? store.subjectsInfo[subjectIndex].old_id
    : undefined;
});

const myKey = computed(() => placedKey(props.semesterIndex, props.classIndex));
/* Only a placement settles in; a card that mounts with the page or a road
   switch is already where it was. */
const settling = takePlaced(props.subject.subject_id, props.semesterIndex);

type Relation = "none" | "ancestor" | "dependent" | "dimmed";

const relation = computed<Relation>(() => {
  if (highlightState.subjectId === null) {
    return "none";
  }
  if (highlightState.subjectId === props.subject.subject_id) {
    return "none"; // the hovered card itself stays full strength
  }
  if (highlightState.ancestors.has(myKey.value)) {
    return "ancestor";
  }
  if (highlightState.dependents.has(myKey.value)) {
    return "dependent";
  }
  return "dimmed";
});

const isDragSource = computed(
  () =>
    dragState.active &&
    dragState.source?.fromSemester === props.semesterIndex &&
    dragState.source?.fromIndex === props.classIndex,
);

/** Audit → canvas: lit when a hovered requirement is satisfied by us. */
const auditLit = computed(() =>
  highlightState.auditCourses.has(props.subject.subject_id),
);

const cardAriaLabel = computed(() => {
  const warningNote =
    props.warnings.length > 0
      ? `, ${props.warnings.length} ${
          props.warnings.length === 1 ? "warning" : "warnings"
        }`
      : "";
  const noteText = note.value !== undefined ? `, note: ${note.value}` : "";
  return `${props.subject.subject_id} ${props.subject.title}${warningNote}${noteText}`;
});

const fullSubject = computed<Subject>(() => {
  return (
    getSubject(store.catalog, props.subject.subject_id) ??
    (props.subject as unknown as Subject)
  );
});

function onPointerDown(event: PointerEvent) {
  if (props.subject.public === false) {
    // custom activities are draggable too
  }
  pointerDown(event, {
    subject: fullSubject.value,
    isNew: false,
    fromSemester: props.semesterIndex,
    fromIndex: props.classIndex,
  });
}

function openClass() {
  if (props.subject.public === false) {
    store.editCustomClass(props.subject);
  } else {
    store.pushClassStack(props.subject.subject_id);
  }
}

/* A pointer click waits out the double-click window (a second click opens
   the note); a keyboard click (detail 0) opens the class at once. */
const DOUBLE_CLICK_MS = 250;
let clickTimer: ReturnType<typeof setTimeout> | undefined;

function onClick(event: MouseEvent) {
  clearTimeout(clickTimer);
  clickTimer = undefined;
  if (event.detail === 0) {
    openClass();
  } else if (event.detail >= 2) {
    noteOpen.value = true;
  } else {
    clickTimer = setTimeout(() => {
      clickTimer = undefined;
      openClass();
    }, DOUBLE_CLICK_MS);
  }
}
onBeforeUnmount(() => clearTimeout(clickTimer));

// Most warnings are a term problem (prereqs not met yet, not offered
// then), so the fixes are a move, or the class's own requirements.
function fixByMoving() {
  warningsOpen.value = false;
  emit("keyboard-move");
}
function fixByOpening() {
  warningsOpen.value = false;
  openClass();
}

/* The note: a draft while open, saved when it closes (Done, Enter,
   Escape, or a click away), since it is a jotting, not a form */
const notesStore = useNotesStore();
// One note per subject (FireRoad keeps them by subject id), so every card
// for this subject shows the same one.
const note = computed(() => notesStore.noteFor(props.subject.subject_id));
const noteOpen = ref(false);
const noteDraft = ref("");
const bodyEl = useTemplateRef("bodyEl");

watch(noteOpen, (open) => {
  if (open) {
    noteDraft.value = note.value ?? "";
    return;
  }
  notesStore.setNote(props.subject.subject_id, noteDraft.value);
});

/* The popover is anchored, not triggered, so Reka has nowhere to send
   focus on close. It goes back to the card, unless the close came from
   the student moving on to something else. */
function onNoteCloseFocus(event: Event) {
  event.preventDefault();
  const active = document.activeElement;
  const stranded =
    active === null ||
    active === document.body ||
    active.closest(".note-pop") !== null;
  if (stranded) {
    bodyEl.value?.focus();
  }
}

function clearNote() {
  noteDraft.value = "";
  noteOpen.value = false;
}

function removeSelf() {
  clearHighlightIfOwnedBy(props.subject.subject_id);
  store.removeClass({
    classInfo: props.subject,
    classIndex: props.classIndex,
  });
}

function onHoverStart() {
  hovering.value = true;
  const road = store.roads[store.activeRoad];
  if (
    store.prereqHighlight === "hover" &&
    road !== undefined &&
    props.subject.public !== false
  ) {
    highlightSubject(
      fullSubject.value,
      road.contents.selectedSubjects,
      store.catalog,
    );
  }
}

function onHoverEnd() {
  hovering.value = false;
  if (store.prereqHighlight === "hover") {
    clearHighlightIfOwnedBy(props.subject.subject_id);
  }
}
</script>

<style scoped>
.class-card {
  position: relative;
  display: flex;
  align-items: stretch;
  /* Solid department color (see tokens.css, course chips). */
  background: var(--dept-color, var(--base-line-strong));
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-1);
  cursor: grab;
  user-select: none;
  overflow: visible;
  min-height: 44px;
  transition:
    box-shadow var(--motion-quick) var(--ease-out),
    background-color var(--motion-quick) var(--ease-out),
    opacity var(--motion-quick) var(--ease-out);
}
@keyframes card-settle {
  0% {
    opacity: 0;
    transform: translateY(-4px) scale(0.985);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
/* Settle into place after an add, a drop or a move (lib/placement.ts),
   never on first paint. */
.class-card.is-settling {
  animation: card-settle var(--motion-standard) var(--ease-settle);
}
@media (prefers-reduced-motion: reduce) {
  .class-card.is-settling {
    animation: none;
  }
}
/* Hover deepens the shadow in place; the card doesn't lift. */
.class-card:hover {
  box-shadow: var(--shadow-15);
}
.class-card:has(.card-body:focus-visible) {
  box-shadow: var(--base-focus-ring);
}
.card-body:focus-visible {
  outline: none;
}
.class-card.is-dragging {
  opacity: 0.35;
}
/* Dimmed fades the fill, and the text steps down to ink-2 with it: full
   ink glowed on the muted fill, opacity fell under 2:1; ink-2 keeps 6:1. */
.class-card.is-dimmed {
  background: color-mix(
    in srgb,
    var(--dept-color, var(--base-line-strong)) 22%,
    var(--base-cell)
  );
  box-shadow: none;
}
.class-card.is-dimmed > * {
  --dept-on: var(--base-ink-2);
  --dept-on-2: var(--base-ink-2);
  --dept-on-3: var(--base-ink-2);
}
/* Relation rings sit past a cell-colored gap, like the audit ring below,
   so they read on every department fill. */
.class-card.is-ancestor {
  box-shadow:
    0 0 0 2px var(--base-cell),
    0 0 0 4px var(--relation-requires);
}
.class-card.is-dependent {
  box-shadow:
    0 0 0 2px var(--base-cell),
    0 0 0 4px var(--relation-unlocks);
}
.class-card.is-move-selected {
  box-shadow:
    0 0 0 2px var(--base-accent),
    0 0 0 5px var(--base-accent-tint-strong);
}
/* Ink ring past a cell-colored gap: a green ring vanished on green cards. */
.class-card.is-audit-lit {
  box-shadow:
    0 0 0 2px var(--base-cell),
    0 0 0 4px var(--base-ink);
}

/* The note popover's anchor wraps the card body; it takes the body's
   place in the card's row. */
.class-card > :deep(.card-note-anchor) {
  flex: 1;
  min-width: 0;
  display: flex;
}
.card-body {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 1px;
  padding: var(--space-1) var(--space-4);
  font: inherit;
  text-align: left;
  color: inherit;
  background: none;
  border: none;
  border-radius: inherit;
  cursor: inherit;
}
.card-id {
  font: var(--text-id-small);
  font-weight: 700; /* the id is the atomic unit; it leads by weight */
  color: var(--dept-on);
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
/* A lowered <sub> grows the id's line and drops the title below its
   neighbors'. */
.card-old-id {
  font: var(--text-id-micro);
  line-height: 0;
  /* optical gap: the bracket otherwise butts the id's last glyph */
  margin-left: var(--space-05);
  color: var(--dept-on-3);
}
.card-title {
  font: var(--text-small);
  color: var(--dept-on-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* Classic layout's narrower cards get two lines of title. */
.is-classic .class-card {
  min-height: 60px;
}
.is-classic .card-body {
  justify-content: flex-start;
  padding-block: var(--space-2);
}
.is-classic .card-title {
  white-space: normal;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

/* The remove badge hangs off the card's top-left corner on hover. Its
   button is a 24px target (WCAG 2.5.8); the disc drawn in it (::after)
   stays 20px. */
.card-remove {
  position: absolute;
  top: -9px;
  left: -9px;
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: var(--radius-full);
  padding: 0;
  background: transparent;
  cursor: pointer;
  z-index: 3;
  --badge-fill: var(--base-ink);
  color: var(--base-bg);
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--motion-quick) var(--ease-out);
}
.card-remove::after {
  content: "";
  position: absolute;
  inset: 2px;
  border-radius: var(--radius-full);
  background: var(--badge-fill);
  box-shadow: var(--shadow-1);
  transition: background-color var(--motion-quick) var(--ease-out);
}
/* the icon paints over the disc */
.card-remove > * {
  position: relative;
  z-index: 1;
}
.class-card:hover .card-remove,
.class-card:has(.card-body:focus-visible) .card-remove {
  opacity: 1;
  pointer-events: auto;
}
/* Touch: nothing reveals a hover-only control, and removing a class has
   no other route, so the button stays visible. */
@media (hover: none) {
  .card-remove {
    opacity: 1;
    pointer-events: auto;
  }
}
.card-remove:hover {
  --badge-fill: var(--base-danger);
  /* --base-surface, not #fff: dark-theme danger needs the near-black
     on-color (5.6:1); white on it is 1.9:1 */
  color: var(--base-surface);
}

/* Warning mark in the card's own ink; the triangle carries the meaning.
   24px target (WCAG 2.5.8). */
.card-warning {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: var(--radius-xs);
  padding: 0;
  background: transparent;
  color: var(--dept-on);
  cursor: pointer;
  z-index: 3;
  transition:
    opacity var(--motion-quick) var(--ease-out),
    background-color var(--motion-quick) var(--ease-out);
}
.card-warning:hover {
  background: color-mix(in srgb, var(--dept-on) 16%, transparent);
}
/* keep the id clear of the mark */
.has-warning-mark .card-body {
  padding-right: var(--space-6);
}
.card-warning.is-quiet:not(:focus-visible) {
  opacity: 0;
  pointer-events: none;
}
.card-warning:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
}

/* Touch tier (tokens.css): a 44px corner badge would cover the card body
   and the card above, so on touch both become end zones. */
@media (pointer: coarse) {
  .card-remove,
  .card-warning {
    position: relative;
    top: auto;
    left: auto;
    right: auto;
    width: 44px;
    height: auto;
    align-self: stretch;
    flex-shrink: 0;
  }
  .card-remove {
    order: 2;
    border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  }
  .card-remove::after {
    inset: auto;
    top: 50%;
    left: 50%;
    width: 22px;
    height: 22px;
    transform: translate(-50%, -50%);
  }
  .card-warning {
    border-radius: 0;
  }
  .has-warning-mark .card-body {
    padding-right: var(--space-4);
  }
  /* Quiet on the card's own color: one per card reads as clutter in black,
     and removing has an Undo toast. */
  .card-remove {
    --badge-fill: transparent;
    color: var(--dept-on-2);
  }
  .card-remove::after {
    box-shadow: none;
  }
  .class-card > :deep(.card-warning-anchor) {
    order: 1;
    display: flex;
  }
  /* muted warnings have no hover to bring them back here; the zone
     goes rather than sit empty */
  .card-warning.is-quiet:not(:focus-visible) {
    display: none;
  }
}

/* A note is on this placement: a small mark at the card's right edge;
   the text itself is in the card's accessible name and the popover. */
.card-note-mark {
  position: absolute;
  /* pairs with the warning icon's inset from the top */
  right: 8.5px;
  bottom: 7px;
  color: var(--dept-on-2);
}
/* keep the title clear of the mark; after the touch tier so it wins there */
.has-note .card-body {
  padding-right: var(--space-6);
}

.note-pop {
  width: 280px;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.note-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}

.warning-pop {
  width: 280px;
  font: var(--text-small);
  color: var(--base-ink);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.warning-pop p {
  margin: 0;
}
.warning-fixes {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.warning-mute {
  font: var(--text-small);
  color: var(--base-ink-2);
  border-top: 1px solid var(--base-line);
  padding-top: var(--space-2);
}
</style>
