"use client";

/**
 * The search box (#141): ⌘K / Ctrl K, or the magnifier in the top bar. Type a
 * name, a synonym or a near-miss; Enter or a click goes there (Screen.tsx).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { search, type Entry } from "./search.ts";
import ui from "./ui/ui.module.css";
import styles from "./Search.module.css";

const KIND: Record<Entry["kind"], string> = { input: "Input", output: "Result", plot: "Plot", action: "Action" };

export function Search({ open, entries, onGo, onClose, spotlight = false }: { open: boolean; entries: Entry[]; onGo(entry: Entry): void; onClose(): void; spotlight?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`${ui.island} ${styles.dialog}`}
      aria-label="Search"
      data-testid="search"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open && <Body entries={entries} onGo={onGo} spotlight={spotlight} />}
    </dialog>
  );
}

function Body({ entries, onGo, spotlight }: { entries: Entry[]; onGo(entry: Entry): void; spotlight: boolean }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  // PROTOTYPE (A, like Spotlight): before anything is typed, some suggestions are already listed
  const found = useMemo(
    () => (spotlight && !query.trim() ? [...entries.filter((e) => e.kind === "output").slice(0, 5), ...entries.filter((e) => e.kind === "plot").slice(0, 3)] : search(entries, query)),
    [entries, query, spotlight],
  );
  const active = Math.min(index, Math.max(0, found.length - 1));
  return (
    <div className={styles.body} data-spotlight={spotlight || undefined}>
      <input
        autoFocus
        className={styles.input}
        type="search"
        placeholder={spotlight ? "Search" : "Find an input, a result, a plot or an action: radius, recoil, Γ/Ω, sweep, share link…"}
        aria-label="Search"
        aria-controls="search-results"
        aria-activedescendant={found.length ? `search-${found[active].id}` : undefined}
        value={query}
        data-testid="search-input"
        onChange={(e) => {
          setQuery(e.target.value);
          setIndex(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setIndex((i) => Math.min(i + 1, found.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setIndex((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && found.length) {
            e.preventDefault();
            onGo(found[active]);
          }
        }}
      />
      <ul id="search-results" className={styles.results} role="listbox" aria-label="Results" data-testid="search-results">
        {found.map((e, i) => (
          <li key={e.id} id={`search-${e.id}`} role="option" aria-selected={i === active} data-active={i === active || undefined}>
            <button type="button" className={styles.result} onClick={() => onGo(e)} onMouseEnter={() => setIndex(i)} data-testid={`search-result-${e.id}`}>
              <span className={styles.kind} data-kind={e.kind}>
                {KIND[e.kind]}
              </span>
              <span className={styles.title}>{e.title}</span>
              <span className={styles.where}>{e.where}</span>
            </button>
          </li>
        ))}
        {query && !found.length && <li className={styles.none}>Nothing by that name. Try another word: “size”, “heating”, “link”.</li>}
      </ul>
    </div>
  );
}
