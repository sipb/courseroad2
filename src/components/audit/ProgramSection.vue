<template>
  <BaseCollapsibleRoot
    v-model:open="open"
    as="section"
    class="program"
    :class="{
      'is-preview': preview,
      'just-completed': celebrating,
    }"
  >
    <header class="program-head" @click="toggleOpen">
      <h2 class="program-heading">
        <!-- The header toggles too; stop the trigger's click there. -->
        <BaseCollapsibleTrigger as-child>
          <button type="button" class="program-toggle" @click.stop>
            <!-- Complete carries a check, so a full ring never reads as a
                 near-full one; at 0% only the track shows. -->
            <span class="program-ring-wrap" aria-hidden="true">
              <svg
                class="program-ring"
                :class="{ celebrate: celebrating }"
                viewBox="0 0 36 36"
              >
                <circle class="ring-track" cx="18" cy="18" r="15.5" />
                <circle
                  v-if="ringLength > 0"
                  class="ring-fill"
                  :class="ringTone"
                  cx="18"
                  cy="18"
                  r="15.5"
                  :stroke-dasharray="`${ringLength} ${circumference}`"
                />
              </svg>
              <BaseIcon
                v-if="tree?.fulfilled"
                name="check"
                :size="15"
                class="ring-check"
              />
            </span>
            <span class="program-title-block">
              <span class="program-title">{{ title }}</span>
              <span v-if="subtitle" class="program-name">{{ subtitle }}</span>
              <span class="program-sub">
                <template v-if="preview">What if? (not saved)</template>
                <template v-else-if="tree?.fulfilled">Complete</template>
                <template v-else-if="percent !== null"
                  >{{ percent }}% complete</template
                >
                <template v-else-if="failed">Progress didn't load</template>
                <template v-else-if="tree === null"
                  >Loading progress...</template
                >
              </span>
            </span>
          </button>
        </BaseCollapsibleTrigger>
      </h2>
      <BaseButton
        v-if="failed"
        variant="quiet"
        size="sm"
        class="program-retry"
        data-cy="programRetryButton"
        :aria-label="`Retry loading ${title}`"
        @click.stop="retry"
      >
        Retry
      </BaseButton>
      <!-- Icon-only, like Remove beside it: a worded button held ~90px of
           the header even while hidden, and clipped the title in a
           narrow panel. -->
      <BaseTooltip
        v-if="!preview && tree"
        :text="anyCollapsed ? 'Expand all' : 'Collapse all'"
      >
        <BaseButton
          variant="ghost"
          size="xs"
          icon-only
          class="program-expandall"
          :aria-label="`${anyCollapsed ? 'Expand' : 'Collapse'} all of ${title}`"
          @click.stop="toggleAll"
        >
          <BaseIcon
            :name="anyCollapsed ? 'expandAll' : 'collapseAll'"
            :size="12"
          />
        </BaseButton>
      </BaseTooltip>
      <span v-if="preview" class="preview-actions">
        <BaseButton
          size="sm"
          variant="primary"
          :aria-label="`Keep ${title}`"
          @click.stop="auditStore.keepPreview()"
        >
          Keep
        </BaseButton>
        <BaseButton
          size="sm"
          variant="ghost"
          :aria-label="`Discard ${title}`"
          @click.stop="auditStore.clearPreview()"
        >
          Discard
        </BaseButton>
      </span>
      <BaseButton
        v-else
        variant="ghost"
        size="xs"
        icon-only
        class="program-remove"
        :aria-label="`Remove ${title}`"
        data-cy="removeProgramButton"
        @click.stop="emit('remove')"
      >
        <BaseIcon name="close" :size="12" />
      </BaseButton>
    </header>

    <BaseCollapsibleContent v-if="tree" class="program-body">
      <RequirementTreeNode
        v-for="(child, index) in tree.reqs ?? []"
        :key="child.uniqueKey ?? index"
        :node="child"
        :depth="0"
        :program-key="programKey"
        :department="department"
      />
      <BaseLink
        v-if="officialUrl"
        class="program-link"
        tone="quiet"
        :href="safeHref(officialUrl)"
        external
        >Official {{ title }} requirements</BaseLink
      >
    </BaseCollapsibleContent>
  </BaseCollapsibleRoot>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  BaseCollapsibleContent,
  BaseCollapsibleRoot,
  BaseCollapsibleTrigger,
} from "../../design/components/BaseCollapsible";
import BaseButton from "../../design/components/BaseButton.vue";
import BaseLink from "../../design/components/BaseLink.vue";
import BaseIcon from "../../design/components/BaseIcon.vue";
import BaseTooltip from "../../design/components/BaseTooltip.vue";
import RequirementTreeNode from "./RequirementTreeNode.vue";
import type { RequirementNode } from "../../lib/types";
import { dominantDepartment, programSubtitle } from "../../lib/audit";
import { safeHref } from "../../lib/courseLinks";
import { announce } from "../../design/announce";
import { prefersReducedMotion } from "../../design/tokens";
import { useAuditStore } from "../../stores/audit";

