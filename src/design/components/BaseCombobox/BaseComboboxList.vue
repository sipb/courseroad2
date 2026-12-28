<template>
  <ComboboxContent
    position="inline"
    :aria-label="label"
    @escape-key-down="(event: KeyboardEvent) => emit('escape', event)"
  >
    <ComboboxViewport class="base-combobox-viewport">
      <slot />
    </ComboboxViewport>
  </ComboboxContent>
</template>

<script setup lang="ts">
/**
 * The result list of a BaseComboboxRoot, in place rather than floating.
 * Escape reaches it before any dialog around it and emits "escape"; there
 * the caller closes that dialog and calls preventDefault.
 */
import { ComboboxContent, ComboboxViewport } from "reka-ui";

defineProps<{
  /** Accessible name of the list, e.g. "Results". */
  label: string;
}>();

const emit = defineEmits<{
  (e: "escape", event: KeyboardEvent): void;
}>();
</script>

<style>
/* Not scoped: Reka's viewport is a grandchild of the caller. It must be
   allowed to grow and scroll inside the caller's list. */
.base-combobox-viewport {
  flex: 1;
  min-height: 0;
  /* A swipe past either end stays in the list, not the page behind it. */
  overscroll-behavior: contain;
}
/* Bring the scrollbar back: Reka hides it, which in an always-open list
   hides that more is below. The attribute selector outranks Reka's rule. */
.base-combobox-viewport[data-reka-combobox-viewport] {
  scrollbar-width: thin;
  scrollbar-color: var(--base-line-strong) transparent;
}
.base-combobox-viewport[data-reka-combobox-viewport]::-webkit-scrollbar {
  display: block;
  width: 8px;
}
</style>
