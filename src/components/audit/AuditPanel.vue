<template>
  <div class="audit-panel" data-cy="auditBox">
    <SuggestionStrip @see-all="onSeeAll" />

    <div class="picker">
      <BasePopover v-model="pickerOpen" label="Add a program">
        <template #anchor="{ triggerProps }">
          <BaseButton
            size="sm"
            data-cy="auditMajorChips"
            v-bind="triggerProps"
            @click="openPicker"
          >
            <BaseIcon name="plus" :size="13" />
            <span>{{
              selectedReqs.length ? "Add a program" : "Pick your programs"
            }}</span>
          </BaseButton>
        </template>
        <div class="picker-pop" @click.stop>
          <BaseInput
            ref="pickerInput"
            v-model="pickerQuery"
            placeholder="Majors, minors, GIRs..."
            aria-label="Search programs"
            @keydown.esc.stop="pickerOpen = false"
          />
          <div class="picker-list">
            <!-- One cardinal Add at a time: the row under the pointer or
                 focus, else the first result. -->
            <div
              v-for="entry in pickerResults"
              :key="entry.key"
              class="picker-row"
              @pointerenter="activePickerRow = entry.key"
              @pointerleave="activePickerRow = undefined"
              @focusin="activePickerRow = entry.key"
              @focusout="activePickerRow = undefined"
            >
              <span class="picker-name">
                <span class="picker-title">{{ entry["medium-title"] }}</span>
                <span v-if="entrySubtitle(entry)" class="picker-sub">{{
                  entrySubtitle(entry)
                }}</span>
              </span>
              <BaseButton
                size="sm"
                variant="ghost"
                :aria-label="`What if: preview ${entry['medium-title']}`"
                @click="previewProgram(entry.key)"
              >
                What if?
              </BaseButton>
              <BaseButton
                size="sm"
                :variant="
                  (activePickerRow ?? pickerResults[0]?.key) === entry.key
                    ? 'primary'
                    : 'subtle'
                "
                :data-cy="'addProgram' + entry.key"
                :aria-label="`Add ${entry['medium-title']}`"
                @click="addProgram(entry.key)"
              >
                Add
              </BaseButton>
            </div>
            <span
              v-if="!pickerResults.length"
              class="picker-empty"
              role="status"
            >
              Nothing matches.
            </span>
          </div>
        </div>
      </BasePopover>

      <BaseButton size="sm" data-cy="openDegreeFit" @click="fitOpen = true">
        <BaseIcon name="match" :size="13" />
        <span>Closest majors and minors</span>
      </BaseButton>
    </div>

    <DegreeFitSheet v-model="fitOpen" />

    <!-- what-if preview -->
    <ProgramSection
      v-if="auditStore.previewProgram !== null"
      :program-key="auditStore.previewProgram"
      :tree="previewTreeWithIds"
      preview
    />

    <!-- Past terms left empty would read as 0% done, not as unplanned. -->
    <p v-if="missingPastClasses" class="audit-note" role="note">
      Progress counts only subjects on your road. Add the ones you've already
      taken to your earlier terms.
    </p>

    <!-- committed programs -->
    <ProgramSection
      v-for="(req, index) in selectedReqs"
      :key="req"
      :program-key="req"
      :tree="treeFor(req, index)"
      :start-open="index === 0"
      @remove="removeProgram(req)"
    />

    <div v-if="!selectedReqs.length" class="audit-empty">
      Add a major or minor to see what's left.
    </div>

    <div class="audit-links">
      <BaseLink
        v-for="courseLink in courseLinks"
        :key="courseLink.link"
        :href="courseLink.link"
        tone="quiet"
        external
        class="audit-link"
        >{{ courseLink.text }}</BaseLink
      >
      <BaseLink
        href="https://mit.turbovote.org/"
        tone="quiet"
        external
        class="audit-link"
        >Register to vote</BaseLink
      >
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, toRaw, useTemplateRef } from "vue";
import BaseButton from "../../design/components/BaseButton.vue";
import BaseLink from "../../design/components/BaseLink.vue";
import BaseIcon from "../../design/components/BaseIcon.vue";
import BaseInput from "../../design/components/BaseInput.vue";
import BasePopover from "../../design/components/BasePopover.vue";
import DegreeFitSheet from "./DegreeFitSheet.vue";
import ProgramSection from "./ProgramSection.vue";
import SuggestionStrip from "./SuggestionStrip.vue";
import { assignListIDs, entrySubtitle, sortCoursesList } from "../../lib/audit";
import { getCourseLinks } from "../../lib/courseLinks";
import { toast } from "../../design/toast";
import type { RequirementNode } from "../../lib/types";
import { useAuditStore } from "../../stores/audit";
import { useCourseDataStore } from "../../stores/courseData";
import { requestPalette } from "../../stores/palette";