const props = defineProps<{
  programKey: string;
  tree: RequirementNode | null;
  preview?: boolean;
  startOpen?: boolean;
}>();

const emit = defineEmits<{
  (e: "remove"): void;
}>();

const auditStore = useAuditStore();

const title = computed(() => auditStore.programTitle(props.programKey));
/** For text-only electives directly under the program; see RequirementTreeNode. */
const department = computed(() =>
  props.tree === null ? undefined : dominantDepartment(props.tree),
);

const subtitle = computed(() =>
  programSubtitle(auditStore.reqList, props.programKey),
);

/** The program's official page: on its definition, not its progress tree. */
const officialUrl = computed(
  () => auditStore.programUrls[props.programKey] ?? undefined,
);

/* Expansion lives in the audit store so it survives the section
   unmounting, as on a road switch and back. A what-if preview gets its
   own suffix so it does not share the committed section's entry. */
const storeKey = computed(
  () => props.programKey + (props.preview === true ? "/preview" : ""),
);
const open = computed({
  get: () => auditStore.expanded[storeKey.value] ?? props.startOpen ?? true,
  set: (value) => auditStore.setNode(storeKey.value, value),
});

function toggleOpen() {
  open.value = !open.value;
}

/* Every branch under this program with its current open state. Leaves
   carry no expansion state and are skipped. */
const branchStates = computed<{ key: string; open: boolean }[]>(() => {
  const list: { key: string; open: boolean }[] = [];
  const walk = (node: RequirementNode) => {
    for (const child of node.reqs ?? []) {
      if (child.reqs !== undefined) {
        const key = props.programKey + "/" + (child["list-id"] ?? "");
        list.push({ key, open: auditStore.isNodeOpen(key) });
        walk(child);
      }
    }
  };
  if (props.tree !== null) {
    walk(props.tree);
  }
  return list;
});

/* The label reflects the state rather than counting toggles: any closed
   branch (or a closed program) reads as "Expand all". */
const anyCollapsed = computed(
  () => !open.value || branchStates.value.some((branch) => !branch.open),
);

function toggleAll() {
  const expand = anyCollapsed.value;
  if (expand && !open.value) {
    open.value = true;
  }
  auditStore.setNodes(
    branchStates.value.map((branch) => branch.key),
    expand,
  );
}

/* null when there is no percent to state: FireRoad's "N/A", or a value
   Number() cannot read, which would otherwise print "NaN%". */
const percent = computed(() => {
  const value = props.tree?.percent_fulfilled;
  if (value === undefined || value === "N/A") {
    return null;
  }
  const rounded = Math.round(Number(value));
  return Number.isFinite(rounded) ? rounded : null;
});

/* A program whose progress request failed and has no tree to show: a
   terminal state with a retry. */
const failed = computed(
  () =>
    !props.preview &&
    props.tree === null &&
    auditStore.failedPrograms[props.programKey] === true,
);

function retry() {
  auditStore.updateFulfillment(props.programKey);
}

const circumference = 2 * Math.PI * 15.5;
const ringLength = computed(() =>
  percent.value === null
    ? 0
    : (Math.min(100, percent.value) / 100) * circumference,
);
const ringTone = computed(() => {
  if (props.tree?.fulfilled) {
    return "tone-ok";
  }
  return (percent.value ?? 0) > 15 ? "tone-mid" : "tone-low";
});

/* When a program crosses into complete: a brief pulse on the ring and a
   screen-reader announcement. */
const celebrating = ref(false);
watch(
  () => props.tree?.fulfilled,
  (nowDone, wasDone) => {
    if (nowDone && wasDone === false && !props.preview) {
      announce(`${title.value} requirements complete`);
      if (!prefersReducedMotion()) {
        celebrating.value = true;
        setTimeout(() => {
          celebrating.value = false;
        }, 900);
      }
    }
  },
);
</script>

