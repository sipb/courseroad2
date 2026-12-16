<template>
  <aside
    ref="panelEl"
    class="progress-panel"
    aria-label="Degree progress"
    :class="{
      'panel-right': store.panelSide === 'right',
      'is-mobile': isMobile,
      'pane-hidden': isMobile && mobileView === 'plan',
      'is-collapsed': railShown,
    }"
  >
    <!-- Folded on desktop: a rail that reopens the panel. A class detail
         lives in the panel, so opening one unfolds it until it closes. -->
    <button
      v-if="railShown"
      type="button"
      class="panel-rail"
      aria-label="Show progress"
      :aria-expanded="false"
      @click="toggleFold(false)"
    >
      <BaseIcon :name="panelIcon" :size="16" />
      <span class="rail-label" aria-hidden="true">Progress</span>
    </button>
    <!-- v-show, not v-if: folding keeps the tree's expanded branches. -->
    <!-- The stack holds the audit and the detail that covers it; the
         footer stays outside so it is never covered. -->
    <div v-show="!railShown" class="panel-stack">
      <!-- inert needs Chrome 102, Safari 15.5, Firefox 112. Older browsers
           ignore it: the covered rows stay reachable by Tab, and nothing
           changes visually. Below 860px the detail is a sheet, so the
           audit is never inert there. -->
      <AuditPanel
        v-if="activeRoad !== '' && activeRoad in roads"
        :inert="detailOpen && !isMobile"
        data-cy="audit"
      />
      <!-- One mount at a time (aside or sheet) so ClassDetail's window
           keydown listener never registers twice. Crossing 860px remounts
           the detail and loses its scroll position. -->
      <ClassDetail v-if="detailOpen && !isMobile" class="panel-detail" />
    </div>
    <div
      v-show="!railShown"
      class="progress-foot"
      data-cy="unofficialWarning"
    >
      <span class="foot-line">
        Unofficial tool. Confirm with the
        <BaseLink href="https://student.mit.edu/cgi-bin/shrwsdau.sh" external
          >official audit</BaseLink
        >
      </span>
      <BasePopover
        v-model="footLinksOpen"
        align="end"
        placement="top"
        label="More links"
      >
        <template #anchor="{ triggerProps }">
          <BaseButton
            variant="quiet"
            size="sm"
            v-bind="triggerProps"
            @click="footLinksOpen = !footLinksOpen"
          >
            More links
          </BaseButton>
        </template>
        <div class="foot-links" @click.stop>
          <BaseLink
            href="https://student.mit.edu/catalog/index.cgi"
            tone="quiet"
            external
            >Subject listing</BaseLink
          >
          <BaseLink
            href="https://catalog.mit.edu/degree-charts/"
            tone="quiet"
            external
            >Degree charts</BaseLink
          >
          <BaseLink
            href="https://fireroad.mit.edu/requirements/"
            tone="quiet"
            external
            >Requirement wrong? Request an edit</BaseLink
          >
          <BaseLink href="mailto:courseroad@mit.edu" tone="quiet"
            >courseroad@mit.edu</BaseLink
          >
        </div>
      </BasePopover>
      <BaseTooltip v-if="!isMobile" text="Hide progress">
        <BaseButton
          variant="ghost"
          size="xs"
          icon-only
          class="panel-hide"
          aria-label="Hide progress"
          :aria-expanded="true"
          @click="toggleFold(true)"
        >
          <BaseIcon :name="panelIcon" :size="14" />
        </BaseButton>
      </BaseTooltip>
    </div>
  </aside>

  <div
    class="shell-main"
    :class="{
      'is-mobile': isMobile,
      'pane-hidden': isMobile && mobileView === 'progress',
    }"
  >
    <main id="canvasScroll" class="canvas" tabindex="-1" aria-label="Road">
      <!-- The glyph field sizes to the plan, not the viewport, so it
           scrolls with the cards instead of sitting still behind them. -->
      <div class="canvas-sheet">
        <CanvasGlyphs />
        <div v-if="subjectsError" class="catalog-error" role="alert">
          <div>
            <strong>The subject catalog didn't load.</strong>
            <span>Check your connection and try again.</span>
          </div>
          <BaseButton variant="primary" size="sm" @click="refetchSubjects()">
            Try again
          </BaseButton>
        </div>
        <div v-else-if="offline" class="offline-note" role="status">
          <BaseIcon name="offline" :size="14" />
          You're offline. Your changes are kept in this tab until you're back
          online.
        </div>
        <div v-else-if="roadLoading" class="road-loading" role="status">
          <span class="road-loading-spinner" aria-hidden="true" />
          Loading this road...
        </div>
        <div v-else-if="catalogLoading" class="road-loading" role="status">
          <span class="road-loading-spinner" aria-hidden="true" />
          Loading the subject catalog...
        </div>

        <!-- On a first run the canvas asks for the year first; adding
             subjects is the step after. -->
        <div
          v-if="
            showEmptyState && !subjectsError && !catalogLoading && !choosingYear
          "
          class="empty-state"
        >
          <h2 class="empty-title">Add your first subject</h2>
          <!-- On a phone the panel is the Progress tab, not a side. -->
          <p class="empty-copy">
            Search for a subject and place it in a term.<template
              v-if="!hasPrograms"
            >
              Add a major or minor
              {{
                isMobile
                  ? "under Progress"
                  : railShown
                    ? `under Progress on the ${panelSide}`
                    : `on the ${panelSide}`
              }}
              to see what's left.</template
            >
          </p>
          <div class="empty-actions">
            <BaseButton variant="primary" @click.stop="focusSearch">
              Add subjects
            </BaseButton>
          </div>
        </div>

        <RoadCanvas
          v-if="activeRoad !== '' && activeRoad in roads && !roadLoading"
          :key="activeRoad"
          :selected-subjects="roads[activeRoad].contents.selectedSubjects"
          :road-i-d="activeRoad"
          @change-year="changeYear"
        />
      </div>
    </main>
  </div>

  <!-- Below 860px the detail is a bottom sheet over the whole shell, so a
       palette result is visible from either pane. -->
  <DetailSheet v-if="isMobile && detailOpen" @close="closeDetail">
    <ClassDetail @show-plan="mobileView = 'plan'" />
  </DetailSheet>
  <MobileNav
    v-if="isMobile"
    :active="mobileView"
    @navigate="mobileView = $event"
    @search="focusSearch"
  />
