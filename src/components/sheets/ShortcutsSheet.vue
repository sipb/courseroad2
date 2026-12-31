<template>
  <BaseSheet v-model="isOpen" label="Keyboard shortcuts" width="520px">
    <div class="shortcuts">
      <h2 class="shortcuts-title">Keyboard shortcuts</h2>
      <section
        v-for="group in groups"
        :key="group.title"
        class="shortcut-group"
      >
        <h3 class="group-title">{{ group.title }}</h3>
        <p v-if="group.note" class="group-note">{{ group.note }}</p>
        <dl class="shortcut-list">
          <div v-for="row in group.rows" :key="row.action" class="shortcut-row">
            <dt class="shortcut-keys">
              <template v-for="(combo, i) in row.keys" :key="i">
                <span v-if="i > 0" class="shortcut-or">or</span>
                <BaseKbd :keys="combo" :joiner="joiner" />
              </template>
            </dt>
            <dd class="shortcut-action">{{ row.action }}</dd>
          </div>
        </dl>
      </section>
    </div>
  </BaseSheet>
</template>

<script setup lang="ts">
import BaseKbd from "../../design/components/BaseKbd.vue";
import BaseSheet from "../../design/components/BaseSheet.vue";
import { isMac, shortcutKeys } from "../../lib/platform";

const isOpen = defineModel<boolean>({ required: true });

const { joiner } = shortcutKeys("K");
const withMod = (key: string) => shortcutKeys(key).keys;

interface Row {
  keys: string[][];
  action: string;
}

const groups: { title: string; note?: string; rows: Row[] }[] = [
  {
    title: "Anywhere",
    rows: [
      { keys: [withMod("K")], action: "Add subjects" },
      { keys: [withMod("Z")], action: "Undo" },
      {
        keys: isMac()
          ? [shortcutKeys("Z", true).keys]
          : [withMod("Y"), shortcutKeys("Z", true).keys],
        action: "Redo",
      },
      { keys: [["Esc"]], action: "Close a sheet or cancel a move" },
    ],
  },
  {
    title: "A subject card",
    note: "With a card focused on your road.",
    rows: [
      { keys: [["Enter"]], action: "Open the subject" },
      { keys: [["Arrow keys"]], action: "Go to the next subject" },
      { keys: [["M"]], action: "Move it to another term" },
      { keys: [["N"]], action: "Add or edit its note" },
      { keys: [["Delete"], ["Backspace"]], action: "Remove it" },
    ],
  },
  {
    title: "Moving a subject",
    note: "After M on a card.",
    rows: [
      { keys: [["Arrow keys"]], action: "Choose a term" },
      { keys: [["Enter"]], action: "Place it there" },
    ],
  },
  {
    title: "Explore",
    note: "With a subject focused in the graph.",
    rows: [
      { keys: [["Enter"]], action: "Show or hide its connections" },
      { keys: [["O"]], action: "Open the subject" },
      { keys: [["A"]], action: "Add it to your road" },
      { keys: [["P"]], action: "Pin it" },
      { keys: [["C"]], action: "Collapse its connections" },
      { keys: [["Delete"], ["Backspace"]], action: "Remove it from the graph" },
    ],
  },
];
</script>

<style scoped>
/* Rows are subgrids, so one key column (capped at half) spans every group. */
.shortcuts {
  overflow-y: auto;
  padding: var(--space-6);
  color: var(--base-ink);
  display: grid;
  grid-template-columns: fit-content(50%) 1fr;
  column-gap: var(--space-3);
  align-content: start;
}
.shortcuts > *,
.shortcut-group > *,
.shortcut-list > * {
  grid-column: 1 / -1;
}
.shortcut-group,
.shortcut-list,
.shortcut-row {
  display: grid;
  grid-template-columns: subgrid;
}
.shortcuts-title {
  font: var(--text-display);
  margin: 0 0 var(--space-4);
}
.shortcut-group + .shortcut-group {
  margin-top: var(--space-5);
}
.group-title {
  font: var(--text-heading);
  margin: 0;
}
.group-note {
  font: var(--text-small);
  color: var(--base-ink-3);
  margin: var(--space-05) 0 0;
}
.shortcut-list {
  margin: var(--space-2) 0 0;
}
.shortcut-row {
  align-items: baseline;
  padding: var(--space-1) 0;
  border-bottom: 1px solid var(--base-line);
}
.shortcut-keys {
  grid-column: 1;
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-1);
}
.shortcut-or {
  font: var(--text-small);
  color: var(--base-ink-3);
}
.shortcut-action {
  grid-column: 2;
  margin: 0;
  font: var(--text-body);
  color: var(--base-ink-2);
}
</style>
