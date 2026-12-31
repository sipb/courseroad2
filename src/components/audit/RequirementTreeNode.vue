<template>
  <BaseCollapsibleRoot
    class="req-node"
    :class="{ 'is-root': depth === 0 }"
    :open="isBranch && open"
    @update:open="(value: boolean) => (open = value)"
  >
    <div
      v-if="isBranch"
      class="branch-line"
      :class="{ 'is-info-open': infoOpen }"
    >
      <BaseCollapsibleTrigger
        class="branch-row"
        :data-cy="'auditItem' + (node['list-id'] ?? '')"
      >
        <BaseIcon name="chevronRight" :size="16" class="branch-chevron" />
        <!-- A real title has its threshold under it; a generated one, after it (see .is-summary). -->
        <span class="branch-text" :class="{ 'is-summary': isSummary }">
          <span class="branch-title">{{ branchTitle }}</span>
          <span v-if="branchThreshold" class="branch-threshold">{{
            isSummary ? `(${branchThreshold})` : branchThreshold
          }}</span>
        </span>
        <span
          v-if="showPercent"
          class="branch-percent"
          :class="percentTone"
          :data-cy="'percentFulfilled' + (node['list-id'] ?? '')"
          >{{ node.percent_fulfilled }}%<span class="sr-only">
            {{ node.fulfilled ? "fulfilled, complete" : "fulfilled" }}</span
          ></span
        >
      </BaseCollapsibleTrigger>
      <BasePopover
        v-model="infoOpen"
        align="end"
        :label="`Details for ${branchTitle}`"
      >
        <template #anchor="{ triggerProps }">
          <BaseButton
            variant="ghost"
            size="xs"
            icon-only
            class="branch-info"
            :data-cy="'auditInfoButton' + (node['list-id'] ?? '')"
            :aria-label="`Details for ${branchTitle}`"
            v-bind="triggerProps"
            @click.stop="infoOpen = !infoOpen"
          >
            <BaseIcon name="info" :size="12" />
          </BaseButton>
        </template>
        <div class="info-pop" @click.stop>
          <strong class="info-title">{{ branchTitle }}</strong>
          <p v-if="node.desc" class="info-desc">{{ node.desc }}</p>
          <BaseProgress
            v-if="showPercent"
            class="info-bar"
            :fill-class="['info-bar-fill', percentTone]"
            :value="Number(node.percent_fulfilled)"
            :get-value-label="
              () => `${branchTitle}: ${node.percent_fulfilled}% fulfilled`
            "
          />
          <div v-if="node.sat_courses?.length" class="info-sat">
            <span class="info-label">Satisfied by</span>
            <span class="info-courses">{{ node.sat_courses.join(", ") }}</span>
          </div>
        </div>
      </BasePopover>
      <span v-if="showPercent" class="branch-bar" aria-hidden="true">
        <span
          class="branch-bar-fill"
          :class="percentTone"
          :style="{
            width: Math.min(100, Number(node.percent_fulfilled)) + '%',
          }"
        />
      </span>
    </div>
    <BaseCollapsibleContent v-if="isBranch" class="branch-children">
      <RequirementTreeNode
        v-for="(child, index) in node.reqs"
        :key="child.uniqueKey ?? index"
        :node="child"
        :depth="depth + 1"
        :program-key="programKey"
        :department="childDepartment"
      />
    </BaseCollapsibleContent>

    <!-- leaf -->
    <div
      v-if="!isBranch"
      class="leaf-line"
      :class="{
        fulfilled: node.fulfilled,
        petitioned,
        ignored,
        'cross-lit': crossLit,
      }"
      @mouseenter="onLeafHover"
      @mouseleave="clearAuditHighlight()"
    >
      <button
        ref="leafEl"
        type="button"
        class="leaf-row"
        :data-cy="'auditItem' + (node['list-id'] ?? '')"
        @click="onLeafClick"
        @pointerdown="onLeafPointerDown"
        @focus="onLeafHover"
        @blur="clearAuditHighlight()"
      >
        <!-- An unmet leaf is the empty circle, as in a checklist. -->
        <span class="leaf-state" :class="{ ok: leafSatisfied }">
          <BaseIcon
            v-if="node['plain-string'] || leafSatisfied"
            :name="node['plain-string'] ? 'pencil' : 'check'"
            :size="12"
          />
        </span>
        <span class="sr-only">{{ leafStateLabel }}:</span>
        <span class="leaf-label">
          <!-- A titled leaf reads by its title ("Physics I"), not its req code. -->
          <span
            v-if="node.req !== undefined && !hasOwnTitle"
            class="leaf-req"
            :class="{ done: leafSatisfied }"
            >{{ node.req }}</span
          >
          <span
            v-if="leafTitle"
            class="leaf-title"
            :title="leafTitle"
            :class="{
              'is-primary': hasOwnTitle,
              done: hasOwnTitle && leafSatisfied,
            }"
            >{{ leafTitle }}</span
          >
          <span v-if="leafThreshold" class="leaf-threshold"
            >({{ leafThreshold }})</span
          >
          <span v-if="chosenSubjects !== undefined" class="leaf-flag manual"
            >{{ chosenSubjects.length }}/{{ manualCutoff }}</span
          >
          <span v-else-if="petitioned" class="leaf-flag petition"
            >substituted</span
          >
          <span v-else-if="ignored" class="leaf-flag ignore">ignored</span>
          <span
            v-if="chosenSubjects === undefined && manualValue !== undefined"
            class="leaf-flag manual"
            >{{ manualValue }}/{{ manualCutoff }}</span
          >
        </span>
      </button>

      <span class="leaf-actions">
        <BaseButton
          v-if="!leafSatisfied"
          variant="ghost"
          size="xs"
          icon-only
          :aria-label="`Find subjects for ${leafName}`"
          @click.stop="findClasses"
          @pointerdown.stop
        >
          <BaseIcon name="search" :size="12" />
        </BaseButton>
        <BasePopover
          v-model="petitionOpen"
          align="end"
          :label="
            node['plain-string']
              ? `Progress on ${leafName}`
              : `Petition ${leafName}`
          "
        >
          <template #anchor="{ triggerProps }">
            <BaseButton
              variant="ghost"
              size="xs"
              icon-only
              :aria-label="
                choosable
                  ? `Choose what counts for ${leafName}`
                  : node['plain-string']
                    ? `Enter progress for ${leafName}`
                    : `Petition or ignore ${leafName}`
              "
              v-bind="triggerProps"
              :data-cy="'petitionButton' + (node['list-id'] ?? '')"
              @click.stop="petitionOpen = !petitionOpen"
              @pointerdown.stop
            >
              <BaseIcon name="pencil" :size="12" />
            </BaseButton>
          </template>
          <div class="petition-pop" @click.stop @pointerdown.stop>
            <template v-if="node['plain-string']">
              <strong class="info-title"
                >Manual progress: {{ branchTitle }}</strong
              >
              <template v-if="choosable">
                <p class="info-desc">
                  Pick the subjects that count toward this requirement.
                </p>
                <div class="petition-courses" data-cy="chooseSubjects">
                  <BaseCheckbox
                    v-for="id in planSubjectIds"
                    :key="id"
                    class="petition-course"
                    :model-value="petitionDraft.includes(id)"
                    @update:model-value="togglePetitionCourse(id)"
                  >
                    <span class="leaf-req">{{ id }}</span>
                    <span v-if="usedElsewhere.has(id)" class="choose-use">
                      also {{ usedElsewhere.get(id)!.join(", ") }}
                    </span>
                  </BaseCheckbox>
                  <span v-if="!planSubjectIds.length" class="info-desc"
                    >No subjects on the road yet.</span
                  >
                </div>
                <div class="petition-actions">
                  <span class="manual-of" role="status"
                    >{{ petitionDraft.length }} of
                    {{ manualCutoff }} chosen</span
                  >
                  <BaseButton
                    v-if="chosenSubjects !== undefined"
                    size="sm"
                    variant="ghost"
                    @click="saveChosen([])"
                  >
                    Clear
                  </BaseButton>
                  <BaseButton
                    size="sm"
                    variant="primary"
                    @click="saveChosen(petitionDraft)"
                  >
                    Save
                  </BaseButton>
                </div>
                <p class="info-desc">Or enter how many you've completed.</p>
              </template>
              <template v-else>
                <p class="info-desc">
                  Enter how many units of this requirement you've completed.
                </p>
              </template>
              <div class="manual-row">
                <BaseNumberField
                  v-model="manualDraft"
                  compact
                  :aria-label="`Progress on ${leafName}, out of ${manualCutoff}`"
                  :min="0"
                  :max="manualCutoff"
                />
                <span class="manual-of">of {{ manualCutoff }}</span>
                <BaseButton size="sm" variant="primary" @click="saveManual">
                  Save
                </BaseButton>
              </div>
            </template>
            <template v-else>
              <strong class="info-title">Petition this requirement</strong>
              <p class="info-desc">
                Substitute subjects from your road, or ignore the requirement
                entirely.
              </p>
              <div class="petition-courses">
                <BaseCheckbox
                  v-for="id in planSubjectIds"
                  :key="id"
                  class="petition-course"
                  :model-value="petitionDraft.includes(id)"
                  @update:model-value="togglePetitionCourse(id)"
                >
                  <span class="leaf-req">{{ id }}</span>
                </BaseCheckbox>
                <span v-if="!planSubjectIds.length" class="info-desc"
                  >No subjects on the road yet.</span
                >
              </div>
              <div class="petition-actions">
                <BaseCheckbox
                  class="petition-ignore"
                  :model-value="ignored"
                  @update:model-value="toggleIgnore"
                >
                  Ignore entirely
                </BaseCheckbox>
                <BaseButton
                  size="sm"
                  variant="primary"
                  :disabled="ignored || petitionDraft.length === 0"
                  @click="savePetition"
                >
                  Substitute
                </BaseButton>
                <BaseButton
                  v-if="petitioned || ignored"
                  size="sm"
                  variant="ghost"
                  @click="resetPetition"
                >
                  Reset
                </BaseButton>
              </div>
            </template>
          </div>
        </BasePopover>
      </span>
    </div>
  </BaseCollapsibleRoot>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import {
  BaseCollapsibleContent,
  BaseCollapsibleRoot,
  BaseCollapsibleTrigger,
} from "../../design/components/BaseCollapsible";
import BaseButton from "../../design/components/BaseButton.vue";
import BaseCheckbox from "../../design/components/BaseCheckbox.vue";
import BaseIcon from "../../design/components/BaseIcon.vue";
import BaseNumberField from "../../design/components/BaseNumberField.vue";
import BaseProgress from "../../design/components/BaseProgress.vue";
import BasePopover from "../../design/components/BasePopover.vue";
import { REQUIREMENT_TOKENS } from "../../lib/commandTokens";
import { stripGir } from "../../lib/prereqTree";
import {
  dominantDepartment,
  isIgnored,
  isPetitioned,
  manualProgress,
  groupSummary,
  subjectUses,
  thresholdParts,
} from "../../lib/audit";
import type { RequirementNode } from "../../lib/types";
import { getSubject } from "../../lib/types";
import { useAuditStore } from "../../stores/audit";
import { rememberAuditOrigin } from "../../stores/auditFocus";
import { useCourseDataStore } from "../../stores/courseData";
import { dragNewSubject } from "../../stores/dragdrop";
import {
  clearAuditHighlight,
  highlightAuditCourses,
  highlightState,
} from "../../stores/highlight";
import { requestPalette } from "../../stores/palette";

