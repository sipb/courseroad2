<template>
  <BaseSheet v-model="isOpen" label="Closest majors and minors" width="620px">
    <div class="fit" data-cy="degreeFit">
      <header class="fit-head">
        <div class="fit-title-block">
          <h2 class="fit-title">Closest majors and minors</h2>
          <p class="fit-sub">
            Every major and minor, ranked by how much of it this road already
            satisfies. Majors and minors are ranked separately.
          </p>
        </div>
      </header>

      <div class="fit-bar">
        <template v-if="fit.scanning">
          <BaseProgress
            class="scan-track"
            fill-class="scan-fill"
            :value="fit.percentDone"
            :get-value-label="(v) => `Checking majors and minors, ${v}% done`"
          />
          <span class="scan-note">
            Checking {{ fit.completed }} of {{ fit.total }}
          </span>
          <BaseButton size="sm" variant="ghost" @click="fit.cancel()">
            Stop
          </BaseButton>
        </template>
        <template v-else-if="fit.status === 'ready'">
          <span class="scan-note">
            {{ summary }}
            <template v-if="fit.stale">
              Your road changed since this ran.
            </template>
          </span>
          <BaseButton size="sm" variant="subtle" @click="fit.scan(true)">
            {{ fit.stale ? "Check again" : "Refresh" }}
          </BaseButton>
        </template>
        <template v-else-if="fit.status === 'error'">
          <span class="scan-note scan-error" role="alert">{{ fit.error }}</span>
          <BaseButton size="sm" variant="primary" @click="fit.scan(true)">
            Try again
          </BaseButton>
        </template>
      </div>

      <div class="fit-body">
        <div v-if="fit.status === 'idle' && !fit.scanning" class="fit-idle">
          <p>
            This checks the road against
            <template v-if="programCount">
              all {{ programCount }} majors and minors.
            </template>
            <template v-else>every major and minor.</template>
            It takes a few seconds.
          </p>
          <BaseButton variant="primary" @click="fit.scan()">
            Check this road
          </BaseButton>
        </div>

        <template v-else>
          <!-- Majors and minors are separate rankings, so they are
                   separate tabs rather than one scroll. Reka's Tabs owns
                   the roving tabindex, arrow/Home/End keys, and all the
                   id/aria-controls/aria-labelledby wiring. -->
          <BaseTabsRoot
            v-if="anyRanked"
            v-model="tab"
            class="fit-tabs-wrap"
            :unmount-on-hide="false"
          >
            <BaseTabsList class="fit-tabs" aria-label="Majors or minors">
              <BaseTabsTrigger
                v-for="option in TABS"
                :key="option"
                class="fit-tab"
                :value="option"
                :data-cy="`degreeFitTab-${option}`"
              >
                {{ option === "majors" ? "Majors" : "Minors" }}
                <span class="tab-count">{{ groups[option].length }}</span>
              </BaseTabsTrigger>
            </BaseTabsList>

            <BaseTabsContent
              v-for="option in TABS"
              :key="option"
              class="fit-section"
              :value="option"
            >
              <!-- One cardinal Add per list: the row under the pointer or
                   focus, else the top row not yet on the road. -->
              <FitRow
                v-for="(row, i) in visible(groups[option], option)"
                :key="row.key"
                :fit="row"
                :rank="i + 1"
                :primary="(activeRow ?? restingRow(option)) === row.key"
                @pointerenter="activeRow = row.key"
                @pointerleave="activeRow = undefined"
                @focusin="activeRow = row.key"
                @focusout="activeRow = undefined"
                @preview="preview(row.key)"
                @add="add(row.key)"
              />
              <p v-if="!groups[option].length" class="fit-section-note">
                No {{ option }} were ranked.
              </p>
              <BaseButton
                v-if="groups[option].length > shown[option]"
                size="sm"
                class="fit-more"
                @click="shown[option] += PAGE"
              >
                Show {{ remainingCount(groups[option], option) }} more
              </BaseButton>
            </BaseTabsContent>
          </BaseTabsRoot>

          <!-- Below the tabs, not inside one: these span both types, and
                   a program the scan could not measure is an unanswered
                   question rather than a zero. -->
          <section v-if="groups.unranked.length" class="fit-section">
            <h3 class="fit-section-head">No progress reported</h3>
            <p class="fit-section-note">
              These don't report a percentage, so they aren't ranked.
            </p>
            <div
              v-for="row in groups.unranked"
              :key="row.key"
              class="fit-plain"
            >
              <span class="plain-title">{{ row.title }}</span>
              <BaseButton size="sm" variant="ghost" @click="preview(row.key)">
                What if?
              </BaseButton>
            </div>
          </section>

          <section v-if="groups.failed.length" class="fit-section">
            <h3 class="fit-section-head">Could not be checked</h3>
            <div v-for="row in groups.failed" :key="row.key" class="fit-plain">
              <span class="plain-title">{{ row.title }}</span>
              <span class="plain-error">{{ row.error }}</span>
            </div>
          </section>

          <p v-if="fit.status === 'ready' && !anyResults" class="fit-empty">
            No results came back. Try again.
          </p>
        </template>
      </div>
    </div>
  </BaseSheet>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import {
  BaseTabsContent,
  BaseTabsList,
  BaseTabsRoot,
  BaseTabsTrigger,
} from "../../design/components/BaseTabs";
import { announce } from "../../design/announce";
import BaseButton from "../../design/components/BaseButton.vue";
import BaseProgress from "../../design/components/BaseProgress.vue";
import BaseSheet from "../../design/components/BaseSheet.vue";
import FitRow from "./FitRow.vue";
import type { ProgramFit } from "../../lib/degreeFit";
import { scannablePrograms } from "../../lib/degreeFit";
import { useAuditStore } from "../../stores/audit";
import { useCourseDataStore } from "../../stores/courseData";
import { useDegreeFitStore } from "../../stores/degreeFit";

