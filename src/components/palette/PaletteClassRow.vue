<template>
  <!-- One class in the palette's results (search results, favorites).
       Listeners and attrs (pointerdown for dragging, data-cy) fall through
       to the item. Styled by CommandPalette's .palette rules. -->
  <BaseComboboxItem
    :value="value"
    class="palette-row class-row"
    @select="emit('select')"
  >
    <span class="row-dept" :style="courseColorStyle(subject)" />
    <span class="row-id">{{ subject.subject_id }}</span>
    <span class="row-main">
      <span class="row-title">{{ subject.title }}</span>
      <span class="row-sub meta-list">
        <span v-if="subject.old_id">was {{ subject.old_id }}</span>
        <span v-if="subject.total_units !== undefined"
          >{{ subject.total_units }} units</span
        >
        <span v-if="seasons">{{ seasons }}</span>
        <span v-if="subject.rating"
          >rated {{ subject.rating.toFixed(1) }}/7</span
        >
        <span v-if="hoursLabel"
          ><span aria-hidden="true">{{ hoursLabel }} h/wk</span
          ><span class="sr-only">{{ hoursLabel }} hours per week</span></span
        >
      </span>
    </span>
    <span v-if="highlighted" class="row-place meta-list" aria-hidden="true">
      <span><BaseKbd :keys="['Enter']" /> open</span>
      <span><BaseKbd :keys="['Tab']" /> place</span>
    </span>
  </BaseComboboxItem>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { BaseComboboxItem } from "../../design/components/BaseCombobox";
import BaseKbd from "../../design/components/BaseKbd.vue";
import { courseColorStyle } from "../../lib/colors";
import { subjectHoursLabel } from "../../lib/hours";
import { offeredSeasonNames } from "../../lib/offering";
import type { Subject } from "../../lib/types";

const props = defineProps<{
  subject: Subject;
  /** The combobox value: unique across the whole list. */
  value: string;
  /** Highlighted: shows the Enter / Tab hint. */
  highlighted: boolean;
}>();

const emit = defineEmits<{
  (e: "select"): void;
}>();

const seasons = computed(() => offeredSeasonNames(props.subject).join(", "));
const hoursLabel = computed(() => subjectHoursLabel(props.subject));
</script>