const props = defineProps<{
  node: RequirementNode;
  depth: number;
  programKey: string;
  /** The enclosing branch's department, for text-only electives. */
  department?: string;
}>();

const store = useCourseDataStore();
const auditStore = useAuditStore();
const leafEl = useTemplateRef("leafEl");

/* Expansion lives in the audit store, keyed programKey + "/" + list-id,
   so it survives the row unmounting when a branch above it closes or the
   road switches. list-id is stable within a program; uniqueKey renumbers
   on removal. */
const nodeKey = computed(
  () => props.programKey + "/" + (props.node["list-id"] ?? ""),
);
const open = computed({
  get: () => auditStore.isNodeOpen(nodeKey.value),
  set: (value) => auditStore.setNode(nodeKey.value, value),
});
const infoOpen = ref(false);
const petitionOpen = ref(false);

const isBranch = computed(() => props.node.reqs !== undefined);

const branchTitle = computed(() => {
  const node = props.node;
  return (
    (node["title-no-degree"] !== "" && node["title-no-degree"]) ||
    (node["medium-title"] !== "" && node["medium-title"]) ||
    (node["short-title"] !== "" && node["short-title"]) ||
    node.title ||
    groupSummary(node)
  );
});

/** Untitled: the title is the group's contents, mostly subject ids. */
const isSummary = computed(() => {
  const node = props.node;
  return !(
    node["title-no-degree"] ||
    node["medium-title"] ||
    node["short-title"] ||
    node.title
  );
});

