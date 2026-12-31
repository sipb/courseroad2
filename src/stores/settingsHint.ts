/** The one-time dot on the Settings button, until Settings is first opened. */

import { ref } from "vue";
import { STORAGE_KEYS, readValue, writeValue } from "../lib/appStorage";

export const showSettingsHint = ref(
  readValue<boolean>(STORAGE_KEYS.seenSettingsNotice) !== true,
);

export function markSettingsSeen(): void {
  if (!showSettingsHint.value) {
    return;
  }
  showSettingsHint.value = false;
  writeValue(STORAGE_KEYS.seenSettingsNotice, true);
}
