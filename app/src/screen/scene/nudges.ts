/**
 * Labels dragged out of the way (#222). A label in the scene can be dragged
 * aside; where it was put lasts for the session (this tab, reloads included),
 * as an offset from the spot the scene picks for it, per part. A press that
 * moves less than DRAG_PX is a click (it selects the part); one that moves
 * more is a drag and selects nothing.
 *
 * The offsets live in sessionStorage where it works and in memory where it
 * does not (a private window, blocked storage): either way the scene, flat or
 * 3D, reads the same ones.
 */

export type Offset = { x: number; y: number };
export type Offsets = Record<string, Offset>;

/** px a press must move before it is a drag, not a click */
export const DRAG_PX = 4;

const KEY = "levtrap.labelOffsets";

/** Where a dragged label goes: its offset before the drag plus the pointer's move, or null while the move is still a click. */
export function dragTo(from: Offset, start: { x: number; y: number }, now: { x: number; y: number }, dragging: boolean): Offset | null {
  const dx = now.x - start.x;
  const dy = now.y - start.y;
  if (!dragging && Math.hypot(dx, dy) < DRAG_PX) return null;
  return { x: from.x + dx, y: from.y + dy };
}

/** A label's centre with its offset, kept inside the box (a label dragged past an edge stops there). */
export function placeLabel(at: { x: number; y: number }, offset: Offset | undefined, half: number, box: { left: number; top: number; right: number; bottom: number }): { x: number; y: number } {
  if (!offset) return at;
  return {
    x: Math.min(Math.max(at.x + offset.x, box.left + half), box.right - half),
    y: Math.min(Math.max(at.y + offset.y, box.top + 12), box.bottom - 12),
  };
}

/** Offsets read back from storage; anything malformed is dropped. */
export function parseOffsets(text: string | null): Offsets {
  if (!text) return {};
  try {
    const raw: unknown = JSON.parse(text);
    if (!raw || typeof raw !== "object") return {};
    const out: Offsets = {};
    for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
      const o = v as Partial<Offset> | null;
      if (o && Number.isFinite(o.x) && Number.isFinite(o.y)) out[id] = { x: o.x as number, y: o.y as number };
    }
    return out;
  } catch {
    return {};
  }
}

// ---- the session's store -----------------------------------------------------------

let current: Offsets | null = null;
const listeners = new Set<() => void>();

function session(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** The offsets of this session. */
export function labelOffsets(): Offsets {
  if (current === null) {
    let text: string | null = null;
    try {
      text = session()?.getItem(KEY) ?? null;
    } catch {
      // storage blocked: the offsets last as long as the page
    }
    current = parseOffsets(text);
  }
  return current;
}

/** Move a part's label to `offset` from its spot (null: back to its spot). */
export function setLabelOffset(id: string, offset: Offset | null) {
  const next = { ...labelOffsets() };
  if (offset) next[id] = offset;
  else delete next[id];
  current = next;
  try {
    session()?.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage blocked or full: kept in memory
  }
  listeners.forEach((l) => l());
}

export function subscribeOffsets(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const NONE: Offsets = {};
/** For the server render: no offsets. */
export const noOffsets = () => NONE;