const showPercent = computed(
  () =>
    props.node.percent_fulfilled !== undefined &&
    props.node.percent_fulfilled !== "N/A",
);

const percentTone = computed(() => {
  if (props.node.fulfilled) {
    return "tone-ok";
  }
  const percent = Number(props.node.percent_fulfilled);
  return percent > 15 ? "tone-mid" : "tone-low";
});

const assertions = computed(
  () => store.roads[store.activeRoad]?.contents.progressAssertions ?? {},
);
const petitioned = computed(() =>
  isPetitioned(assertions.value, props.node["list-id"]),
);
const ignored = computed(() =>
  isIgnored(assertions.value, props.node["list-id"]),
);

/** A leaf with both a req and FireRoad's own title: the title names it. */
const hasOwnTitle = computed(
  () => props.node.req !== undefined && Boolean(props.node.title),
);

/** FireRoad's own title, else the catalog's for a bare subject id. */
const leafTitle = computed(() => {
  if (props.node.title) {
    return props.node.title;
  }
  const req = props.node.req;
  if (req === undefined || props.node["plain-string"]) {
    return undefined;
  }
  return getSubject(store.catalog, req)?.title;
});

/* A plain-string leaf's substitution is only a count toward its
   threshold, so FireRoad's verdict decides. */
const leafSatisfied = computed(
  () =>
    Boolean(props.node.fulfilled) ||
    (petitioned.value && !props.node["plain-string"]),
);

