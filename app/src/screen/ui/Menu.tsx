"use client";

import { useCallback, useLayoutEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useDismiss } from "../hooks.ts";
import { fitMenu } from "./menuFit.ts";
import { Icon, type IconName } from "./Icon.tsx";
import styles from "./ui.module.css";

export interface MenuProps {
  /** the button that opens the menu; gets `aria-expanded` and the click handler */
  button(props: { "aria-expanded": boolean; "aria-haspopup": "menu"; onClick(): void }): ReactNode;
  side?: "below" | "above";
  align?: "start" | "center" | "end";
  /** placed in the window, not in the button's box: for a button inside a box that clips or scrolls (the results strip on a phone, #220) */
  fixed?: boolean;
  label: string;
  /** render the items; call `close` after an action */
  children(close: () => void): ReactNode;
}

/** A button with a popover list. Esc or a press outside closes it. */
export function Menu({ button, side = "below", align = "start", fixed = false, label, children }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [fit, setFit] = useState<{ side: "below" | "above"; maxHeight: number; anchor: DOMRect } | null>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(node, open, close);
  // keep the whole menu in the window: a menu opening above a button low on a small window lost its first items
  useLayoutEffect(() => {
    // closed, the last fit is kept: it is measured again, before the menu is painted, when it opens
    if (!open || !node || !menu) return;
    const place = () => {
      const anchor = node.getBoundingClientRect();
      setFit({ ...fitMenu(side, anchor, menu.scrollHeight, window.innerHeight), anchor });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, node, menu, side]);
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
          style={fit ? { maxHeight: fit.maxHeight, ...(fixed ? fixedAt(fit, align) : {}) } : undefined}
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
}

export function MenuItem({ icon, title, note, tag, disabled, checked, onSelect, testId }: MenuItemProps) {
  return (
    <button
      type="button"
      className={styles.menuItem}
      role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      data-testid={testId}
      onClick={() => {
        if (!disabled) onSelect?.();
      }}
    >
      <span className={styles.menuIcon}>{checked !== undefined ? checked && <Icon name="check" /> : icon && <Icon name={icon} />}</span>
      <span className={styles.menuText}>
        <span className={styles.menuTitle}>{title}</span>
        {/* shown on hover or focus; a disabled item keeps its note, which is the reason (#223) */}
        {note && <span className={`${styles.menuNote} ${styles.revealed}`}>{note}</span>}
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

/** The window position of a `fixed` menu, from its button's box and the side it fits on. */
function fixedAt(fit: { side: "below" | "above"; anchor: DOMRect }, align: "start" | "center" | "end"): CSSProperties {
  const { anchor } = fit;
  const vertical = fit.side === "above" ? { bottom: window.innerHeight - anchor.top + 8, top: "auto" } : { top: anchor.bottom + 8, bottom: "auto" };
  const horizontal = align === "end" ? { right: Math.max(8, window.innerWidth - anchor.right), left: "auto" } : { left: Math.max(8, anchor.left), right: "auto" };
  return { position: "fixed", transform: "none", ...vertical, ...horizontal };
}
