"use client";

/**
 * "How levtrap is checked" (#224): the theory and simulation papers levtrap is compared with (#265), then the
 * experiments, each with its numbers beside levtrap's, the differences with their explanation, and how to repeat
 * a check. Opened from the top bar's Checks button
 * and from the results strip's Checked / Differs tag.
 */
import { useEffect, useRef } from "react";
import { VALIDATION_URL } from "../lib/version.ts";
import { subscripts } from "../validation/report.ts";
import { AXIAL_LINE, checkedPapers, checksSummary, theoryPapers, type CheckedPaper, type TheoryPaper } from "./checks.ts";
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
const THEORY = theoryPapers();

const STATUS_TONE: Record<TheoryPaper["status"], "ok" | "warn" | "muted"> = { agrees: "ok", "partly agrees": "warn", differs: "warn", "not read": "muted" };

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
  const summary = checksSummary(PAPERS, THEORY);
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
                Compared with {summary.theory} theory papers ({summary.theoryAgree} agree, {summary.theoryPartly} partly) and {summary.papers} experiments ({summary.agree} {summary.agree === 1 ? "agrees" : "agree"}, {summary.differ} {summary.differ === 1 ? "differs" : "differ"}). A difference is shown, with what we know of it.
              </p>
              <p className={styles.lead} data-testid="checks-expect">
                <b>What to expect from a paper:</b> levtrap predicts the shape of a trap (the frequency ratios) within a few %. Absolute frequencies need the power at the focus, which papers rarely state: calibrate it on one measured frequency (File → My trap → Calibrate), and the other frequencies become predictions.
              </p>
            </div>
            <button type="button" className={ui.iconButton} aria-label="Close" onClick={onClose}>
              <Icon name="close" />
            </button>
          </header>
          <section aria-labelledby="checks-theory" data-testid="checks-theory">
            <h3 id="checks-theory" className={styles.heading}>
              Theory and simulation papers
            </h3>
            <ul className={styles.papers}>
              {THEORY.map((t) => (
                <TheoryCard key={t.id} paper={t} />
              ))}
            </ul>
          </section>
          <h3 className={styles.heading} data-testid="checks-experiments">
            Experiments
          </h3>
          <p className={styles.note} data-testid="checks-axial-pattern">
            {AXIAL_LINE}
          </p>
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
              has every check, the other codes and each theory paper in full.
            </p>
          </section>
        </div>
      )}
    </dialog>
  );
}

function TheoryCard({ paper }: { paper: TheoryPaper }) {
  return (
    <li className={styles.paper} data-testid="checks-theory-paper" data-id={paper.id} data-status={paper.status}>
      <div className={styles.paperHead}>
        <h4 className={styles.citation}>
          {paper.url ? (
            <a href={paper.url} target="_blank" rel="noreferrer">
              {paper.citation}
            </a>
          ) : (
            paper.citation
          )}
        </h4>
        <span className={styles.status} data-tone={STATUS_TONE[paper.status]}>
          {paper.status[0].toUpperCase() + paper.status.slice(1)}
        </span>
      </div>
      <p className={styles.note}>
        <Symbol text={paper.compares} />
      </p>
      {paper.aside && (
        <p className={styles.note} data-testid="checks-theory-aside">
          {paper.aside}
        </p>
      )}
      {paper.misses && (
        <p className={styles.note} data-testid="checks-theory-misses">
          {paper.misses}
        </p>
      )}
      <p className={styles.note}>
        <a href={`${VALIDATION_URL}#${paper.anchor}`} target="_blank" rel="noreferrer" className={styles.more} data-testid="checks-theory-link">
          The comparison in full, on the validation page
        </a>
      </p>
    </li>
  );
}

function PaperCard({ paper, onOpenPreset }: { paper: CheckedPaper; onOpenPreset(preset: Preset): void }) {
  return (
    <li className={styles.paper} data-testid="checks-paper" data-id={paper.id} data-agrees={paper.agrees}>
      <div className={styles.paperHead}>
        <h4 className={styles.citation}>
          {paper.url ? (
            <a href={paper.url} target="_blank" rel="noreferrer">
              {paper.citation}
            </a>
          ) : (
            paper.citation
          )}
        </h4>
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