const threshold = computed(() => thresholdParts(props.node));

/** "optional", "optional, <text>", or the text alone. */
function withOptional(text: string): string {
  if (!threshold.value.optional) {
    return text;
  }
  return text ? `optional, ${text}` : "optional";
}

const branchThreshold = computed(() => withOptional(threshold.value.text));

/* A leaf drops what its row already says: a plain-string leaf's count is its
   n/cutoff flag, and a bare "select any" or "select all" over one row says
   nothing. "optional" always stays. */
const leafThreshold = computed(() => {
  const text = threshold.value.text;
  const redundant =
    props.node["plain-string"] || /^select (any|all)$/i.test(text);
  return withOptional(redundant ? "" : text);
});

/** What the state icon shows, for a screen reader. */
const leafStateLabel = computed(() => {
  if (props.node["plain-string"]) {
    return props.node.fulfilled ? "Satisfied" : "Enter progress by hand";
  }
  return leafSatisfied.value ? "Satisfied" : "Not yet satisfied";
});

/** The leaf's name for its action buttons' labels. */
const leafName = computed(
  () => props.node.req ?? props.node.title ?? "this requirement",
);

/* Manual progress (plain-string leaves) */
const manualCutoff = computed(() => props.node.threshold?.cutoff ?? 1);
const manualValue = computed(() => {
  const listID = props.node["list-id"];
  if (!props.node["plain-string"] || listID === undefined) {
    return undefined;
  }
  const contents = store.roads[store.activeRoad]?.contents;
  return contents === undefined ? undefined : manualProgress(contents, listID);
});
const manualDraft = ref(0);
watch(petitionOpen, (openNow) => {
  if (openNow) {
    manualDraft.value = manualValue.value ?? 0;
    petitionDraft.value = [
      ...(assertions.value[props.node["list-id"] ?? ""]?.substitutions ?? []),
    ];
  }
});