const isOpen = defineModel<boolean>({ required: true });

const store = useCourseDataStore();
const auditStore = useAuditStore();
const fit = useDegreeFitStore();

/** How many rows each ranked group reveals at a time. */
const PAGE = 10;
const TABS = ["majors", "minors"] as const;
type Tab = (typeof TABS)[number];

const shown = reactive({ majors: PAGE, minors: PAGE });
const tab = ref<Tab>("majors");

const groups = computed(() => fit.groups);
const anyRanked = computed(
  () => groups.value.majors.length > 0 || groups.value.minors.length > 0,
);
const programCount = computed(
  () => scannablePrograms(auditStore.reqList).length,
);
const anyResults = computed(
  () =>
    groups.value.majors.length > 0 ||
    groups.value.minors.length > 0 ||
    groups.value.unranked.length > 0 ||
    groups.value.failed.length > 0,
);

/**
 * What the scan established. Programs it could not measure are counted,
 * so a partial answer never reads as complete.
 */
const summary = computed(() => {
  const ranked = fit.rankedCount;
  const missed = groups.value.unranked.length + groups.value.failed.length;
  if (missed === 0) {
    return `${ranked} majors and minors checked.`;
  }
  return `${ranked} of ${ranked + missed} ranked. ${missed} could not be checked.`;
});

// The scan runs for seconds behind a progress bar; say when it lands.
watch(
  () => fit.status,
  (status, previous) => {
    if (status === previous) {
      return;
    }
    // An error is read out by its own role="alert" line.
    if (status === "ready") {
      announce(`Check finished. ${summary.value}`);
    }
  },
);

function visible(rows: ProgramFit[], group: Tab): ProgramFit[] {
  return rows.slice(0, shown[group]);
}

const activeRow = ref<string>();
function restingRow(group: Tab): string | undefined {
  return groups.value[group].find((row) => !row.onRoad)?.key;
}

function remainingCount(rows: ProgramFit[], group: Tab): number {
  return rows.length - shown[group];
}

