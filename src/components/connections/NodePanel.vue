<template>
  <aside
    ref="panelEl"
    class="node-panel"
    :class="{
      'panel-right': courseData.panelSide === 'right',
      'is-collapsed': railShown,
    }"
    aria-label="Connections"
  >
    <button
      v-if="railShown"
      type="button"
      class="panel-rail"
      aria-label="Show connections"
      :aria-expanded="false"
      @click="toggleFold(false)"
    >
      <BaseIcon :name="panelIcon" :size="16" />
      <span class="rail-label" aria-hidden="true">Connections</span>
    </button>
    <!-- v-show, not v-if: folding keeps the list's scroll position. -->
    <div v-show="!railShown" class="panel-stack">
      <!-- inline "add to a term"; discovery never leaves the graph -->
      <TermPicker v-if="store.placementRequest" />

      <div v-if="subject" class="panel-head">
        <div class="panel-ident" :style="{ '--dept-color': color }">
          <div class="head-id-row">
            <h2 class="head-id" data-cy="connectionSelectedId">
              {{ subject.subject_id }}
            </h2>
            <BaseButton
              variant="ghost"
              size="xs"
              icon-only
              class="head-close"
              aria-label="Clear selection"
              @click="store.select(undefined)"
            >
              <BaseIcon name="close" :size="13" />
            </BaseButton>
          </div>
          <p class="head-title">{{ subject.title }}</p>
        </div>
        <p v-if="headFacts.length" class="head-facts meta-list">
          <span
            v-for="fact in headFacts"
            :key="fact.text"
            :class="{ 'fact-warn': fact.warn }"
            >{{ fact.text }}</span
          >
        </p>
        <div v-if="headMissing.length" class="head-missing">
          <span class="missing-label">Needs</span>
          <BaseChip
            v-for="id in headMissing"
            :key="id"
            interactive
            mono
            :title="`Show ${id} on the graph`"
            @click="store.revealMissingPrereq(subject.subject_id, id)"
          >
            {{ id }}
          </BaseChip>
          <span v-if="headMissingApproximate" class="missing-more">+ more</span>
        </div>
        <p v-if="subject.description" class="head-desc">
          {{ subject.description }}
        </p>
        <p v-if="headMetaParts.length" class="head-meta meta-list">
          <span v-for="part in headMetaParts" :key="part">{{ part }}</span>
        </p>
        <div class="head-actions">
          <BaseButton
            v-if="isOnRoad"
            size="sm"
            variant="primary"
            title="Open it on your road"
            @click="emit('open', subject.subject_id)"
          >
            Go to it
          </BaseButton>
          <template v-else>
            <BaseButton
              size="sm"
              variant="primary"
              @click="emit('add', subject.subject_id)"
            >
              Add to road
            </BaseButton>
            <BaseButton size="sm" @click="emit('open', subject.subject_id)">
              Open
            </BaseButton>
          </template>
          <BaseButton size="sm" :title="expandTitle" @click="toggleExpand">
            {{ expandLabel }}
          </BaseButton>
          <BaseButton
            v-if="isExpanded && hasMore"
            size="sm"
            title="Hide the subjects this one revealed"
            @click="store.collapse(store.selectedId!)"
          >
            Collapse
          </BaseButton>
          <BaseButton
            size="sm"
            :title="pinTitle"
            @click="store.togglePin(subject.subject_id)"
          >
            {{ isPinned ? "Unpin" : "Pin" }}
          </BaseButton>
          <BaseButton
            size="sm"
            variant="danger"
            title="Remove from graph"
            @click="store.remove(subject.subject_id)"
          >
            Remove
          </BaseButton>
        </div>
      </div>

      <div v-else class="panel-empty-head">
        <h2 class="panel-empty-title">Connections</h2>
        <p class="panel-empty-copy">
          Select a subject on the graph to list its connections here, ranked,
          with the reason for each.
        </p>
      </div>

      <!-- with nothing selected, the anchors are the way in -->
      <div v-if="!subject && anchors.length" class="panel-body">
        <div class="panel-section">
          Starting subjects
          <span class="section-count">{{ anchors.length }}</span>
        </div>
        <ul class="neighbor-list">
          <li v-for="a in anchors" :key="a.id">
            <button
              class="anchor-row"
              :style="{ '--dept-color': a.color }"
              @click="store.focusNode(a.id)"
            >
              <span class="neighbor-bar" aria-hidden="true" />
              <span class="neighbor-text">
                <span class="neighbor-id">{{ a.id }}</span>
                <span class="neighbor-title">{{ a.subject.title }}</span>
              </span>
            </button>
          </li>
        </ul>
      </div>

      <!-- ranked neighbors -->
      <div v-if="subject" class="panel-body">
        <div class="panel-section">
          Connections
          <span v-if="neighbors.length" class="section-count">{{
            neighbors.length
          }}</span>
        </div>

        <p v-if="!neighbors.length" class="panel-note">
          No connections to show.
        </p>

        <ul v-else class="neighbor-list">
          <li v-for="n in neighbors" :key="n.id">
            <div
              class="neighbor"
              :class="{
                stale: !n.offered,
                hovered: store.hoverId === n.id,
              }"
              @mouseenter="store.hover(n.id, 'panel')"
              @mouseleave="store.hover(undefined, 'panel')"
            >
              <div class="neighbor-row">
                <button
                  class="neighbor-main"
                  :data-cy="`connectionNeighbor_${n.id.replace('.', '_')}`"
                  :title="
                    n.onCanvas ? `Select ${n.id}` : `Show ${n.id} on the graph`
                  "
                  @click="store.focusNeighbor(store.selectedId!, n.id)"
                >
                  <span
                    class="neighbor-bar"
                    :style="courseColorStyle(n.subject)"
                  />
                  <span class="neighbor-text">
                    <span class="neighbor-id-row">
                      <span class="neighbor-id">{{ n.id }}</span>
                      <span
                        v-if="n.crossing"
                        class="cross-flag"
                        title="Connects a different department"
                        >Cross-dept.</span
                      >
                      <span
                        v-if="n.onCanvas"
                        class="oncanvas-flag"
                        title="On the graph"
                        ><span class="sr-only">, on the graph</span></span
                      >
                    </span>
                    <span class="neighbor-title">{{ n.subject.title }}</span>
                    <span class="neighbor-reason">{{ n.reason }}</span>
                    <span v-if="n.reasons.length > 1" class="sr-only">
                      Also:
                      {{
                        n.reasons
                          .slice(1)
                          .map((r) => r.label)
                          .join("; ")
                      }}.</span
                    >
                    <span class="neighbor-meta meta-list">
                      <span v-if="n.rating"
                        >rated {{ n.rating.toFixed(1) }}/7</span
                      >
                      <span v-if="n.hours">{{ Math.round(n.hours) }} h/wk</span>
                      <span v-if="n.status">{{
                        n.status === "taken" ? "Taken" : "Planned"
                      }}</span>
                      <span v-if="readyText(n)">{{ readyText(n) }}</span>
                      <span v-if="n.requirementBadge">{{
                        n.requirementBadge
                      }}</span>
                      <span v-if="!n.offered">not offered</span>
                    </span>
                  </span>
                </button>
                <div class="neighbor-actions">
                  <BaseButton
                    variant="ghost"
                    size="xs"
                    icon-only
                    title="Add to a term"
                    :aria-label="`Add ${n.id} to a term`"
                    @click="emit('add', n.id)"
                  >
                    <BaseIcon name="plus" :size="13" />
                  </BaseButton>
                </div>
              </div>
              <div
                v-if="n.readiness?.kind === 'missing'"
                class="neighbor-missing"
              >
                <span class="missing-label">Needs</span>
                <BaseChip
                  v-for="id in n.readiness.missing.slice(0, 4)"
                  :key="id"
                  interactive
                  mono
                  :title="`Show ${id} on the graph`"
                  @click="store.revealMissingPrereq(n.id, id)"
                >
                  {{ id }}
                </BaseChip>
                <span
                  v-if="
                    n.readiness.missing.length > 4 || n.readiness.approximate
                  "
                  class="missing-more"
                  >+ more</span
                >
              </div>
            </div>
          </li>
        </ul>
      </div>
    </div>
    <div v-if="foldable && !railShown" class="panel-foot">
      <BaseTooltip text="Hide connections">
        <BaseButton
          variant="ghost"
          size="xs"
          icon-only
          class="panel-hide"
          aria-label="Hide connections"
          :aria-expanded="true"
          @click="toggleFold(true)"
        >
          <BaseIcon :name="panelIcon" :size="14" />
        </BaseButton>
      </BaseTooltip>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import BaseButton from "../../design/components/BaseButton.vue";
