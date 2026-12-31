<template>
  <ComboboxItem class="base-row is-ringed" :value="value" @select="onSelect">
    <slot />
  </ComboboxItem>
</template>

<script setup lang="ts">
/**
 * One option in a BaseComboboxList. Style [data-highlighted], which both
 * arrow keys and hover set. "select" fires for Enter and click alike (Reka
 * clicks the item on Enter), so a caller that cares tracks which came last.
 */
import "../rows.css";
import { ComboboxItem } from "reka-ui";

defineProps<{
  /** Unique, non-empty id of this item within the list. */
  value: string;
}>();

const emit = defineEmits<{
  (e: "select"): void;
}>();

function onSelect(event: Event) {
  // Nothing is held as the combobox value.
  event.preventDefault();
  emit("select");
}
</script>