const store = useCourseDataStore();
const auditStore = useAuditStore();

const pickerOpen = ref(false);
const fitOpen = ref(false);
const pickerQuery = ref("");
const activePickerRow = ref<string>();
const pickerInput = useTemplateRef("pickerInput");

const selectedReqs = computed(
  () => store.roads[store.activeRoad]?.contents.coursesOfStudy ?? [],
);

const missingPastClasses = computed(() => {
  const terms = store.roads[store.activeRoad]?.contents.selectedSubjects ?? [];
  return (
    selectedReqs.value.length > 0 &&
    store.currentSemester > 1 &&
    terms.slice(0, store.currentSemester).every((term) => term.length === 0)
  );
});

const courseLinks = computed(() => getCourseLinks(selectedReqs.value));

const sortedPrograms = computed(() => sortCoursesList(auditStore.reqList));

const pickerResults = computed(() => {
  const query = pickerQuery.value.trim().toLowerCase();
  return sortedPrograms.value
    .filter((entry) => !selectedReqs.value.includes(entry.key))
    .filter(
      (entry) =>
        query === "" ||
        entry["medium-title"].toLowerCase().includes(query) ||
        entry["title-no-degree"].toLowerCase().includes(query) ||
        entry.key.toLowerCase().includes(query),
    );
});

function openPicker() {
  pickerOpen.value = !pickerOpen.value;
  if (pickerOpen.value) {
    pickerQuery.value = "";
    /* setTimeout, not nextTick: the popover measures itself behind
       visibility:hidden for a tick, and a hidden input refuses focus */
    setTimeout(() => pickerInput.value?.focus());
  }
}

function addProgram(key: string) {
  store.addReq(key);
  pickerOpen.value = false;
}

function previewProgram(key: string) {
  void auditStore.startPreview(key);
  pickerOpen.value = false;
}

function removeProgram(key: string) {
  store.removeReq(key);
  toast.undoable(`Removed ${auditStore.programTitle(key)}`, () => {
    store.addReq(key);
  });
}

function treeFor(req: string, index: number): RequirementNode | null {
  const tree = auditStore.reqTrees[req];
  if (tree === undefined) {
    return null;
  }
  // assignListIDs mutates its input; a deep clone keeps that from reaching
  // into the cached tree, which every program's index shares. toRaw()
  // first, since structuredClone can't walk a Vue reactive Proxy.
  return assignListIDs(structuredClone(toRaw(tree)), index);
}

function onSeeAll(tokens: string[]) {
  requestPalette({ tokens });
}

const previewTreeWithIds = computed(() => {
  if (auditStore.previewTree === null) {
    return null;
  }
  // Cloned for the same reason as in treeFor() above.
  return assignListIDs(structuredClone(toRaw(auditStore.previewTree)), 999);
});
</script>

<style scoped>
.audit-panel {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-4);
}

/* two equal actions, one per row, at the panel's full width */
.picker {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.picker > *,
.picker :deep(.base-button) {
  width: 100%;
}
.picker-pop {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  width: 290px;
}
.picker-list {
  display: flex;
  flex-direction: column;
  max-height: 300px;
  overflow-y: auto;
}
.picker-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) 0;
}
.picker-name {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.picker-title,
.picker-sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.picker-title {
  font: var(--text-small);
  color: var(--base-ink);
}
.picker-sub {
  font: var(--text-micro);
  font-weight: 400;
  color: var(--base-ink-3);
}
.picker-empty {
  font: var(--text-small);
  color: var(--base-ink-3);
  padding: var(--space-2);
}

.audit-note {
  margin: 0 0 var(--space-3);
  padding: var(--space-2) var(--space-3);
  font: var(--text-small);
  color: var(--base-ink-2);
  background: var(--base-surface-2);
  border-radius: var(--radius-sm);
}

.audit-empty {
  font: var(--text-small);
  color: var(--base-ink-3);
  padding: var(--space-4) var(--space-2);
}

/* 24px rows: the minimum target size (WCAG 2.5.8). */
.audit-link {
  min-height: 24px;
}
/* Touch tier (tokens.css); this rule outranks BaseLink's own. */
@media (pointer: coarse) {
  .audit-link {
    min-height: 44px;
  }
}
.audit-links {
  font: var(--text-small);
  color: var(--base-ink-3);
  display: flex;
  flex-direction: column;
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--base-line);
}
</style>