import BaseChip from "../../design/components/BaseChip.vue";
import BaseIcon from "../../design/components/BaseIcon.vue";
import BaseTooltip from "../../design/components/BaseTooltip.vue";
import TermPicker from "./TermPicker.vue";
import { usePanelFoldFocus } from "../../composables/usePanelFoldFocus";
import "../../design/components/rail.css";
import { courseColor, courseColorStyle } from "../../lib/colors";
import { useConnectionsStore, type NodeView } from "../../stores/connections";
import { useCourseDataStore } from "../../stores/courseData";
import type { RankedNeighbor } from "../../lib/connections/rank";
import { panelCollapsed, setPanelCollapsed } from "../../stores/panelCollapsed";

const props = defineProps<{ foldable: boolean }>();

const emit = defineEmits<{
  (e: "open", id: string): void;
  (e: "add", id: string): void;
}>();

const store = useConnectionsStore();
const courseData = useCourseDataStore();

/** Below 860px the panel is a sheet, so no fold. A selection or a pending
    placement holds it open, like a class detail on the plan. */
const railShown = computed(
  () =>
    props.foldable &&
    panelCollapsed.value &&
    store.selectedId === undefined &&
    store.placementRequest === undefined,
);
const panelIcon = computed(() =>
  courseData.panelSide === "right" ? "panelRight" : "panelLeft",
);
const panelEl = useTemplateRef<HTMLElement>("panelEl");
usePanelFoldFocus(panelEl, railShown);
function toggleFold(collapsed: boolean) {
  // What holds the panel open has to go too, or Hide changes nothing.
  if (collapsed) {
    store.cancelPlacement();
    store.select(undefined);
  }
  setPanelCollapsed(collapsed);
}

