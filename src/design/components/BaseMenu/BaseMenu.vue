<template>
  <DropdownMenuRoot v-model:open="open" :modal="false">
    <DropdownMenuTrigger as-child>
      <slot name="trigger" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        class="base-popover menu base-menu"
        :align="align"
        :side-offset="6"
        :collision-padding="8"
        loop
        v-bind="$attrs"
        @escape-key-down="onEscapeKeyDown"
      >
        <slot />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<script setup lang="ts">
/**
 * An action menu on Reka UI's DropdownMenu; the trigger slot takes one
 * element. Not modal: that would hide the page from assistive tech while
 * leaving it focusable. Escape closes one layer and is marked consumed for
 * window listeners, as in BasePopover.
 */
import "../popover.css";
import "../rows.css";
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from "reka-ui";

defineOptions({ inheritAttrs: false });

const { align = "start" } = defineProps<{
  align?: "start" | "end";
}>();

const open = defineModel<boolean>({ required: true });

function onEscapeKeyDown(event: KeyboardEvent) {
  if (event.defaultPrevented) {
    return;
  }
  event.preventDefault();
  open.value = false;
}
</script>

<style>
/* Not scoped: the content is teleported. The panel itself is
   .base-popover.menu, from popover.css, so menus and popovers share one
   surface. */
.base-menu {
  transform-origin: var(--reka-dropdown-menu-content-transform-origin);
}
/* Items are .base-row (rows.css); a destructive one takes the danger tint. */
.base-menu-item.danger[data-highlighted] {
  background: var(--base-danger-tint);
  color: var(--base-danger);
}
</style>
