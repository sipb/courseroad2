import { nextTick, watch, type Ref } from "vue";

/**
 * Folding or unfolding removes whatever had focus inside the panel (the
 * button pressed, or a detail closed by Escape), so focus moves to the
 * control that replaces it. Focus elsewhere, such as on the canvas, stays.
 */
export function usePanelFoldFocus(
  panelEl: Readonly<Ref<HTMLElement | null>>,
  railShown: Readonly<Ref<boolean>>,
): void {
  watch(railShown, (shown) => {
    const panel = panelEl.value;
    if (panel === null || !panel.contains(document.activeElement)) {
      return;
    }
    void nextTick(() => {
      panel
        .querySelector<HTMLElement>(shown ? ".panel-rail" : ".panel-hide")
        ?.focus();
    });
  });
}
