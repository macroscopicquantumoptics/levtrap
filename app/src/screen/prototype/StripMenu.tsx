"use client";
// PROTOTYPE: throwaway. Pin and More, folded into one "⋯" menu in the corner of the results strip.
import { useEffect, useRef, useState } from "react";

export function StripMenu({ pinned, onPin, onUnpin, expanded, onToggle, canExpand }: { pinned: boolean; onPin?(): void; onUnpin?(): void; expanded: boolean; onToggle(): void; canExpand: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <span className="pa-menu" ref={ref}>
      <button type="button" className="pa-dots" aria-label="More" aria-haspopup="menu" aria-expanded={open} data-testid="strip-menu" onClick={() => setOpen((o) => !o)}>
        ⋯
      </button>
      {open && (
        <span className="pa-menu-list" role="menu">
          <button
            type="button"
            role="menuitem"
            data-testid={pinned ? "unpin" : "pin"}
            onClick={() => {
              setOpen(false);
              (pinned ? onUnpin : onPin)?.();
            }}
          >
            {pinned ? "Unpin" : "Pin to compare"}
          </button>
          <button
            type="button"
            role="menuitem"
            data-testid="more"
            disabled={!canExpand}
            onClick={() => {
              setOpen(false);
              onToggle();
            }}
          >
            {expanded ? "Fewer numbers" : "More numbers"}
          </button>
        </span>
      )}
    </span>
  );
}
