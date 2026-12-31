/**
 * Pointer-based drag-and-drop controller for the planner canvas. Native
 * HTML5 DnD can't deliver a designed ghost, live eligibility, or
 * auto-scroll, so drags run off pointer events: a small movement
 * threshold starts the drag, a ghost follows the pointer via direct
 * style writes (no per-frame Vue render), term cells register their
 * rects for hit-testing, and the scroll container creeps near its edges.
 */

import { reactive } from "vue";
import { courseColorStyle } from "../lib/colors";
import { prefersReducedMotion } from "../design/tokens";
import type { Subject } from "../lib/types";
import { NUM_SEMESTERS, type PlacementStatus } from "../lib/offering";
import { useCourseDataStore } from "./courseData";

export interface DragSource {
  subject: Subject;
  /** True when dragged from search/audit (a copy), not from the canvas. */
  isNew: boolean;
  fromSemester?: number;
  fromIndex?: number;
}

interface DragState {
  active: boolean;
  /** Pending = pointer down, threshold not yet crossed. */
  pending: DragSource | null;
  source: DragSource | null;
  hoverTerm: number | null;
  /** Eligibility per bucket index, computed once at drag start. */
  eligibility: (PlacementStatus["kind"] | null)[];
}

export const dragState = reactive<DragState>({
  active: false,
  pending: null,
  source: null,
  hoverTerm: null,
  eligibility: Array(NUM_SEMESTERS).fill(null),
});

type DropHandler = (termIndex: number, source: DragSource) => void;

let startPoint = { x: 0, y: 0 };
/** The element the drag was pressed on; see armClickSwallow. */
let pressedElement: HTMLElement | null = null;
let ghostEl: HTMLElement | null = null;
let scrollContainer: HTMLElement | null = null;
let scrollRaf: number | null = null;
let scrollVelocity = 0;
let dropHandler: DropHandler | null = null;
let eligibilityProvider:
  ((subject: Subject) => PlacementStatus["kind"][]) | null = null;

const termRects = new Map<number, DOMRect>();
const termElements = new Map<number, HTMLElement>();
const dragBeginCallbacks: (() => void)[] = [];

/** Subscribe to drag starts (e.g. so overlays can yield to the canvas). */
export function onDragBegin(callback: () => void): void {
  dragBeginCallbacks.push(callback);
}

export function registerTermElement(
  index: number,
  el: HTMLElement | null,
): void {
  if (el === null) {
    termElements.delete(index);
  } else {
    termElements.set(index, el);
  }
}

/** Scroll a term into view and flash it ("On your road: Fall ’26" jumps). */
export function revealTerm(index: number): void {
  const cell = termElements.get(index);
  if (cell === undefined) {
    return;
  }
  cell.scrollIntoView({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: "center",
  });
  cell.classList.add("jump-flash");
  setTimeout(() => cell.classList.remove("jump-flash"), 1200);
}

export function configureDrag(options: {
  onDrop: DropHandler;
  eligibility: (subject: Subject) => PlacementStatus["kind"][];
  scrollEl: HTMLElement | null;
}): void {
  dropHandler = options.onDrop;
  eligibilityProvider = options.eligibility;
  scrollContainer = options.scrollEl;
}

/**
 * Begin tracking a possible drag (pointer down on a draggable). Touch is
 * excluded: it fights the page's scroll gesture, and everything here has
 * a tap equivalent.
 */
/** Start dragging a fresh copy of `subject` (from search, audit, detail). */
export function dragNewSubject(event: PointerEvent, subject: Subject): void {
  useCourseDataStore().dragStartClass(subject);
  pointerDown(event, { subject, isNew: true });
}

/** Removes the window listeners of the press or drag in progress. */
let dragListeners: AbortController | null = null;

export function pointerDown(event: PointerEvent, source: DragSource): void {
  if (event.button !== 0 || event.pointerType === "touch") {
    return;
  }
  if (dragState.pending !== null || dragState.active) {
    // A second pointerdown before the first's pointerup (a stray event, a
    // pen+mouse combo) must not hijack the drag; the first press keeps
    // ownership.
    return;
  }
  startPoint = { x: event.clientX, y: event.clientY };
  pressedElement =
    event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
  dragState.pending = source;
  dragListeners = new AbortController();
  const { signal } = dragListeners;
  window.addEventListener("pointermove", onPointerMove, { signal });
  window.addEventListener("pointerup", onPointerUp, { signal });
  window.addEventListener("keydown", onKeyDown, { signal });
}

function beginDrag(event: PointerEvent): void {
  const source = dragState.pending;
  if (source === null) {
    return;
  }
  dragState.pending = null;
  dragState.active = true;
  dragState.source = source;
  dragState.eligibility = eligibilityProvider
    ? eligibilityProvider(source.subject)
    : Array(NUM_SEMESTERS).fill("ok");
  for (const callback of dragBeginCallbacks) {
    callback();
  }
  // Capture rects a frame later so overlays (e.g. the command palette)
  // can close and reveal the canvas first.
  requestAnimationFrame(() => captureTermRects());
  createGhost(source.subject);
  moveGhost(event.clientX, event.clientY);
  document.body.style.cursor = "grabbing";
  document.body.style.userSelect = "none";
}