const subject = computed(() => store.selectedSubject);
const neighbors = computed<RankedNeighbor[]>(() => store.rankedNeighbors);
const color = computed(() =>
  subject.value ? courseColor(subject.value) : "var(--base-line)",
);

const selectedNode = computed<NodeView | undefined>(() =>
  store.nodes.find((n) => n.id === store.selectedId),
);

/** The exploration's roots, listed when nothing is selected. */
const anchors = computed<NodeView[]>(() =>
  store.nodes.filter((n) => n.anchor).sort((a, b) => (a.id < b.id ? -1 : 1)),
);
const isExpanded = computed(() => selectedNode.value?.expanded ?? false);
const hasMore = computed(() => selectedNode.value?.hasMore ?? false);
const isPinned = computed(() => selectedNode.value?.pinned ?? false);
const isOnRoad = computed(() => selectedNode.value?.status !== undefined);

const expandLabel = computed(() => {
  if (!isExpanded.value) {
    return "Expand";
  }
  return hasMore.value ? "Show more" : "Collapse";
});
const expandTitle = computed(() =>
  isExpanded.value && !hasMore.value
    ? "Collapse connections"
    : "Expand connections",
);
const pinTitle = computed(() => (isPinned.value ? "Unpin" : "Pin in place"));

/**
 * Status renders as one fact line, like the meta line below it. Warn ink
 * marks offering doubt; the rest stays neutral.
 */
interface Fact {
  text: string;
  warn?: boolean;
}
const selectedReadiness = computed(() =>
  subject.value === undefined ? undefined : store.readinessFor(subject.value),
);

const headFacts = computed<Fact[]>(() => {
  const node = selectedNode.value;
  const out: Fact[] = [];
  // road membership is conveyed by status; a seeded anchor that isn't on the
  // road is the exploration's starting point.
  if (node?.status) {
    out.push({ text: node.status === "taken" ? "Taken" : "Planned" });
  } else if (node?.anchor) {
    out.push({ text: "Starting subject" });
  }
  const readiness = selectedReadiness.value;
  if (readiness !== undefined) {
    const text = store.readinessLabel(readiness);
    if (text !== undefined) {
      out.push({ text });
    }
  }
  if (node?.requirementBadge) {
    out.push({ text: node.requirementBadge });
  }
  if (node && !node.offered) {
    out.push({ text: "No longer offered", warn: true });
  }
  return out;
});

