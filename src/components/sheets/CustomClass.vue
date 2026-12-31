<template>
  <BaseSheet v-model="dialog" label="Custom subject" width="480px">
    <div class="cc-sheet">
      <header class="cc-head">
        <h2 class="cc-title">
          {{ editing !== undefined ? "Edit" : "New" }} custom subject
        </h2>
      </header>

      <div class="cc-body">
        <p class="cc-hint">
          This can be any subject that isn't in the catalog, such as
          cross-registered subjects at Harvard or Wellesley. It counts toward
          your units and hours like any other subject.
        </p>

        <BaseInput
          v-model="form.shortTitle"
          label="Short code"
          placeholder="UROP"
          :error="shortError"
          :invalid="shortError !== undefined && touched"
        />
        <BaseInput
          v-model="form.fullTitle"
          label="Title"
          placeholder="Research in the Soft Robotics lab"
          :error="fullError"
          :invalid="fullError !== undefined && touched"
        />

        <!-- Real values, not placeholders: a placeholder number read as a
             default but submitted as zero, so an untouched form saved an
             activity that counted nothing. -->
        <div class="cc-numbers">
          <BaseNumberField v-model="form.units" label="Units" :min="0" />
          <BaseNumberField
            v-model="form.inClassHours"
            label="In-class h/wk"
            :min="0"
          />
          <BaseNumberField
            v-model="form.outOfClassHours"
            label="Out-of-class h/wk"
            :min="0"
          />
        </div>

        <span id="ccColorLabel" class="cc-label">Color</span>
        <BaseColorSwatchPickerRoot
          v-model="pickerColor"
          class="cc-colors"
          aria-labelledby="ccColorLabel"
        >
          <BaseColorSwatchPickerItem
            :value="DEFAULT_COLOR_VALUE"
            :color="defaultSwatchColor"
            class="cc-swatch default"
            fill-class="cc-swatch-fill"
            check-class="cc-swatch-check"
          >
            <BaseIcon name="check" :size="14" />
          </BaseColorSwatchPickerItem>
          <BaseColorSwatchPickerItem
            v-for="(hex, i) in SWATCH_HEXES"
            :key="hex"
            :value="hex"
            :style="{ '--dept-on': `var(--custom-color-${i}-on)` }"
            class="cc-swatch"
            fill-class="cc-swatch-fill"
            check-class="cc-swatch-check"
          >
            <BaseIcon name="check" :size="12" />
          </BaseColorSwatchPickerItem>
        </BaseColorSwatchPickerRoot>
      </div>

      <footer class="cc-foot">
        <BaseButton variant="ghost" @click="dialog = false">Cancel</BaseButton>
        <BaseButton variant="primary" @click="submit">
          {{ editing !== undefined ? "Save" : "Add" }} subject
        </BaseButton>
      </footer>
    </div>
  </BaseSheet>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import {
  BaseColorSwatchPickerItem,
  BaseColorSwatchPickerRoot,
} from "../../design/components/BaseColorSwatchPicker";
import BaseButton from "../../design/components/BaseButton.vue";
import BaseSheet from "../../design/components/BaseSheet.vue";
import BaseIcon from "../../design/components/BaseIcon.vue";
import BaseInput from "../../design/components/BaseInput.vue";
import BaseNumberField from "../../design/components/BaseNumberField.vue";
import {
  CUSTOM_COLOR_COUNT,
  courseColor,
  resolveCssColor,
} from "../../lib/colors";
import type { Subject } from "../../lib/types";
import { useCourseDataStore } from "../../stores/courseData";

const store = useCourseDataStore();

const dialog = ref(false);
const touched = ref(false);

const form = reactive({
  shortTitle: "",
  fullTitle: "",
  units: null as number | null,
  inClassHours: null as number | null,
  outOfClassHours: null as number | null,
  colorChosen: "default" as string,
});

// Index-matched to saved "@N" values. Reka names a swatch from its value,
// so values are hexes and pickerColor maps them back to "@N".
const SWATCH_HEXES = Array.from({ length: CUSTOM_COLOR_COUNT }, (_, i) =>
  resolveCssColor(`var(--custom-color-${i})`),
);
// What the activity gets without a preset: its department color, which
// changes with the theme.
const defaultSwatchColor = computed(() => {
  void store.isDarkMode;
  return resolveCssColor(courseColor({ subject_id: form.shortTitle ?? "" }));
});
// A picker value naming the item instead of coloring it: the "default"
// entry's fill isn't one of the 42 presets, so it can't double as one.
const DEFAULT_COLOR_VALUE = "Department color";
const pickerColor = computed<string>({
  get() {
    if (form.colorChosen === "default") {
      return DEFAULT_COLOR_VALUE;
    }
    const index = Number(form.colorChosen.slice(1));
    return SWATCH_HEXES[index] ?? DEFAULT_COLOR_VALUE;
  },
  set(hex) {
    const index = SWATCH_HEXES.indexOf(hex);
    form.colorChosen = index >= 0 ? `@${index}` : "default";
  },
});