function captureTermRects(): void {
  termRects.clear();
  for (const [index, el] of termElements) {
    termRects.set(index, el.getBoundingClientRect());
  }
}

function createGhost(subject: Subject): void {
  ghostEl = document.createElement("div");
  ghostEl.className = "drag-ghost";
  const id = document.createElement("span");
  id.className = "drag-ghost-id";
  id.textContent = subject.subject_id;
  const title = document.createElement("span");
  title.className = "drag-ghost-title";
  title.textContent = subject.title ?? "";
  ghostEl.appendChild(id);
  ghostEl.appendChild(title);
  for (const [prop, value] of Object.entries(courseColorStyle(subject))) {
    if (value !== undefined) {
      ghostEl.style.setProperty(prop, value);
    }
  }
  document.body.appendChild(ghostEl);
}

function moveGhost(x: number, y: number): void {
  if (ghostEl !== null) {
    ghostEl.style.transform = `translate3d(${x + 10}px, ${y + 8}px, 0)`;
  }
}

function hitTest(x: number, y: number): number | null {
  for (const [index, rect] of termRects) {
    if (
      x >= rect.left &&
      x <= rect.right &&
      y >= rect.top &&
      y <= rect.bottom
    ) {
      return index;
    }
  }
  return null;
}

function onPointerMove(event: PointerEvent): void {
  if (dragState.pending !== null) {
    const dx = event.clientX - startPoint.x;
    const dy = event.clientY - startPoint.y;
    if (dx * dx + dy * dy > 25) {
      beginDrag(event);
    }
    return;
  }
  if (!dragState.active) {
    return;
  }
  moveGhost(event.clientX, event.clientY);
  dragState.hoverTerm = hitTest(event.clientX, event.clientY);
  updateAutoScroll(event.clientY);
}

function updateAutoScroll(pointerY: number): void {
  if (scrollContainer === null) {
    return;
  }
  const rect = scrollContainer.getBoundingClientRect();
  const zone = 64;
  if (pointerY < rect.top + zone) {
    scrollVelocity = -Math.ceil((rect.top + zone - pointerY) / 6);
  } else if (pointerY > rect.bottom - zone) {
    scrollVelocity = Math.ceil((pointerY - (rect.bottom - zone)) / 6);
  } else {
    scrollVelocity = 0;
  }
  if (scrollVelocity !== 0 && scrollRaf === null) {
    const step = () => {
      if (scrollVelocity === 0 || scrollContainer === null) {
        scrollRaf = null;
        return;
      }
      scrollContainer.scrollTop += scrollVelocity;
      captureTermRects(); // rects shift as we scroll
      scrollRaf = requestAnimationFrame(step);
    };
    scrollRaf = requestAnimationFrame(step);
  }
}

function onPointerUp(event: PointerEvent): void {
  if (dragState.active && dragState.source !== null) {
    // Any term takes a drop; an unoffered one warns on the card.
    const target = hitTest(event.clientX, event.clientY);
    if (target !== null && dropHandler !== null) {
      dropHandler(target, dragState.source);
    }
  }
  endDrag(true);
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    // No click follows a keyboard cancel; arming the swallower here would
    // eat the user's next unrelated click.
    endDrag(false);
  }
}

/** Backstop, so a drop that draws no click at all leaves nothing armed. */
const CLICK_SWALLOW_MS = 300;

let swallowListener: AbortController | null = null;
let swallowTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Suppress the click a completed drop synthesizes on the pressed card,
 * and nothing else: it would open the class just dropped. A drop that
 * carries the card to another term replaces the pressed element and
 * synthesizes no click, so swallowing whatever click came next ate the
 * student's following click instead.
 */
function armClickSwallow(): void {
  disarmClickSwallow();
  const pressed = pressedElement;
  const swallowClick = (event: MouseEvent) => {
    if (
      pressed !== null &&
      event.target instanceof Node &&
      pressed.contains(event.target)
    ) {
      event.stopPropagation();
      event.preventDefault();
    }
    disarmClickSwallow();
  };
  swallowListener = new AbortController();
  window.addEventListener("click", swallowClick, {
    capture: true,
    signal: swallowListener.signal,
  });
  swallowTimer = setTimeout(disarmClickSwallow, CLICK_SWALLOW_MS);
}

function disarmClickSwallow(): void {
  swallowListener?.abort();
  swallowListener = null;
  if (swallowTimer !== null) {
    clearTimeout(swallowTimer);
    swallowTimer = null;
  }
}

function endDrag(swallowNextClick: boolean): void {
  // A completed drag must not fire the click that follows pointerup;
  // dropping a card would also "open" it.
  if (dragState.active && swallowNextClick) {
    armClickSwallow();
  }
  // armClickSwallow holds its own reference; releasing this one keeps a
  // detached card from being retained until the next drag.
  pressedElement = null;
  dragState.pending = null;
  dragState.active = false;
  dragState.source = null;
  dragState.hoverTerm = null;
  scrollVelocity = 0;
  if (scrollRaf !== null) {
    cancelAnimationFrame(scrollRaf);
    scrollRaf = null;
  }
  if (ghostEl !== null) {
    ghostEl.remove();
    ghostEl = null;
  }
  document.body.style.cursor = "";
  document.body.style.userSelect = "";
  dragListeners?.abort();
  dragListeners = null;
}