watch(
  () => isOpen.value,
  (open) => {
    if (open) {
      shown.majors = PAGE;
      shown.minors = PAGE;
      tab.value = "majors";
    } else {
      // A scan the student walked away from should stop asking FireRoad.
      fit.cancel();
    }
  },
);

function preview(key: string) {
  void auditStore.startPreview(key);
  close();
}

function add(key: string) {
  store.addReq(key);
  close();
}

function close() {
  isOpen.value = false;
}
</script>

<style scoped>
.fit {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.fit-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-4) var(--space-5);
  border-bottom: 1px solid var(--base-line);
}
.fit-title {
  font: var(--text-title);
  margin: 0;
}
.fit-sub {
  font: var(--text-small);
  color: var(--base-ink-3);
  margin: var(--space-1) 0 0;
  max-width: 46ch;
}

.fit-bar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: 34px;
  padding: var(--space-2) var(--space-5);
  border-bottom: 1px solid var(--base-line);
}
.fit-bar:empty {
  display: none;
}
.scan-track {
  flex: 1;
  height: 4px;
  border-radius: var(--radius-full);
  background: var(--base-surface-sunken);
  overflow: hidden;
}
/* :deep(): BaseProgress's own indicator, a grandchild from here. */
:deep(.scan-fill) {
  display: block;
  height: 100%;
  background: var(--base-ink-3);
  transition: width var(--motion-quick) var(--ease-out);
}
.scan-note {
  font: var(--text-small);
  color: var(--base-ink-3);
}
.scan-error {
  color: var(--base-danger);
}

.fit-body {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-4) var(--space-5) var(--space-5);
}
.fit-idle {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-3);
}
.fit-idle p {
  font: var(--text-body);
  color: var(--base-ink-2);
  margin: 0;
  max-width: 48ch;
}

/* Majors/Minors is a mode, so it uses the header's segmented-control
   recipe. */
.fit-tabs {
  display: inline-flex;
  align-items: center;
  gap: var(--space-05);
  background: var(--base-surface-sunken);
  border-radius: var(--radius-sm);
  padding: var(--space-05);
  margin-bottom: var(--space-3);
}
.fit-tab {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font: var(--text-small);
  font-weight: 500;
  color: var(--base-ink-2);
  background: transparent;
  border: none;
  border-radius: var(--radius-xs);
  height: 24px;
  padding: 0 var(--space-3);
  cursor: pointer;
  transition:
    background-color var(--motion-quick) var(--ease-out),
    color var(--motion-quick) var(--ease-out),
    box-shadow var(--motion-quick) var(--ease-out);
}
.fit-tab:hover {
  color: var(--base-ink);
}
.fit-tab[data-state="active"] {
  background: var(--base-surface);
  color: var(--base-ink);
  font-weight: 600;
  box-shadow: inset 0 0 0 1px var(--base-line);
}
.tab-count {
  font: var(--text-micro);
  color: var(--base-ink-3);
}
.fit-tab[data-state="active"] .tab-count {
  color: var(--base-ink-2);
}
/* The panel is focusable for the tabs pattern; it should not draw a ring
   on mouse focus, only on keyboard. */
.fit-section:focus {
  outline: none;
}
.fit-section:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
  border-radius: var(--radius-md);
}
.fit-tab:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
}

.fit-section-head {
  font: var(--text-small);
  color: var(--base-ink-3);
  margin: 0 0 var(--space-2);
}
.fit-section-note {
  font: var(--text-small);
  color: var(--base-ink-3);
  margin: 0 0 var(--space-2);
}

.fit-plain {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--base-line);
}
.plain-title {
  flex: 1;
  font: var(--text-body);
  color: var(--base-ink-2);
}
.plain-error {
  font: var(--text-small);
  color: var(--base-ink-3);
}
.fit-empty {
  font: var(--text-body);
  color: var(--base-ink-3);
}

.fit-more {
  width: 100%;
  margin-top: var(--space-2);
}
</style>