/* Chosen subjects (plain-string leaves counted in subjects) */
/** Counted in subjects, so they can be picked from the road. */
const choosable = computed(
  () =>
    Boolean(props.node["plain-string"]) &&
    (props.node.threshold?.criterion ?? "subjects") === "subjects",
);
const chosenSubjects = computed(() => {
  const listID = props.node["list-id"];
  if (!props.node["plain-string"] || listID === undefined) {
    return undefined;
  }
  return assertions.value[listID]?.substitutions;
});
/** What each road subject already counts for elsewhere in this program. */
const usedElsewhere = computed(() => {
  const tree = auditStore.reqTrees[props.programKey];
  return tree === undefined ? new Map<string, string[]>() : subjectUses(tree);
});

function saveChosen(subjects: string[]) {
  const listID = props.node["list-id"];
  if (listID !== undefined) {
    store.chooseRequirementSubjects({ listID, subjects: [...subjects] });
  }
  petitionOpen.value = false;
}

function saveManual() {
  const listID = props.node["list-id"];
  if (listID !== undefined) {
    store.updateProgress({ listID, progress: manualDraft.value });
  }
  petitionOpen.value = false;
}

/* Petitions */
const planSubjectIds = computed(() => {
  const road = store.roads[store.activeRoad];
  if (road === undefined) {
    return [];
  }
  return [
    ...new Set(road.contents.selectedSubjects.flat().map((s) => s.subject_id)),
  ];
});

const petitionDraft = ref<string[]>([]);

function togglePetitionCourse(id: string) {
  if (petitionDraft.value.includes(id)) {
    petitionDraft.value = petitionDraft.value.filter((c) => c !== id);
  } else {
    petitionDraft.value.push(id);
  }
}

function savePetition() {
  const listID = props.node["list-id"];
  if (listID !== undefined && petitionDraft.value.length > 0) {
    store.setPASubstitutions({
      uniqueKey: listID,
      newReqs: [...petitionDraft.value],
    });
  }
  petitionOpen.value = false;
}

function toggleIgnore() {
  const listID = props.node["list-id"];
  if (listID !== undefined) {
    store.setPAIgnore({ uniqueKey: listID, isIgnored: !ignored.value });
  }
}

function resetPetition() {
  const listID = props.node["list-id"];
  if (listID !== undefined) {
    store.removeProgressAssertion(listID);
  }
  petitionOpen.value = false;
}

/* Leaf interactions */
function onLeafClick() {
  const req = props.node.req;
  if (req === undefined) {
    return;
  }
  if (props.node["plain-string"]) {
    petitionOpen.value = true;
    return;
  }
  const usedReq = stripGir(req);
  if (getSubject(store.catalog, usedReq) !== undefined) {
    // closing the detail puts focus back on this row
    rememberAuditOrigin(leafEl.value);
    store.pushClassStack(usedReq);
  } else {
    // course ranges like "6.00x": scope the palette to them
    requestPalette({ query: req });
  }
}

function onLeafPointerDown(event: PointerEvent) {
  const req = props.node.req;
  if (req === undefined || props.node["plain-string"]) {
    return;
  }
  const subject = getSubject(store.catalog, stripGir(req));
  if (subject !== undefined) {
    dragNewSubject(event, subject);
  }
}