</template>

<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";

import AuditPanel from "../../../components/audit/AuditPanel.vue";
import ClassDetail from "../../../components/detail/ClassDetail.vue";
import DetailSheet from "../../../components/detail/DetailSheet.vue";
import MobileNav from "../../../components/shell/MobileNav.vue";
import CanvasGlyphs from "../../../components/canvas/CanvasGlyphs.vue";
import RoadCanvas from "../../../components/canvas/RoadCanvas.vue";
import BaseButton from "../../../design/components/BaseButton.vue";
import BaseLink from "../../../design/components/BaseLink.vue";
import BaseIcon from "../../../design/components/BaseIcon.vue";
import BasePopover from "../../../design/components/BasePopover.vue";
import BaseTooltip from "../../../design/components/BaseTooltip.vue";
import { useIsMobile } from "../../../composables/useIsMobile";
import { useCatalogState, useSubjectsQuery } from "../../../queries/catalog";
import { flatten } from "../../../lib/types";
import {
  clearAuditOrigin,
  returnToAuditOrigin,
} from "../../../stores/auditFocus";
import { choosingYear } from "../../../stores/onboarding";
import { requestPalette } from "../../../stores/palette";
import { useAuthStore } from "../../../stores/auth";
import {
  panelCollapsed,
  setPanelCollapsed,
} from "../../../stores/panelCollapsed";
import { useCourseDataStore } from "../../../stores/courseData";

definePage({
  meta: { mode: "plan", mainId: "canvasScroll" },
});

const store = useCourseDataStore();
const auth = useAuthStore();
const isMobile = useIsMobile();
const subjectsQuery = useSubjectsQuery();
const { error: subjectsError, refetch: refetchSubjects } = subjectsQuery;
const { loading: catalogLoading } = useCatalogState(subjectsQuery);

const footLinksOpen = ref(false);
/** Which pane shows below 860px; MobileNav switches it. */
const mobileView = ref<"plan" | "progress">("plan");

// Store reads in the template go through these: vue-tsc 3.3 loses its
// `.value` assertion for a plain const deep in a template (TS2339).
const panelSide = computed(() => store.panelSide);
function changeYear(year: number) {
  auth.changeSemester(year);
}
function closeDetail() {
  store.clearClassInfoStack();
}

