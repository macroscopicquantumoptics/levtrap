"use client";

/**
 * "How levtrap is checked" (#224): the papers levtrap is compared with, each with its numbers beside levtrap's,
 * the differences with their explanation, and how to repeat a check. Opened from the top bar's Checks button
 * and from the results strip's Checked / Differs tag.
 */
import { useEffect, useRef } from "react";
import { VALIDATION_URL } from "../lib/version.ts";
import { subscripts } from "../validation/report.ts";
import { checkedPapers, checksSummary, type CheckedPaper } from "./checks.ts";
import type { Preset } from "./presets.ts";
import { Icon } from "./ui/Icon.tsx";
import ui from "./ui/ui.module.css";
import styles from "./Checks.module.css";

export interface ChecksProps {
  open: boolean;
  onClose(): void;
  /** load a paper's preset in the app */
  onOpenPreset(preset: Preset): void;
}

const PAPERS = checkedPapers();

/** "f_x", "k_BT": the symbol and its subscript. */
function Symbol({ text }: { text: string }) {
  return (
    <>
      {subscripts(text).map((s, i) => (
        <span key={i}>
          {s.base}
          {s.sub && <sub>{s.sub}</sub>}
        </span>
      ))}
    </>
  );
}

export function Checks({ open, onClose, onOpenPreset }: ChecksProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  const summary = checksSummary(PAPERS);
  return (
    <dialog ref={ref} className={`${ui.island} ${styles.dialog}`} aria-labelledby="checks-title" data-testid="checks" onClose={onClose}>
      {open && (
        <div className={styles.body}>
          <header className={styles.head}>
            <div>
              <h2 id="checks-title" className={styles.title}>
                How levtrap is checked
              </h2>
              <p className={styles.lead} data-testid="checks-summary">
                levtrap is compared with {summary.papers} papers: {summary.agree} {summary.agree === 1 ? "agrees" : "agree"}, {summary.differ} {summary.differ === 1 ? "differs" : "differ"}. A difference is shown, with what we know of it.
              </p>
            </div>
            <button type="button" className={ui.iconButton} aria-label="Close" onClick={onClose}>
              <Icon name="close" />
            </button>
          </header>
          <ul className={styles.papers}>
            {PAPERS.map((p) => (
              <PaperCard key={p.id} paper={p} onOpenPreset={(preset) => { onClose(); onOpenPreset(preset); }} />
            ))}
          </ul>
          <section className={styles.how} data-testid="checks-how">
            <h3 className={styles.heading}>Repeat a check</h3>
            <p>
              Press Open this setup, read the numbers in the results strip (More numbers has the rest) and compare them with the paper&apos;s column. File → Copy as Python gives the same numbers in code.
            </p>
            <p>
              <a href={VALIDATION_URL} target="_blank" rel="noreferrer" data-testid="checks-page">
                The full validation page
              </a>{" "}
              has every check, the other codes and the theory papers.
            </p>
          </section>
        </div>
      )}
    </dialog>
  );
}

function PaperCard({ paper, onOpenPreset }: { paper: CheckedPaper; onOpenPreset(preset: Preset): void }) {
  return (
    <li className={styles.paper} data-testid="checks-paper" data-id={paper.id} data-agrees={paper.agrees}>
      <div className={styles.paperHead}>
        <h3 className={styles.citation}>
          {paper.url ? (
            <a href={paper.url} target="_blank" rel="noreferrer">
              {paper.citation}
            </a>
          ) : (
            paper.citation
          )}
        </h3>
        <span className={styles.status} data-tone={paper.agrees ? "ok" : "warn"}>
          {paper.agrees ? "Agrees" : "Differs"}
        </span>
      </div>
      {paper.note && (
        <p className={styles.note} data-testid="checks-note">
          {paper.note}
        </p>
      )}
      {paper.spheres.map((s, i) => (
        <table key={i} className={styles.table} data-testid="checks-table">
          <caption>{s.label ?? "The paper's setup"}</caption>
          <thead>
            <tr>
              <th scope="col">Quantity</th>
              <th scope="col">Paper</th>
              <th scope="col">levtrap</th>
              <th scope="col">
                <span className={styles.visuallyHidden}>Agrees</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {s.rows.map((r) => (
              <tr key={r.quantity} data-agrees={r.agrees}>
                <th scope="row">
                  <Symbol text={r.quantity} />
                </th>
                <td>{r.paper}</td>
                <td>{r.levtrap}</td>
                <td className={styles.mark} data-agrees={r.agrees} aria-label={r.agrees ? "agrees" : "differs"}>
                  {r.agrees ? "✓" : "✗"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
      <div className={styles.foot}>
        {paper.preset ? (
          <button type="button" className={ui.button} data-testid="checks-open" data-preset={paper.preset.id} onClick={() => onOpenPreset(paper.preset!)}>
            Open this setup
          </button>
        ) : (
          <span className={styles.noPreset}>no preset yet</span>
        )}
      </div>
    </li>
  );
}
