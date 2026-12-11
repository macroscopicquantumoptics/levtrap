/**
 * Dragging a label out of the way (#222). A label is a button: a press that
 * moves less than a few pixels is a click and selects its part; one that moves
 * further drags it and selects nothing. The offset from where the scene laid
 * the label is kept by the screen for the session (not in the setup, not saved).
 */
import { useRef, type PointerEvent, type MouseEvent } from "react";

export interface LabelOffset {
  dx: number;
  dy: number;
}
export type LabelOffsets = Record<string, LabelOffset>;

/** px a press may move and still be a click */
export const DRAG_THRESHOLD = 4;

/** Whether a press that moved (dx, dy) is a drag rather than a click. */
export function isDrag(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) >= DRAG_THRESHOLD;
}

/** Keep `v` within [lo, hi]; if the range is empty, its middle. */
export function within(v: number, lo: number, hi: number): number {
  return lo > hi ? (lo + hi) / 2 : Math.min(Math.max(v, lo), hi);
}

/** The handlers to spread on a label button: `drag(id)`. With no `onMove` the label stays put. */
export function useLabelDrag(offsets: LabelOffsets | undefined, onMove: ((id: string, at: LabelOffset) => void) | undefined) {
  const press = useRef<{ x: number; y: number; from: LabelOffset; moved: boolean } | null>(null);
  const swallow = useRef(false);
  return (id: string) => ({
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.button !== 0 || !onMove) return;
      swallow.current = false;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      press.current = { x: e.clientX, y: e.clientY, from: offsets?.[id] ?? { dx: 0, dy: 0 }, moved: false };
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const p = press.current;
      if (!p || !onMove) return;
      const [dx, dy] = [e.clientX - p.x, e.clientY - p.y];
      if (!p.moved && !isDrag(dx, dy)) return;
      p.moved = true;
      onMove(id, { dx: p.from.dx + dx, dy: p.from.dy + dy });
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const p = press.current;
      press.current = null;
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      // the click that follows a drag is not a selection
      if (p?.moved) swallow.current = true;
    },
    onPointerCancel() {
      press.current = null;
    },
    onClickCapture(e: MouseEvent<HTMLElement>) {
      if (!swallow.current) return;
      swallow.current = false;
      e.stopPropagation();
      e.preventDefault();
    },
  });
}