const roads = computed(() => store.roads);
const activeRoad = computed(() => store.activeRoad);
const detailOpen = computed(() => store.classInfoStack.length > 0);
/** Phones show the panel as its own pane, so the fold is desktop only. */
const railShown = computed(
  () => panelCollapsed.value && !isMobile.value && !detailOpen.value,
);
/* Each toggle removes the button that was pressed, so focus moves to
   the one that replaces it instead of falling back to the page. */
const panelEl = useTemplateRef<HTMLElement>("panelEl");
function toggleFold(collapsed: boolean) {
  setPanelCollapsed(collapsed);
  void nextTick(() => {
    panelEl.value
      ?.querySelector<HTMLElement>(collapsed ? ".panel-rail" : ".panel-hide")
      ?.focus();
  });
}
// A program added while folded (from the palette) would change nothing
// visible, so the panel unfolds to show it.
watch(
  () => [
    activeRoad.value,
    roads.value[activeRoad.value]?.contents.coursesOfStudy.length ?? 0,
  ] as const,
  ([road, count], [prevRoad, prevCount]) => {
    if (road === prevRoad && count > prevCount && panelCollapsed.value) {
      setPanelCollapsed(false);
    }
  },
);
const panelIcon = computed(() =>
  panelSide.value === "right" ? "panelRight" : "panelLeft",
);
// True while the active road is a blank placeholder awaiting its first
// fetch (see auth.retrieveRoad), so it reads as loading rather than empty.
const roadLoading = computed(() =>
  store.unretrieved.includes(activeRoad.value),
);
const hasPrograms = computed(() =>
  (roads.value[activeRoad.value]?.contents.coursesOfStudy ?? []).some(
    (key) => key !== "girs",
  ),
);
const showEmptyState = computed(() => {
  if (roadLoading.value) {
    return false;
  }
  const road = store.roads[store.activeRoad];
  if (road === undefined) {
    return false;
  }
  return flatten(road.contents.selectedSubjects).length === 0;
});

/* Detail over the audit */
watch(detailOpen, (open) => {
  if (!open) {
    // after the patch that clears inert, or the control cannot take focus
    void nextTick(returnToAuditOrigin);
  }
});
// Arming placement shows the Plan pane and closes the detail. Keyed on the
// arming, so a detail opened while placement waits still returns focus.
watch(
  () => store.addingFromCard,
  (adding) => {
    if (adding) {
      mobileView.value = "plan";
      store.clearClassInfoStack();
      clearAuditOrigin();
    }
  },
);
// Leaving the page unmounts the audit; drop the control rather than hold
// it detached.
onBeforeUnmount(clearAuditOrigin);

/* Network */
const offline = ref(!navigator.onLine);
function onOnline() {
  offline.value = false;
}
function onOffline() {
  offline.value = true;
}
onMounted(() => {
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
});
onBeforeUnmount(() => {
  window.removeEventListener("online", onOnline);
  window.removeEventListener("offline", onOffline);
});

function focusSearch() {
  requestPalette({});
}
</script>

<style scoped>
.progress-panel {
  width: var(--side-panel-width);
  flex-shrink: 0;
  background: var(--base-surface);
  border-right: 1px solid var(--base-line);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
/* Folded: a full-height strip, one target, so the panel reopens from
   anywhere along its edge. */
.progress-panel.is-collapsed {
  width: 40px;
}
.panel-rail {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) 0;
  border: none;
  background: none;
  color: var(--base-ink-2);
  font: var(--text-small);
  cursor: pointer;
}
.panel-rail:hover {
  background: var(--base-surface-2);
  color: var(--base-ink);
}
.panel-rail:active {
  background: var(--base-control-active);
}
.panel-rail:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring-inset);
}
.rail-label {
  writing-mode: vertical-rl;
}
.progress-panel:not(.panel-right) .rail-label {
  transform: rotate(180deg);
}

/* Settings' panel-side choice: DOM order stays panel-then-main (the
   default, left-side layout); "right" just reorders and re-sides the
   border. */
.progress-panel.panel-right {
  order: 1;
  border-right: none;
  border-left: 1px solid var(--base-line);
}

