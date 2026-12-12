"use client";

import { useRef, useSyncExternalStore } from "react";
import type { PartId } from "../model.ts";
import { dragTo, labelOffsets, noOffsets, setLabelOffset, subscribeOffsets, type Offset, type Offsets } from "./nudges.ts";

/**
 * Labels that can be dragged out of the way (#222), for the flat drawing and
 * the 3D scene alike. `props(id)` goes on a label's button: a press that
 * moves is a drag (the label follows, and nothing is selected); one that does
 * not is a click, which selects the part (or deselects it, if selected).
 */
export function useLabelDrag(selected: PartId | null, onSelect: (id: PartId | null) => void): { offsets: Offsets; props(id: PartId): LabelDragProps } {
  const offsets = useSyncExternalStore(subscribeOffsets, labelOffsets, noOffsets);
  const drag = useRef<{ id: PartId; pointer: number; start: { x: number; y: number }; from: Offset; moved: boolean } | null>(null);
  // the click that ends a drag is not a click
  const dragged = useRef<PartId | null>(null);

  const props = (id: PartId): LabelDragProps => ({
    onPointerDown: (e) => {
      if (e.button !== 0) return;
      drag.current = { id, pointer: e.pointerId, start: { x: e.clientX, y: e.clientY }, from: labelOffsets()[id] ?? { x: 0, y: 0 }, moved: false };
      dragged.current = null;
    },
    onPointerMove: (e) => {
      const d = drag.current;
      if (!d || d.id !== id || d.pointer !== e.pointerId) return;
      const to = dragTo(d.from, d.start, { x: e.clientX, y: e.clientY }, d.moved);
      if (!to) return;
      if (!d.moved) {
        d.moved = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // the pointer is gone already
        }
      }
      setLabelOffset(id, to);
    },
    onPointerUp: (e) => {
      const d = drag.current;
      if (!d || d.pointer !== e.pointerId) return;
      if (d.moved) dragged.current = id;
      drag.current = null;
    },
    onPointerCancel: () => {
      drag.current = null;
    },
    onClick: () => {
      if (dragged.current === id) {
        dragged.current = null;
        return;
      }
      onSelect(selected === id ? null : id);
    },
    "data-moved": offsets[id] ? true : undefined,
  });

  return { offsets, props };
}

export interface LabelDragProps {
  onPointerDown(e: React.PointerEvent<HTMLElement>): void;
  onPointerMove(e: React.PointerEvent<HTMLElement>): void;
  onPointerUp(e: React.PointerEvent<HTMLElement>): void;
  onPointerCancel(): void;
  onClick(): void;
  "data-moved": true | undefined;
}