/** The selected subject's own unmet prerequisites, each one click away. */
const headMissing = computed<string[]>(() => {
  const readiness = selectedReadiness.value;
  return readiness?.kind === "missing" ? readiness.missing.slice(0, 6) : [];
});
const headMissingApproximate = computed(() => {
  const readiness = selectedReadiness.value;
  return (
    readiness?.kind === "missing" &&
    (readiness.approximate || readiness.missing.length > 6)
  );
});

/** "12 units", a star rating, "~15h/wk", "Fall, Spring" for the selected
 *  subject, dot-joined by the template. */
const headMetaParts = computed(() => {
  const s = subject.value;
  if (s === undefined) {
    return [];
  }
  const parts: string[] = [];
  if (s.total_units) {
    parts.push(`${s.total_units} units`);
  }
  if (s.rating) {
    parts.push(`rated ${s.rating.toFixed(1)}/7`);
  }
  const hours = (s.in_class_hours ?? 0) + (s.out_of_class_hours ?? 0);
  if (hours > 0) {
    parts.push(`~${Math.round(hours)} h/wk`);
  }
  const terms = [
    s.offered_fall ? "Fall" : undefined,
    s.offered_IAP ? "IAP" : undefined,
    s.offered_spring ? "Spring" : undefined,
  ].filter((t) => t !== undefined);
  if (terms.length > 0) {
    parts.push(terms.join(", "));
  }
  return parts;
});

/** Meta-line copy for a row's readiness (missing gets its own chips row). */
function readyText(n: RankedNeighbor): string | undefined {
  if (n.readiness === undefined || n.readiness.kind === "missing") {
    return undefined;
  }
  return store.readinessLabel(n.readiness);
}

function toggleExpand() {
  const id = store.selectedId;
  if (id === undefined) {
    return;
  }
  if (!isExpanded.value || hasMore.value) {
    store.expand(id);
  } else {
    store.collapse(id);
  }
}
</script>

