/** One-shot marks that let a card tell a placement (add, drop, move, undo)
 *  from a plain render, so only a placement plays the settle. */

/** Long enough to cover the render after the store change, short enough
 *  that a later remount of the same class doesn't replay it. */
const WINDOW_MS = 1000;

const marks = new Map<string, number>();

function key(subjectId: string, semester: number): string {
  return `${semester}:${subjectId}`;
}

export function markPlaced(subjectId: string, semester: number): void {
  marks.set(key(subjectId, semester), Date.now());
}

/** Whether this class was just placed in this term; consumes the mark. */
export function takePlaced(subjectId: string, semester: number): boolean {
  const k = key(subjectId, semester);
  const at = marks.get(k);
  marks.delete(k);
  return at !== undefined && Date.now() - at < WINDOW_MS;
}
