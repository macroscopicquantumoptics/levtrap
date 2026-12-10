"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon.tsx";
import styles from "./ui.module.css";

/**
 * An ⓘ button whose text shows on hover, on focus and on click (#203): the
 * details a reader may want (values, ranges, citations), out of the way of
 * the inputs. The text stays in the page, hidden, so it is found by search
 * and read by screen readers through aria-describedby.
 */
export function InfoTip({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  const id = useId();
  const [pinned, setPinned] = useState(false);
  const [hover, setHoverState] = useState(false);
  const [place, setPlace] = useState<{ left: number; top: number }>();
  const open = pinned || hover;
  const button = useRef<HTMLButtonElement>(null);
  // placed against the window, not its panel, so a narrow inspector does not cut it off;
  // measured when it opens, in the handler, not during render
  const measure = () => {
    const r = button.current?.getBoundingClientRect();
    if (r) setPlace({ left: Math.max(8, Math.min(r.left, window.innerWidth - 276)), top: r.bottom + 4 });
  };
  const setHover = (on: boolean) => {
    if (on) measure();
    setHoverState(on);
  };
  return (
    <span className={styles.infoTip} onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}>
      <button
        ref={button}
        type="button"
        className={styles.infoButton}
        aria-label={label}
        aria-expanded={open}
        aria-describedby={id}
        data-testid={testId}
        onClick={() => {
          measure();
          setPinned((p) => !p);
        }}
        onFocus={() => setHover(true)}
        onBlur={() => {
          setHover(false);
          setPinned(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            e.stopPropagation();
            setHover(false);
            setPinned(false);
          }
        }}
      >
        <Icon name="info" size={14} />
      </button>
      <span id={id} role="tooltip" className={styles.infoText} style={place} hidden={!open} data-testid={testId ? `${testId}-text` : undefined}>
        {children}
      </span>
    </span>
  );
}