/* A text-only elective ("8 elective subjects") searches the department
   its branch names subjects from, or opens an unscoped search. */
const childDepartment = computed(
  () => dominantDepartment(props.node) ?? props.department,
);

function findClasses() {
  if (props.node["plain-string"]) {
    requestPalette({
      query: props.department === undefined ? "" : `${props.department}.`,
    });
    return;
  }
  const req = props.node.req ?? "";
  const token = REQUIREMENT_TOKENS[req];
  if (token !== undefined) {
    requestPalette({ tokens: [token] });
  } else {
    requestPalette({ query: stripGir(req) });
  }
}

/* Bidirectional highlighting */
function onLeafHover() {
  const courses = props.node.sat_courses ?? [];
  if (courses.length) {
    highlightAuditCourses(courses);
  }
}

/** Canvas → audit: glow when the hovered class feeds this requirement. */
const crossLit = computed(
  () =>
    highlightState.subjectId !== null &&
    (props.node.sat_courses ?? []).includes(highlightState.subjectId),
);
</script>

<style scoped>
.req-node {
  width: 100%;
}

.branch-line {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2);
  border-radius: var(--radius-sm);
}
.branch-line:hover {
  background: var(--base-surface-2);
}
.branch-row {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: calc(-1 * var(--space-2)) 0 calc(-1 * var(--space-2))
    calc(-1 * var(--space-2));
  padding: var(--space-2) 0 var(--space-2) var(--space-2);
  font: inherit;
  color: inherit;
  text-align: left;
  background: none;
  border: none;
  border-radius: var(--radius-sm);
  cursor: pointer;
  user-select: none;
}
.branch-row:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
}
.branch-chevron {
  color: var(--base-ink-3);
  transition: transform var(--motion-quick) var(--ease-out);
  flex-shrink: 0;
}
.branch-row[data-state="open"] .branch-chevron {
  transform: rotate(90deg);
}
.branch-title {
  font: var(--text-body-strong);
  color: var(--base-ink);
  min-width: 0;
  overflow: hidden;
  display: -webkit-box;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.branch-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
/* A generated title is a list of ids, not a heading: the ids' face, its
   threshold after it as a leaf's is, wrapping below only when it can't fit. */
.branch-text.is-summary {
  flex-direction: row;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: var(--space-2);
}
.branch-text.is-summary .branch-title {
  font: var(--text-id-small);
}
.branch-threshold {
  font: var(--text-small);
  color: var(--base-ink-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.branch-percent {
  font: var(--text-id-small);
  margin-left: auto;
  flex-shrink: 0;
}
/* Percent and info reveal on hover, focus within, or an open popover; the
   box stays reserved so the row never reflows. */
.branch-percent,
.branch-line :deep(.branch-info) {
  opacity: 0;
  transition: opacity var(--motion-quick) var(--ease-out);
}
.branch-line :deep(.branch-info) {
  pointer-events: none;
}
.branch-line:hover .branch-percent,
.branch-line:focus-within .branch-percent,
.branch-line.is-info-open .branch-percent,
.branch-line:hover :deep(.branch-info),
.branch-line:focus-within :deep(.branch-info),
.branch-line.is-info-open :deep(.branch-info) {
  opacity: 1;
  pointer-events: auto;
}
/* Touch has no hover to reveal them, so they stay. */
@media (hover: none) {
  .branch-percent,
  .branch-line :deep(.branch-info) {
    opacity: 1;
    pointer-events: auto;
  }
}
/* fulfilled earns the progress green; mid and low are one gray (a 1.4:1
   text distinction reads as none) */
.tone-ok {
  color: var(--base-progress);
}
.tone-mid,
.tone-low {
  color: var(--base-ink-3);
}

/* the bar sits on the row's bottom edge; the row's own padding clears it */
.branch-bar {
  position: absolute;
  left: var(--space-2);
  right: var(--space-2);
  bottom: 0;
  height: 2px;
  border-radius: var(--radius-full);
  background: var(--base-line);
  overflow: hidden;
}
.branch-bar-fill {
  display: block;
  height: 100%;
  border-radius: var(--radius-full);
  transition: width var(--motion-deliberate) var(--ease-out);
}
.branch-bar-fill.tone-ok {
  background: var(--base-progress);
}
.branch-bar-fill.tone-mid {
  background: var(--base-progress);
}
.branch-bar-fill.tone-low {
  background: var(--base-ink-3);
}

.branch-children {
  margin-left: var(--space-4);
  border-left: 1px solid var(--base-line);
  padding-left: var(--space-2);
}

.leaf-line {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-xs);
  transition: background-color var(--motion-quick) var(--ease-out);
}
.leaf-line:hover {
  background: var(--base-surface-2);
}
.leaf-line.cross-lit {
  background: var(--base-ok-tint);
  box-shadow: inset 0 0 0 1px var(--base-ok);
}
.leaf-line.ignored {
  opacity: 0.55;
}
.leaf-row {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: calc(-1 * var(--space-1)) 0 calc(-1 * var(--space-1))
    calc(-1 * var(--space-2));
  padding: var(--space-1) 0 var(--space-1) var(--space-2);
  font: inherit;
  color: inherit;
  text-align: left;
  background: none;
  border: none;
  border-radius: var(--radius-xs);
  cursor: pointer;
  user-select: none;
}
.leaf-row:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
}

.leaf-state {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: var(--radius-full);
  background: var(--base-surface-sunken);
  /* The unmet circle is often empty, so its edge carries the state: 3:1 in
     both themes, and a border (not a shadow) survives forced colors. */
  border: 1.5px solid var(--base-line-control);
  color: var(--base-ink-3);
  flex-shrink: 0;
}
.leaf-state.ok {
  background: var(--base-progress-tint);
  border: none;
  color: var(--base-progress);
}

/* One line per class: only the title shrinks, and truncates (full text on
   hover; touch wraps it instead, below). */
.leaf-label {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
}
.leaf-label > * {
  flex-shrink: 0;
}
.leaf-req {
  font: var(--text-id-small);
  color: var(--base-ink);
}
.leaf-req.done {
  color: var(--base-ink);
}
.leaf-label > .leaf-title {
  flex-shrink: 1;
  min-width: 0;
}
.leaf-title {
  font: var(--text-small);
  color: var(--base-ink-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* a titled leaf's title stands in for the id, so it takes the id's ink */
.leaf-title.is-primary {
  color: var(--base-ink);
  font-weight: 500;
}
.leaf-threshold {
  font: var(--text-small);
  color: var(--base-ink-3);
}
.leaf-flag {
  font: var(--text-small);
  border-radius: var(--radius-full);
  padding: 0 var(--space-2);
}
.leaf-flag.petition {
  background: var(--base-warn-tint);
  color: var(--base-warn);
}
.leaf-flag.ignore {
  background: var(--base-surface-sunken);
  color: var(--base-ink-3);
}
.leaf-flag.manual {
  background: var(--base-info-tint);
  color: var(--base-info);
}

/* Room for two 24px buttons when in flow (touch); the negative margin
   lets them overhang the row's padding instead of making it taller. */
.leaf-actions {
  margin: -1px 0;
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-05);
  flex-shrink: 0;
  min-width: 50px;
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--motion-quick) var(--ease-out);
}
.leaf-line:hover .leaf-actions,
.leaf-line:focus-within .leaf-actions {
  opacity: 1;
  pointer-events: auto;
}
/* Actions float over the row's end; the label fades under them with a mask,
   which works on every row tint. */
@media (hover: hover) {
  /* The height the in-flow buttons set; padding added back since the
     negative margin cancels it. */
  .leaf-row {
    min-height: calc(22px + 2 * var(--space-1));
  }
  .leaf-actions {
    position: absolute;
    top: 50%;
    right: var(--space-2);
    margin: 0;
    transform: translateY(-50%);
  }
  .leaf-line:hover .leaf-label,
  .leaf-line:focus-within .leaf-label {
    --leaf-fade: linear-gradient(
      to right,
      #000 calc(100% - 72px),
      transparent calc(100% - 54px)
    );
    -webkit-mask-image: var(--leaf-fade);
    mask-image: var(--leaf-fade);
  }
}
/* Touch: no hover to reveal these, and petitioning has no other entry
   point, so they stay in their reserved slot. */
@media (hover: none) {
  .leaf-actions {
    opacity: 1;
    pointer-events: auto;
  }
  /* No hover for the title tooltip either, so long titles wrap. Under 8em
     beside the id, the title moves below it instead of breaking mid-word. */
  .leaf-label {
    flex-wrap: wrap;
  }
  .leaf-label > .leaf-title {
    flex: 1 1 0;
    min-width: 8em;
    white-space: normal;
    overflow-wrap: break-word;
  }
  /* The circle sits on the id's line (1px centers 16px on its ~17px);
     align-content keeps a one-line row centered in its 44px. */
  .leaf-row {
    flex-wrap: wrap;
    align-content: center;
    align-items: flex-start;
  }
  .leaf-state {
    margin-top: 1px;
  }
}

/* Touch tier (tokens.css): the row and its actions are 44px targets on
   touch, so leaf rows grow instead of the buttons overhanging them. */
@media (pointer: coarse) {
  .leaf-line {
    min-height: 44px;
    padding-block: 0;
  }
  .leaf-row {
    align-self: stretch;
    margin-block: 0;
  }
  .leaf-actions {
    margin: 0;
    gap: 0;
    min-width: 88px;
  }
}

.info-pop,
.petition-pop {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  width: 280px;
}
.info-title {
  font: var(--text-body-strong);
  color: var(--base-ink);
}
.info-desc {
  font: var(--text-small);
  color: var(--base-ink-2);
  margin: 0;
}
.info-bar {
  height: 5px;
  border-radius: var(--radius-full);
  background: var(--base-line);
  overflow: hidden;
}
/* :deep(): BaseProgress's own indicator, a grandchild from here. */
:deep(.info-bar-fill) {
  display: block;
  height: 100%;
}
:deep(.info-bar-fill.tone-ok) {
  background: var(--base-progress);
}
:deep(.info-bar-fill.tone-mid) {
  background: var(--base-progress);
}
:deep(.info-bar-fill.tone-low) {
  background: var(--base-ink-3);
}
.info-label {
  font: var(--text-small);
  color: var(--base-ink-3);
}
.info-courses {
  font: var(--text-id-small);
  color: var(--base-ink-2);
}
.info-sat {
  display: flex;
  flex-direction: column;
  gap: var(--space-05);
}

.manual-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.manual-row .base-number-field {
  width: 64px;
}
.manual-of {
  font: var(--text-small);
  color: var(--base-ink-3);
  flex: 1;
}

.choose-use {
  font: var(--text-micro);
  color: var(--base-ink-3);
  margin-left: var(--space-1);
}
.petition-courses {
  display: flex;
  flex-direction: column;
  gap: var(--space-05);
  max-height: 180px;
  overflow-y: auto;
}
/* Past max-height, flex squeezed rows below their text and a wrapped
   row overlapped the one above. */
.petition-courses .petition-course {
  flex-shrink: 0;
  align-items: flex-start;
}
.petition-course {
  font: var(--text-small);
  padding: 0 var(--space-1);
  border-radius: var(--radius-xs);
}
.petition-course:hover {
  background: var(--base-surface-2);
}
.petition-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  border-top: 1px solid var(--base-line);
  padding-top: var(--space-2);
}
.petition-ignore {
  font: var(--text-small);
  color: var(--base-ink-2);
  flex: 1;
}
</style>
