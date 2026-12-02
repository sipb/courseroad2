<template>
  <Transition name="consent">
    <div
      v-if="visible"
      class="cookie-consent"
      role="region"
      aria-label="Cookies"
    >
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
        <BaseButton variant="ghost" size="sm" @click="optOut"
          >Opt out</BaseButton
        >
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import BaseButton from "../../design/components/BaseButton.vue";
import {
  STORAGE_KEYS,
  clearAppStorage,
  readValue,
  writeValue,
} from "../../lib/appStorage";
import { clearPersistedQueryCache } from "../../queries/catalog";
import { clearExplorationSnapshot } from "../../lib/connections/persist";
import { cookies } from "../../lib/cookies";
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

function accept() {
  store.allowCookies();
  dismissed.value = true;
  writeValue(STORAGE_KEYS.consent, "true");
  // Every save before this click was skipped by saveLocal's consent
  // guard, so write now. Only the click path flushes: the stored-answer
  // path above runs before restoreFromStorage has hydrated the roads and
  // would overwrite the stored map with the empty default.
  auth.saveLocal();
  auth.persistLogin();
}

function optOut() {
  store.disallowCookies();
  dismissed.value = true;
  // Opting out means everything gone, including unsynced logged-out
  // roads that a mere logout or version reset would preserve.
  clearAppStorage({ alsoWipeUnsyncedRoads: true });
  clearExplorationSnapshot();
  void clearPersistedQueryCache();
  // The app no longer stores state in cookies, but a browser carrying
  // some from an older version should not keep them.
  for (const key of cookies.keys()) {
    cookies.remove(key);
  }
  writeValue(STORAGE_KEYS.consent, "optout");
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
