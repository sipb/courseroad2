<template>
  <BaseSheet v-model="isOpen" label="Settings" width="420px">
    <div class="settings-content">
      <h2 class="settings-title">Settings</h2>

      <div
        v-for="setting in settings"
        :key="setting.id"
        class="settings-section"
      >
        <span :id="`${setting.id}Label`" class="settings-label">
          {{ setting.label }}
        </span>
        <BaseRadioGroup
          class="option-list"
          :style="{ '--option-count': setting.options.length }"
          :model-value="setting.value"
          :disabled="setting.disabledHint !== undefined"
          :aria-labelledby="`${setting.id}Label`"
          :aria-describedby="`${setting.id}Hint`"
          @update:model-value="setting.set"
        >
          <BaseRadioGroupItem
            v-for="option in setting.options"
            :key="option.value"
            class="option-row"
            :choice="true"
            :value="option.value"
            :data-cy="`${setting.id}Option-${option.value}`"
          >
            <BaseIcon :name="option.icon" :size="16" />
            <span class="option-label">{{ option.label }}</span>
          </BaseRadioGroupItem>
        </BaseRadioGroup>
        <p :id="`${setting.id}Hint`" class="settings-hint">
          {{ setting.disabledHint ?? selectedDetail(setting) }}
        </p>
      </div>
    </div>
  </BaseSheet>
</template>

<script setup lang="ts">
import { computed } from "vue";
import BaseIcon, { type IconName } from "../../design/components/BaseIcon.vue";
import {
  BaseRadioGroup,
  BaseRadioGroupItem,
} from "../../design/components/BaseRadio";
import BaseSheet from "../../design/components/BaseSheet.vue";
import { useTheme } from "../../composables/useTheme";
import { useIsMobile } from "../../composables/useIsMobile";
import type {
  PanelSide,
  PrereqHighlight,
  RoadLayout,
  ThemeMode,
} from "../../lib/persistedStore";
import { useCourseDataStore } from "../../stores/courseData";

const isOpen = defineModel<boolean>({ required: true });

const store = useCourseDataStore();
const { setThemeMode } = useTheme();
const isMobile = useIsMobile();

interface Option {
  value: string;
  label: string;
  detail: string;
  icon: IconName;
}

interface Setting {
  /** Prefixes the label/hint ids and each option's data-cy. */
  id: string;
  label: string;
  value: string;
  set: (value: string) => void;
  options: Option[];
  /** Replaces the hint and disables the group. */
  disabledHint?: string;
}

function selectedDetail(setting: Setting): string {
  return setting.options.find((o) => o.value === setting.value)?.detail ?? "";
}

const settings = computed<Setting[]>(() => [
  {
    id: "roadLayout",
    label: "Plan layout",
    value: store.roadLayout,
    set: (value) => store.setRoadLayout(value as RoadLayout),
    options: [
      {
        value: "grid",
        label: "Year grid",
        detail: "Each year's terms side by side",
        icon: "columns",
      },
      {
        value: "classic",
        label: "Classic",
        detail: "One row per term, like the original CourseRoad",
        icon: "rows",
      },
    ],
  },
  {
    id: "theme",
    label: "Theme",
    value: store.themeMode,
    // useTheme persists the theme itself.
    set: (value) => setThemeMode(value as ThemeMode),
    options: [
      {
        value: "system",
        label: "System",
        detail: "Matches your device",
        icon: "monitor",
      },
      { value: "light", label: "Light", detail: "Always light", icon: "sun" },
      { value: "dark", label: "Dark", detail: "Always dark", icon: "moon" },
    ],
  },
  {
    id: "prereqHighlight",
    label: "Prerequisite highlight",
    value: store.prereqHighlight,
    set: (value) => store.setPrereqHighlight(value as PrereqHighlight),
    options: [
      {
        value: "hover",
        label: "On hover",
        detail:
          "Pointing at a subject lights up its prerequisites and what it unlocks",
        icon: "pointer",
      },
      {
        value: "open",
        label: "Selected",
        detail: "Only for the subject open in the detail panel",
        icon: "panelRight",
      },
      {
        value: "off",
        label: "Off",
        detail: "Subject details still list prerequisites and what they unlock",
        icon: "eyeOff",
      },
    ],
  },
  {
    id: "panelSide",
    label: "Progress & connections panel",
    value: store.panelSide,
    set: (value) => store.setPanelSide(value as PanelSide),
    disabledHint: isMobile.value
      ? "Not available on mobile: one pane shows at a time either way."
      : undefined,
    options: [
      {
        value: "left",
        label: "Left",
        detail: "Panel on the left, plan on the right",
        icon: "panelLeft",
      },
      {
        value: "right",
        label: "Right",
        detail: "Panel on the right, plan on the left",
        icon: "panelRight",
      },
    ],
  },
]);
</script>

<style scoped>
.settings-content {
  overflow-y: auto;
  padding: var(--space-6);
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  container: settings / inline-size;
}
@media (max-width: 859px) {
  .settings-content {
    padding: var(--space-4);
  }
}
.settings-title {
  font: var(--text-heading);
  color: var(--base-ink);
  margin: 0;
}
.settings-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.settings-label {
  font: var(--text-small);
  font-weight: 600;
  color: var(--base-ink-2);
}
.settings-hint {
  font: var(--text-small);
  color: var(--base-ink-3);
  margin: 0;
}
/* Each setting is a mode, so it reads as the same segmented control as
   the header's Plan/Explore: a sunken track, the checked option raised. */
.option-list {
  display: grid;
  grid-template-columns: repeat(var(--option-count), minmax(0, 1fr));
  gap: var(--space-05);
  padding: var(--space-05);
  background: var(--base-surface-sunken);
  border-radius: var(--radius-sm);
}
/* :deep(): BaseRadioGroupItem forwards this class to Reka's own item, a
   grandchild. Its surface and states come from the `choice` prop. */
:deep(.option-row) {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-width: 0;
  --choice-min-height: 36px;
  font: var(--text-small);
  font-weight: 500;
  padding: var(--space-2);
  background: transparent;
  border-color: transparent;
  border-radius: var(--radius-xs);
}
:deep(.option-row:hover) {
  border-color: transparent;
}
/* the control ring clears 3:1, so the choice doesn't rest on the fill */
:deep(.option-row[data-state="checked"]) {
  font-weight: 600;
  background: var(--base-surface);
  border-color: var(--base-line-control);
}
.option-label {
  min-width: 0;
  text-align: center;
}
/* Too narrow for icon and label side by side (three options need about
   360px): the icon stacks above, and a label wraps rather than clips. */
@container settings (max-width: 360px) {
  :deep(.option-row) {
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-2) var(--space-1);
  }
}
</style>
