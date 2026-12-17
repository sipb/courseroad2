import { computed, nextTick, watch, type ComputedRef, type Ref } from "vue";
import { useCourseDataStore } from "../stores/courseData";
import { panelCollapsed, setPanelCollapsed } from "../stores/panelCollapsed";

interface PanelFoldOptions {
  /** The panel root; focus inside it follows a fold. */
  panelEl: Readonly<Ref<HTMLElement | null>>;
  /** False where the panel cannot fold (a sheet on small screens). */
  foldable: () => boolean;
  /** Something the panel is showing (a detail, a selection) that keeps it open. */
  holdOpen: () => boolean;
  /** Drops what holds the panel open, so Hide actually folds it. */
  release: () => void;
}

/**
 * The fold shared by the side panels: the student's fold choice, what
 * holds the panel open over it, and the rail/hide button pair. Expects the
 * panel to render a `.panel-rail` and a `.panel-hide` (design rail.css).
 */
export function usePanelFold({
  panelEl,
  foldable,
  holdOpen,
  release,
}: PanelFoldOptions): {
  railShown: ComputedRef<boolean>;
  panelIcon: ComputedRef<"panelLeft" | "panelRight">;
  toggleFold: (collapsed: boolean) => void;
} {
  const courseData = useCourseDataStore();

  const railShown = computed(
    () => foldable() && panelCollapsed.value && !holdOpen(),
  );
  const panelIcon = computed(() =>
    courseData.panelSide === "right" ? "panelRight" : "panelLeft",
  );

  function toggleFold(collapsed: boolean): void {
    if (collapsed) {
      release();
    }
    setPanelCollapsed(collapsed);
  }

  // Folding or unfolding removes whatever had focus inside the panel (the
  // button pressed, or a detail closed by Escape), so focus moves to the
  // control that replaces it. Focus elsewhere, such as on the canvas, stays.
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

  return { railShown, panelIcon, toggleFold };
}
