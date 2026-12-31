<template>
  <FieldRoot class="base-field" :invalid="invalid" :disabled="disabled">
    <FieldLabel v-if="label" class="base-field-label">{{ label }}</FieldLabel>
    <slot />
    <FieldError
      v-if="error"
      class="base-field-hint is-error"
      as="span"
      role="alert"
    >
      {{ error }}
    </FieldError>
    <FieldDescription
      v-if="hint && !(invalid && error)"
      class="base-field-hint"
      as="span"
    >
      {{ hint }}
    </FieldDescription>
  </FieldRoot>
</template>

<script setup lang="ts">
/** Caption, hint, and error for one control, wired by Reka's Field. */
import "./field.css";
import { FieldDescription, FieldError, FieldLabel, FieldRoot } from "reka-ui";

const {
  label = undefined,
  hint = undefined,
  error = undefined,
  invalid = false,
  disabled = false,
} = defineProps<{
  label?: string;
  hint?: string;
  /** Shown in place of the hint while `invalid`. */
  error?: string;
  invalid?: boolean;
  disabled?: boolean;
}>();
</script>

<style scoped>
.base-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}
.base-field-label {
  align-self: flex-start;
  font: var(--text-small);
  color: var(--base-ink-3);
}
.base-field-hint {
  font: var(--text-small);
  color: var(--base-ink-3);
}
.base-field-hint.is-error {
  color: var(--base-danger);
}
</style>