<style scoped>
.node-panel {
  /* DOM order is canvas-then-panel (see pages/explore); this puts
     it first visually. */
  order: -1;
  width: var(--side-panel-width);
  flex-shrink: 0;
  height: 100%;
  background: var(--base-surface);
  border-right: 1px solid var(--base-line);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.node-panel.panel-right {
  order: 1;
  border-right: none;
  border-left: 1px solid var(--base-line);
}
.panel-stack {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
/* Folded: a full-height strip, one target, matching the plan's rail. */
.node-panel.is-collapsed {
  width: var(--panel-rail-width);
}
/* Hide sits bottom right, where the plan's does. */
.panel-foot {
  display: flex;
  justify-content: flex-end;
  padding: var(--space-2) var(--space-4);
  border-top: 1px solid var(--base-line);
}
/* On small screens the panel rides over the canvas as a sheet; the page
   only renders it while a selection or a pending placement gives it work. */
@media (max-width: 859px) {
  .node-panel {
    position: absolute;
    left: 0;
    right: 0;
    bottom: calc(var(--mobile-nav-height) + env(safe-area-inset-bottom, 0px));
    top: auto;
    width: 100%;
    height: auto;
    max-height: min(60dvh, 520px);
    border-right: none;
    border-left: none;
    border-top: 1px solid var(--base-line);
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    box-shadow: var(--shadow-3);
  }
}

.panel-head {
  padding: 0 var(--space-4) var(--space-3);
  border-bottom: 1px solid var(--base-line);
}
/* Solid department color header; only the id and title live in it. */
.panel-ident {
  background: var(--dept-color);
  border-radius: var(--radius-md);
  padding: var(--space-3) var(--space-4);
  margin: var(--space-4) 0 var(--space-3);
}
/* On the department color: parent-prefixed to outrank BaseButton's ghost. */
.head-id-row .head-close {
  color: var(--dept-on-2);
}
.head-id-row .head-close:hover:not(:disabled) {
  background: color-mix(in srgb, var(--dept-on) 16%, transparent);
  color: var(--dept-on);
}
.head-id-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.head-id {
  font: var(--text-title);
  margin: 0;
  color: var(--dept-on);
}
.head-title {
  font: var(--text-body);
  color: var(--dept-on-2);
  margin: var(--space-05) 0 0;
}
.head-facts {
  font: var(--text-small);
  color: var(--base-ink-2);
  margin: var(--space-2) 0 0;
}
.fact-warn {
  color: var(--base-warn);
}
.head-missing {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  margin-top: var(--space-2);
}
.head-desc {
  font: var(--text-small);
  color: var(--base-ink-2);
  margin: var(--space-2) 0 0;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.head-meta {
  font: var(--text-micro);
  color: var(--base-ink-3);
  margin: var(--space-1) 0 0;
}

/* an unmet prerequisite is the next hop of the exploration */
.missing-label {
  font: var(--text-micro);
  color: var(--base-ink-3);
}
.missing-more {
  font: var(--text-micro);
  color: var(--base-ink-3);
}
.head-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.panel-empty-head {
  padding: var(--space-5) var(--space-4);
}
.panel-empty-title {
  font: var(--text-heading);
  margin: 0 0 var(--space-2);
}
.panel-empty-copy {
  font: var(--text-small);
  color: var(--base-ink-3);
  margin: 0;
}

.panel-body {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-2) var(--space-2) var(--space-8);
}
.panel-section {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font: var(--text-small);
  color: var(--base-ink-3);
  /* matches the rows' inset, aligning with their rails */
  padding: var(--space-3) var(--space-2) var(--space-2);
}
.section-count {
  color: var(--base-ink-2);
}
.panel-note {
  font: var(--text-small);
  color: var(--base-ink-3);
  padding: var(--space-2);
}

.neighbor-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.neighbor {
  display: flex;
  flex-direction: column;
  border-radius: var(--radius-sm);
  transition: background-color var(--motion-quick) var(--ease-out);
}
.neighbor-row {
  display: flex;
  align-items: stretch;
}
.neighbor:hover,
.neighbor.hovered {
  background: var(--base-surface-2);
}
.neighbor.stale {
  opacity: 0.7;
}
.neighbor-main {
  flex: 1;
  min-width: 0;
  display: flex;
  gap: var(--space-2);
  text-align: left;
  background: transparent;
  border: none;
  padding: var(--space-2) var(--space-2);
  cursor: pointer;
}
/* rails rest mixed toward the hairline; the row's hover restores full
   chroma (the shared --dept-rest recipe) */
.neighbor-bar {
  width: 4px;
  border-radius: var(--radius-full);
  flex-shrink: 0;
  background: color-mix(
    in srgb,
    var(--dept-color, var(--base-line-strong)) var(--dept-rest-mix),
    var(--base-line-strong)
  );
  transition: background-color var(--motion-quick) var(--ease-out);
}
.neighbor:hover .neighbor-bar,
.neighbor.hovered .neighbor-bar,
.anchor-row:hover .neighbor-bar,
.anchor-row:focus-visible .neighbor-bar {
  background: var(--dept-color, var(--base-line-strong));
}

.anchor-row {
  display: flex;
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-2);
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  cursor: pointer;
  text-align: left;
  transition: background-color var(--motion-quick) var(--ease-out);
}
.anchor-row:hover {
  background: var(--base-surface-2);
}
.anchor-row:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
}
.neighbor-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.neighbor-id-row {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}
.neighbor-id {
  font: var(--text-id-small);
  color: var(--base-ink);
  font-weight: 550;
}
/* a crossing is information; warn stays reserved for staleness */
.cross-flag {
  font: var(--text-micro);
  color: var(--base-info);
}
.oncanvas-flag {
  width: 6px;
  height: 6px;
  border-radius: var(--radius-full);
  background: var(--base-ink-3);
  flex-shrink: 0;
}
.neighbor-title {
  font: var(--text-small);
  color: var(--base-ink-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.neighbor-reason {
  font: var(--text-micro);
  color: var(--base-ink-2);
  margin-top: 1px;
}
.neighbor-meta {
  font: var(--text-micro);
  color: var(--base-ink-3);
}
.neighbor-missing {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  padding: 0 var(--space-2) var(--space-2)
    calc(var(--space-2) + 4px + var(--space-2));
}
.neighbor-actions {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--space-05);
  padding-right: var(--space-1);
}
</style>
