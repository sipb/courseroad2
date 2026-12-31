<template>
  <Transition name="consent">
    <div
      v-if="visible"
      class="cookie-consent"
      role="region"
      aria-label="Cookies"
    >
      <template v-if="confirming">
        <p id="consentConfirm" class="consent-text">
          Opting out deletes the
          {{ savedRoads === 1 ? "road" : `${savedRoads} roads` }} saved in this
          browser. You can keep working until you close this tab.
        </p>
        <div class="consent-actions">
          <BaseButton
            ref="cancelEl"
            variant="primary"
            size="sm"
            aria-describedby="consentConfirm"
            @click="cancelOptOut"
          >
            Go back
          </BaseButton>
          <BaseButton
            variant="danger"
            size="sm"
            data-cy="confirmOptOut"
            @click="decline"
          >
            {{ savedRoads === 1 ? "Delete road" : "Delete roads" }} and opt out
          </BaseButton>
        </div>
      </template>
      <template v-else>
        <p class="consent-text">
          CourseRoad uses cookies and local storage to save your roads and keep
          you logged in. If you opt out, changes are lost when this tab closes.
        </p>
        <div class="consent-actions">
          <BaseButton
            variant="primary"
            size="sm"
            data-cy="acceptCookies"
            @click="accept"
          >
            OK
          </BaseButton>
          <BaseButton
            ref="optOutEl"
            variant="ghost"
            size="sm"
            data-cy="optOutCookies"
            @click="optOut"
            >Opt out</BaseButton
          >
        </div>
      </template>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from "vue";
import BaseButton from "../../design/components/BaseButton.vue";
import { STORAGE_KEYS, readValue } from "../../lib/appStorage";
import { useAuthStore } from "../../stores/auth";
import { useCourseDataStore } from "../../stores/courseData";

const store = useCourseDataStore();
const auth = useAuthStore();

// "true" = accepted, "optout" = declined. Either answer keeps the banner
// dismissed across sessions; the opt-out marker is the one entry kept so
// the question is not re-asked.
const answer = readValue<string>(STORAGE_KEYS.consent);

const dismissed = ref(answer === "true" || answer === "optout");

if (answer === "true") {
  store.allowCookies();
} else if (answer === "optout") {
  store.disallowCookies();
}

const visible = computed(() => !dismissed.value);

// Only the click flushes saves: the stored-answer path above runs before the
// roads are restored and would overwrite them with the empty default.
function accept() {
  dismissed.value = true;
  auth.grantStorageConsent();
}

/** Roads kept only in this browser, counted when Opt out is clicked. */
const savedRoads = ref(0);
const confirming = ref(false);
const cancelEl = useTemplateRef<{ $el: HTMLElement }>("cancelEl");
const optOutEl = useTemplateRef<{ $el: HTMLElement }>("optOutEl");

function optOut() {
  savedRoads.value = Object.keys(
    readValue<Record<string, unknown>>(STORAGE_KEYS.newRoads) ?? {},
  ).length;
  if (savedRoads.value === 0) {
    decline();
    return;
  }
  confirming.value = true;
  // The clicked button is gone; focus goes to the safe choice.
  void nextTick(() => cancelEl.value?.$el.focus());
}

function cancelOptOut() {
  confirming.value = false;
  void nextTick(() => optOutEl.value?.$el.focus());
}

function decline() {
  dismissed.value = true;
  auth.declineStorage();
}
</script>

<style scoped>
.cookie-consent {
  position: fixed;
  bottom: var(--space-4);
  right: var(--space-4);
  z-index: 90;
  width: 340px;
  max-width: calc(100vw - 32px);
  background: var(--base-surface);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-3);
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
/* Clears the phone bottom nav (shown at the same breakpoint) instead of
   sitting on its labels. */
@media (max-width: 859px) {
  .cookie-consent {
    bottom: calc(
      var(--mobile-nav-height) + env(safe-area-inset-bottom, 0px) +
        var(--space-3)
    );
    right: var(--space-3);
    max-width: calc(100vw - 2 * var(--space-3));
  }
}
.consent-text {
  font: var(--text-small);
  color: var(--base-ink-2);
  margin: 0;
}
.consent-actions {
  display: flex;
  gap: var(--space-2);
}

.consent-enter-active {
  transition:
    opacity var(--motion-deliberate) var(--ease-out),
    transform var(--motion-deliberate) var(--ease-out);
}
.consent-leave-active {
  transition: opacity var(--motion-quick) var(--ease-in);
}
.consent-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
.consent-leave-to {
  opacity: 0;
}
</style>