const shortError = computed(() => {
  if (!form.shortTitle.trim()) return "A short code is required.";
  if (form.shortTitle.length > 8) return "Keep it to 8 characters.";
  return undefined;
});
const fullError = computed(() =>
  !form.fullTitle.trim() ? "A title is required." : undefined,
);

const editing = computed(() => store.customClassEditing);

watch(editing, (classEditing) => {
  if (classEditing === undefined) {
    return;
  }
  form.shortTitle = classEditing.subject_id ?? "";
  form.fullTitle = classEditing.title ?? "";
  form.units = classEditing.units ?? 0;
  form.inClassHours = classEditing.in_class_hours ?? 0;
  form.outOfClassHours = classEditing.out_of_class_hours ?? 0;
  form.colorChosen = classEditing.custom_color || "default";
  touched.value = false;
  dialog.value = true;
});

watch(dialog, (open) => {
  if (!open) {
    store.cancelEditCustomClass();
  }
});

function submit() {
  touched.value = true;
  if (shortError.value !== undefined || fullError.value !== undefined) {
    return;
  }
  let color: string | undefined = form.colorChosen;
  if (color === "default") {
    color = undefined;
  }
  const newClass = {
    subject_id: form.shortTitle,
    title: form.fullTitle,
    // BaseNumberField's own min="0" already clamps these; null only when
    // the field was emptied out, hence the fallback.
    total_units: form.units ?? 0,
    in_class_hours: form.inClassHours ?? 0,
    out_of_class_hours: form.outOfClassHours ?? 0,
    custom_color: color,
    public: false,
    offered_fall: true,
    offered_IAP: true,
    offered_spring: true,
    offered_summer: true,
  } as Subject;
  dialog.value = false;
  if (editing.value !== undefined) {
    store.finishEditCustomClass(newClass);
  } else {
    store.addFromCard(newClass);
  }
}

function openNewClass() {
  form.shortTitle = "";
  form.fullTitle = "";
  // Prefilled, so what the form shows is what submitting saves.
  form.units = 12;
  form.inClassHours = 0;
  form.outOfClassHours = 10;
  form.colorChosen = "default";
  touched.value = false;
  dialog.value = true;
}

defineExpose({ openNewClass });
</script>

<style scoped>
.cc-sheet {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.cc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-4) var(--space-5);
  border-bottom: 1px solid var(--base-line);
}
.cc-title {
  font: var(--text-title);
  margin: 0;
}
.cc-body {
  overflow-y: auto;
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.cc-hint {
  font: var(--text-small);
  color: var(--base-ink-2);
  margin: 0;
}
.cc-numbers {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: var(--space-2);
}
.cc-label {
  font: var(--text-small);
  color: var(--base-ink-3);
}
/* :deep(): ColorSwatchPickerRoot renders its ListboxRoot as-child onto a
   further-nested ListboxContent, a chain that (unlike a plain single-
   root child) doesn't carry this component's scope id along with it. */
:deep(.cc-colors) {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.cc-swatch {
  position: relative;
  width: 28px;
  height: 28px;
  border: 2px solid transparent;
  border-radius: var(--radius-sm);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  /* presets set their own --dept-on; the default swatch uses the theme's */
  color: var(--dept-on);
  padding: 0;
  overflow: hidden;
}
.cc-swatch:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
}
.cc-swatch.default {
  width: auto;
  padding: 0 var(--space-3);
  font: var(--text-small);
  font-weight: 600;
}
/* ColorSwatch is unstyled; the fill sits behind the check indicator and
   takes the item's own shape. :deep(): both are BaseColorSwatchPickerItem's
   own elements. */
:deep(.cc-swatch-fill) {
  position: absolute;
  inset: 0;
  background: var(--reka-color-swatch-color);
}
:deep(.cc-swatch-check) {
  position: relative;
  display: inline-flex;
}
.cc-swatch[data-state="checked"] {
  border-color: var(--base-ink);
  box-shadow: 0 0 0 2px var(--base-bg);
}
.cc-foot {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-5);
  border-top: 1px solid var(--base-line);
}
</style>
