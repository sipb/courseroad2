/** Whether the student folded the progress panel to a rail on desktop.
 *  Per browser, not per road: it is a screen-width choice. */

import { ref } from "vue";
import { STORAGE_KEYS, readValue, writeValue } from "../lib/appStorage";

export const panelCollapsed = ref(
  readValue<unknown>(STORAGE_KEYS.panelCollapsed) === true,
);

export function setPanelCollapsed(collapsed: boolean): void {
  panelCollapsed.value = collapsed;
  // Opted out, the fold still applies, but only for this session.
  writeValue(STORAGE_KEYS.panelCollapsed, collapsed);
}
