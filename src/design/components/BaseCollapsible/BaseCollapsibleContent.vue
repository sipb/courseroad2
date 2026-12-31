<template>
  <CollapsibleContent class="base-collapsible-content">
    <slot />
  </CollapsibleContent>
</template>

<script setup lang="ts">
/** What a BaseCollapsibleRoot shows and hides; mounted only while open. */
import { CollapsibleContent } from "reka-ui";
</script>

<style>
/* Reka waits for the closing animation before unmounting. The clip lives
   in the keyframes so focus rings aren't cut off at rest. */
.base-collapsible-content[data-state="open"] {
  animation: base-collapsible-open var(--motion-standard) var(--ease-out);
}
.base-collapsible-content[data-state="closed"] {
  animation: base-collapsible-close var(--motion-quick) var(--ease-in);
}
@keyframes base-collapsible-open {
  from {
    height: 0;
    opacity: 0;
    overflow: hidden;
  }
  to {
    height: var(--reka-collapsible-content-height);
    opacity: 1;
    overflow: hidden;
  }
}
@keyframes base-collapsible-close {
  from {
    height: var(--reka-collapsible-content-height);
    opacity: 1;
    overflow: hidden;
  }
  to {
    height: 0;
    opacity: 0;
    overflow: hidden;
  }
}
</style>