.panel-stack {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

/* The detail covers the audit rather than displacing it, so the tree
   keeps its scroll, its expanded branches and the row that was clicked.
   inert takes the covered rows out of the tab order. */
.progress-panel .panel-detail {
  position: absolute;
  inset: 0;
  z-index: 2;
  background: var(--base-surface);
  animation: detail-enter var(--motion-standard) var(--ease-out);
}
@keyframes detail-enter {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .progress-panel .panel-detail {
    animation: none;
  }
}

/* The disclaimer wraps rather than clip its link; the other links live
   behind More links. */
.progress-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  font: var(--text-small);
  color: var(--base-ink-3);
  padding: var(--space-2) var(--space-4);
  border-top: 1px solid var(--base-line);
}
.foot-line {
  min-width: 0;
}
.foot-links {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  font: var(--text-small);
  color: var(--base-ink-2);
}

.shell-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* Focusable only as the skip link's target; not a control, so no ring. */
.canvas:focus {
  outline: none;
}
.canvas {
  flex: 1;
  overflow-y: auto;
  /* The padding is named so the glyph field can stretch back across it
     (see CanvasGlyphs.vue); keep the two declarations together. */
  --canvas-pad-top: var(--space-4);
  --canvas-pad-x: var(--space-5);
  --canvas-pad-bottom: var(--space-16);
  padding: var(--canvas-pad-top) var(--canvas-pad-x) var(--canvas-pad-bottom);
}
/* Holds the plan and the glyph field. The field is absolute against this
   sheet, so it spans the whole plan. */
.canvas-sheet {
  position: relative;
  min-height: 100%;
  /* Contain child margins: the empty state's top margin collapsed through
     the sheet and shifted it down. */
  display: flow-root;
}
.canvas-sheet > *:not(.glyph-field) {
  position: relative;
  z-index: 1;
}

.empty-state {
  /* Wide enough to hold the instruction on one line (it measures 467px). */
  max-width: 480px;
  margin: var(--space-5) auto var(--space-5);
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
}
.empty-title {
  font: var(--text-display);
  letter-spacing: var(--tracking-tight);
  margin: 0;
}
.empty-copy {
  font: var(--text-body);
  color: var(--base-ink-2);
  margin: 0;
}
.empty-actions {
  display: flex;
  gap: var(--space-3);
  margin-top: var(--space-2);
}

.catalog-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  max-width: 1080px;
  margin: 0 auto var(--space-3);
  background: var(--base-danger-tint);
  border: 1px solid var(--base-danger);
  border-radius: var(--radius-md);
  padding: var(--space-3) var(--space-4);
}
.catalog-error strong {
  font: var(--text-body-strong);
  color: var(--base-ink);
  display: block;
}
.catalog-error span {
  font: var(--text-small);
  color: var(--base-ink-2);
}
.offline-note,
.road-loading {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  max-width: 1080px;
  margin: 0 auto var(--space-3);
  font: var(--text-small);
  color: var(--base-ink-2);
  background: var(--base-surface-2);
  border: 1px solid var(--base-line);
  border-radius: var(--radius-md);
  padding: var(--space-2) var(--space-4);
}
.road-loading-spinner {
  width: 12px;
  height: 12px;
  flex-shrink: 0;
  border-radius: var(--radius-full);
  border: 2px solid transparent;
  border-top-color: currentColor;
  animation: road-loading-spin 800ms linear infinite;
}
@keyframes road-loading-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .road-loading-spinner {
    animation: none;
    border-color: currentColor;
  }
}

@media (max-width: 859px) {
  .shell-main.is-mobile,
  .progress-panel.is-mobile {
    width: 100%;
    height: auto;
    flex: 1;
    min-height: 0;
    border-right: none;
    border-left: none;
  }
  .shell-main.is-mobile .canvas {
    --canvas-pad-top: var(--space-3);
    --canvas-pad-x: var(--space-3);
    --canvas-pad-bottom: calc(
      var(--mobile-nav-height) + env(safe-area-inset-bottom, 0px) +
        var(--space-4)
    );
    padding: var(--canvas-pad-top) var(--canvas-pad-x) var(--canvas-pad-bottom);
  }
  .progress-panel.is-mobile {
    padding-bottom: calc(
      var(--mobile-nav-height) + env(safe-area-inset-bottom, 0px)
    );
  }
  /* One pane at a time; MobileNav switches. */
  .pane-hidden {
    display: none;
  }
}
</style>
