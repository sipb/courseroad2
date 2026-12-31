<template>
  <a
    class="base-link"
    :class="`t-${tone}`"
    :href="href"
    :target="external ? '_blank' : undefined"
    :rel="external ? 'noopener' : undefined"
    ><slot /><BaseIcon
      v-if="external && !hideExternalMark"
      name="external"
      :size="11"
      class="base-link-mark"
  /></a>
</template>

<script setup lang="ts">
/**
 * A text link. "inline" is underlined, since color alone must not mark a
 * link in a sentence (WCAG 1.4.1); "quiet" is for links that stand alone.
 * external adds a mark that screen readers hear; hideExternalMark is for a
 * link whose aria-label already says it.
 */
import BaseIcon from "./BaseIcon.vue";

const {
  href = undefined,
  tone = "inline",
  external = false,
  hideExternalMark = false,
} = defineProps<{
  /** Unset (an unsafe URL filtered out) leaves a plain anchor. */
  href?: string;
  tone?: "inline" | "quiet";
  external?: boolean;
  hideExternalMark?: boolean;
}>();
</script>

<style scoped>
.base-link {
  border-radius: var(--radius-xs);
  text-underline-offset: 2px;
  transition: color var(--motion-quick) var(--ease-out);
}
.base-link:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
}
.base-link-mark {
  margin-left: 3px;
}

/* Ink, not cardinal: the underline marks the link, and cardinal stays
   for the current-term flag and the primary action. */
.t-inline {
  color: var(--base-ink);
  text-decoration: underline;
  text-decoration-color: var(--base-ink-3);
}
.t-inline:hover {
  color: var(--base-accent);
  text-decoration-color: currentColor;
  text-decoration-thickness: 2px;
}

.t-quiet {
  display: inline-flex;
  align-items: center;
  color: inherit;
  text-decoration: none;
}
/* Touch tier (tokens.css): a standalone link is a 44px target on
   touch. Inline links stay text-sized, as WCAG 2.5.8 allows. */
@media (pointer: coarse) {
  .t-quiet {
    min-height: 44px;
  }
}
.t-quiet:hover {
  color: var(--base-accent);
  text-decoration: underline;
}
</style>
