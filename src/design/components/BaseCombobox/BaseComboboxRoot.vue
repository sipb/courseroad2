<template>
  <ComboboxRoot
    ref="root"
    :open="open"
    ignore-filter
    :reset-search-term-on-blur="false"
    :reset-search-term-on-select="false"
    @highlight="onHighlight"
  >
    <slot />
  </ComboboxRoot>
</template>

<script setup lang="ts">
/**
 * A search field with its results always showing, as in a command palette.
 * The caller filters the results, and no value is kept: choosing an item
 * is an action. Anything placed inside counts as part of the combobox, so
 * clicking it does not dismiss the list.
 */
import { useTemplateRef } from "vue";
import { ComboboxRoot } from "reka-ui";

const { open = true } = defineProps<{
  /** false while there is nothing to list, so the input reports the list
   *  closed and the listbox unmounts. */
  open?: boolean;
}>();

const emit = defineEmits<{
  /** The highlighted item's value, or undefined when nothing is. */
  (e: "highlight", value: string | undefined): void;
}>();

function onHighlight(payload: { value: unknown } | undefined) {
  emit(
    "highlight",
    typeof payload?.value === "string" ? payload.value : undefined,
  );
}

const root = useTemplateRef<{
  highlightFirstItem?: () => void;
  highlightItem?: (value: string) => void;
}>("root");

defineExpose({
  /** Highlight the first item: after the results change underneath. */
  highlightFirst: () => root.value?.highlightFirstItem?.(),
  /** Highlight the item with this value, scrolling it into view. */
  highlightItem: (value: string) => root.value?.highlightItem?.(value),
});
</script>
