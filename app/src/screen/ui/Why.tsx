"use client";

import { Icon } from "./Icon.tsx";
import ui from "./ui.module.css";

/**
 * The (i) beside something greyed out (#223): a tap opens the sentence that
 * says why, so a touch screen, which has no hover, can read it. The sentence
 * is the caller's (`ui.why`, with `data-open` while open and the id given as
 * `controls`); it also shows on hover and on keyboard focus.
 */
export function WhyButton({ label, open, onToggle, controls, testId }: { label: string; open: boolean; onToggle(): void; controls: string; testId?: string }) {
  return (
    <button
      type="button"
      className={ui.whyButton}
      aria-label={label}
      title={label}
      aria-expanded={open}
      aria-controls={controls}
      data-testid={testId}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          onToggle();
        }
      }}
    >
      <Icon name="info" size={14} />
    </button>
  );
}