<style scoped>
.program {
  border: 1px solid var(--base-line);
  border-radius: var(--radius-md);
  background: var(--base-surface);
  margin-bottom: var(--space-3);
  overflow: visible;
}
.program.is-preview {
  border-style: dashed;
  border-color: var(--base-accent);
  background: var(--base-accent-tint);
}
.program.just-completed {
  animation: program-land var(--motion-deliberate) var(--ease-settle);
}
@keyframes program-land {
  0% {
    box-shadow: 0 0 0 0 var(--base-progress-tint);
  }
  40% {
    box-shadow: 0 0 0 4px var(--base-progress-tint);
    border-color: var(--base-progress);
  }
  100% {
    box-shadow: 0 0 0 0 transparent;
  }
}
.program-ring.celebrate {
  animation: ring-pop var(--motion-deliberate) var(--ease-settle);
}
@keyframes ring-pop {
  0% {
    transform: rotate(-90deg) scale(1);
  }
  45% {
    transform: rotate(-90deg) scale(1.18);
  }
  100% {
    transform: rotate(-90deg) scale(1);
  }
}
@media (prefers-reduced-motion: reduce) {
  .program.just-completed,
  .program-ring.celebrate {
    animation: none;
  }
}

.program-head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3);
  cursor: pointer;
  user-select: none;
}

.program-heading {
  flex: 1;
  min-width: 0;
  margin: 0;
  font: inherit;
}
.program-toggle {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  padding: 0;
  font: inherit;
  color: inherit;
  text-align: left;
  background: none;
  border: none;
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.program-toggle:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
}

.program-ring-wrap {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
}
.ring-check {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  color: var(--base-progress);
}
.program-ring {
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  transform: rotate(-90deg);
}
.ring-track {
  fill: none;
  stroke: var(--base-line-strong);
  stroke-width: 3.5;
}
.ring-fill {
  fill: none;
  stroke-width: 3.5;
  stroke-linecap: round;
  transition: stroke-dasharray var(--motion-deliberate) var(--ease-out);
}
.ring-fill.tone-ok {
  stroke: var(--base-progress);
}
.ring-fill.tone-mid {
  stroke: var(--base-progress);
}
.ring-fill.tone-low {
  stroke: var(--base-ink-3);
}

.program-title-block {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.program-title {
  /* the display face marks the tree's first level; branches stay 14 */
  font: var(--text-heading);
  color: var(--base-ink);
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}
/* Touch tier: the 44px header buttons take width from the title, so it
   gets a third line before it ellipses. */
@media (pointer: coarse) {
  .program-title {
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }
}
.program-name {
  font: var(--text-small);
  color: var(--base-ink-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.program-sub {
  font: var(--text-small);
  color: var(--base-ink-3);
  /* One line even with nothing to state (an N/A percent), so the header
     keeps its height as the tree arrives. The em value is --text-small's
     line-height, for browsers without lh. */
  min-height: 1.45em;
  min-height: 1lh;
}

.program-retry {
  flex-shrink: 0;
}

/* Revealed on header hover or focus. Parent-prefixed to outrank
   BaseButton's own transition. */
.program-head .program-expandall,
.program-head .program-remove {
  flex-shrink: 0;
  opacity: 0;
  transition: opacity var(--motion-quick) var(--ease-out);
}
.program-head:hover .program-expandall,
.program-head:focus-within .program-expandall,
.program-head:hover .program-remove,
.program-head:focus-within .program-remove {
  opacity: 1;
}
/* Touch: hiding these left a live hit target with nothing drawn in it.
   Show what is already tappable. */
@media (hover: none) {
  .program-head .program-expandall,
  .program-head .program-remove {
    opacity: 1;
  }
}

/* The expand toggle's tooltip wrapper is the flex item, not the button. */
.program-head :deep(.base-tooltip-anchor) {
  flex-shrink: 0;
}

.preview-actions {
  display: inline-flex;
  gap: var(--space-2);
  flex-shrink: 0;
}

.program-body {
  padding: 0 var(--space-2) var(--space-3);
}
.program-link {
  font: var(--text-small);
  color: var(--base-ink-3);
  padding: var(--space-2);
}
</style>
