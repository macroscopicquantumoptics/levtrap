"use client";

import { useId, useState, type ReactNode } from "react";
import { Icon } from "./Icon.tsx";
import ui from "./ui.module.css";

/**
 * Detail behind an ⓘ (#203): shown on hover, on focus, or on a click (for
 * touch), and read as the button's description. The text stays in the page,
 * so search and copy still find it.
 */
export function InfoTip({ label, text, children, testId }: { label: string; text?: string; children: ReactNode; testId?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className={ui.infoTip} data-open={open || undefined}>
      <button
        type="button"
        className={ui.infoButton}
        aria-label={text ? undefined : label}
        title={label}
        aria-expanded={open}
        aria-describedby={id}
        data-testid={testId}
        onClick={() => setOpen((o) => !o)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
      >
        <Icon name="info" size={14} />
        {text && <span>{text}</span>}
      </button>
      <span role="tooltip" id={id} className={ui.infoText}>
        {children}
      </span>
    </span>
  );
}
