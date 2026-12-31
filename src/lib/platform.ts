import { UAParser } from "ua-parser-js";
import { OSName } from "ua-parser-js/enums";

/**
 * Keyboard-shortcut display: Cmd on a Mac, Ctrl elsewhere
 * (useGlobalShortcuts accepts both). ua-parser-js instead of the
 * deprecated navigator.platform.
 */
export function isMac(): boolean {
  const os = UAParser(navigator.userAgent).os.name;
  return os === OSName.MACOS || os === OSName.IOS;
}

/** Flat "⌘K"/"Ctrl+K" string for plain-text contexts (toasts) that can't
 *  hold real <kbd> markup; BaseKbd + shortcutKeys is the markup version. */
export function shortcutLabel(key: string): string {
  const { keys, joiner } = shortcutKeys(key);
  return keys.join(joiner);
}

/** The individual keys and the text between them, for <BaseKbd :keys>. */
export interface ShortcutKeys {
  keys: string[];
  joiner: string;
}

/** Same shortcut, split into parts a <BaseKbd> can nest one <kbd> per key
 *  around (the HTML spec's own convention for a combination). */
export function shortcutKeys(key: string, shiftKey = false): ShortcutKeys {
  return isMac()
    ? { keys: [...(shiftKey ? ["⇧"] : []), "⌘", key], joiner: "" }
    : {
        keys: ["Ctrl", ...(shiftKey ? ["Shift"] : []), key],
        joiner: "+",
      };
}

/** The touch-pointer media query; useTouchDevice is its reactive form. */
export const TOUCH_QUERY = "(pointer: coarse)";

/** A one-time touch-pointer check, for code outside a component. */
export function isTouchDevice(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia(TOUCH_QUERY).matches
  );
}

/** Publishes the part of the screen the on-screen keyboard leaves as
 *  --visible-top/--visible-height; vh and dvh ignore the keyboard. */
export function trackVisibleViewport(): void {
  const viewport = window.visualViewport;
  if (!viewport) {
    return;
  }
  const root = document.documentElement.style;
  const update = () => {
    root.setProperty("--visible-top", `${viewport.offsetTop}px`);
    root.setProperty("--visible-height", `${viewport.height}px`);
  };
  viewport.addEventListener("resize", update);
  viewport.addEventListener("scroll", update);
  update();
}
