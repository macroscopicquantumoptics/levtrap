"use client";

import { useCallback, useId, useLayoutEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useDismiss } from "../hooks.ts";
import { fitMenu, fitMenuLeft } from "./menuFit.ts";
import { Icon, type IconName } from "./Icon.tsx";
import styles from "./ui.module.css";

export interface MenuProps {
  /** the button that opens the menu; gets `aria-expanded` and the click handler */
  button(props: { "aria-expanded": boolean; "aria-haspopup": "menu"; onClick(): void }): ReactNode;
  side?: "below" | "above";
  align?: "start" | "center" | "end";
  label: string;
  /**
   * placed in the window rather than beside its button (#221): for a button inside a box that
   * scrolls or clips (the dock on a phone), so no part of the menu is cut off; it stays inside the window
   */
  fixed?: boolean;
  /** render the items; call `close` after an action */
  children(close: () => void): ReactNode;
}

/** A button with a popover list. Esc or a press outside closes it. */
export function Menu({ button, side = "below", align = "start", label, fixed = false, children }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [fit, setFit] = useState<{ side: "below" | "above"; maxHeight: number; at?: CSSProperties } | null>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(node, open, close);
  // keep the whole menu in the window: a menu opening above a button low on a small window lost its first items
  useLayoutEffect(() => {
    // closed, the last fit is kept: it is measured again, before the menu is painted, when it opens
    if (!open || !node || !menu) return;
    const place = () => {
      const b = node.getBoundingClientRect();
      const f = fitMenu(side, b, menu.scrollHeight, window.innerHeight);
      if (!fixed) return setFit(f);
      // in the window: 8 px from the button, as beside it, and moved in from the window's sides
      const left = fitMenuLeft(align, b, menu.offsetWidth, window.innerWidth);
      const at: CSSProperties = f.side === "below" ? { left, top: b.bottom + 8 } : { left, bottom: window.innerHeight - b.top + 8 };
      setFit({ ...f, at });
    };
    place();
    window.addEventListener("resize", place);
    // fixed, it does not move with a box that scrolls: it follows its button
    if (fixed) window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, node, menu, side, align, fixed]);
  return (
    <span className={styles.anchor} ref={setNode}>
      {button({ "aria-expanded": open, "aria-haspopup": "menu", onClick: () => setOpen((o) => !o) })}
      {open && (
        <div
          ref={setMenu}
          className={`${styles.island} ${styles.menu}`}
          role="menu"
          aria-label={label}
          data-side={fit?.side ?? side}
          data-align={align}
          data-fixed={fixed || undefined}
          style={fit ? { maxHeight: fit.maxHeight, ...fit.at } : undefined}
        >
          {children(close)}
        </div>
      )}
    </span>
  );
}

export interface MenuItemProps {
  icon?: IconName;
  title: string;
  note?: string;
  /** a short mark at the right, e.g. the ticket that will build it */
  tag?: string;
  disabled?: boolean;
  checked?: boolean;
  onSelect?(): void;
  testId?: string;
  /** false: no room at the left for an icon or a tick, in a menu of words only (the More plots, #221) */
  gutter?: boolean;
}

export function MenuItem({ icon, title, note, tag, disabled, checked, onSelect, testId, gutter = true }: MenuItemProps) {
  // the note shows on hover or keyboard focus only (#223): it is the item's description, so a screen reader still reads it
  const noteId = useId();
  return (
    <button
      type="button"
      className={styles.menuItem}
      role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      aria-describedby={note ? noteId : undefined}
      data-testid={testId}
      data-plain={gutter ? undefined : ""}
      onClick={() => {
        if (!disabled) onSelect?.();
      }}
    >
      {gutter && <span className={styles.menuIcon}>{checked !== undefined ? checked && <Icon name="check" /> : icon && <Icon name={icon} />}</span>}
      <span className={styles.menuText}>
        <span className={styles.menuTitle}>{title}</span>
        {note && (
          <span className={styles.menuNote} id={noteId}>
            {note}
          </span>
        )}
      </span>
      {tag && <span className={styles.tag}>{tag}</span>}
    </button>
  );
}

export function MenuRule() {
  return <div className={styles.menuRule} role="separator" />;
}

export function MenuHeading({ children }: { children: ReactNode }) {
  return <div className={styles.menuHeading}>{children}</div>;
}
