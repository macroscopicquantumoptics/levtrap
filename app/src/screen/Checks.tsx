"use client";

/**
 * "How levtrap is checked" (#224): what levtrap reproduces (#281). The exact checks and the theory and simulation
 * papers that agree (#265), then the experiments reproduced, each with its numbers beside levtrap's; then one line
 * counting the papers with an open difference, which the validation page lists with their reasons; and how to
 * repeat a check. Opened from the top bar's Checks button and from the results strip's Checked tag.
 */
import { useEffect, useRef } from "react";
import { VALIDATION_URL } from "../lib/version.ts";
import { subscripts } from "../validation/report.ts";
import { checkedPapers, checksSummary, exactChecks, reproducedPapers, theoryPapers, type CheckedPaper, type TheoryPaper } from "./checks.ts";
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
const REPRODUCED = reproducedPapers(PAPERS);
const AGREEING = THEORY.filter((t) => t.status === "agrees");
const EXACT = exactChecks();

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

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
                levtrap reproduces {plural(summary.theory, "theory paper", "theory papers")} and {plural(summary.experiments, "experiment", "experiments")}.
              </p>
              <p className={styles.lead} data-testid="checks-expect">
                <b>What to expect from a paper:</b> levtrap predicts the shape of a trap (the frequency ratios) within a few %. Absolute frequencies need the power at the focus, which papers rarely state: calibrate it on one measured frequency (File → My trap → Calibrate), and the other frequencies become predictions.
              </p>
            </div>
            <button type="button" className={ui.iconButton} aria-label="Close" onClick={onClose}>
              <Icon name="close" />
            </button>
          </header>
          <section aria-labelledby="checks-exact" data-testid="checks-exact">
            <h3 id="checks-exact" className={styles.heading}>
              Exact checks
            </h3>
            <ul className={styles.exact}>
              {EXACT.map((g) => (
                <li key={g.id}>
                  <a href={`${VALIDATION_URL}#${g.id}`} target="_blank" rel="noreferrer">
                    {g.title}
                  </a>
                  : {plural(g.count, "check", "checks")}
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="checks-theory" data-testid="checks-theory">
            <h3 id="checks-theory" className={styles.heading}>
              Theory and simulation papers
            </h3>
            <ul className={styles.papers}>
              {AGREEING.map((t) => (
                <TheoryCard key={t.id} paper={t} />
              ))}
            </ul>
          </section>
          <h3 className={styles.heading} data-testid="checks-experiments">
            Experiments reproduced
          </h3>
          <ul className={styles.papers}>
            {REPRODUCED.map((p) => (
              <PaperCard key={p.id} paper={p} onOpenPreset={(preset) => { onClose(); onOpenPreset(preset); }} />
            ))}
          </ul>
          <p className={styles.note} data-testid="checks-also">
            Also compared: {plural(summary.open, "paper", "papers")} with an open difference, each with its reason, on{" "}
            <a href={VALIDATION_URL} target="_blank" rel="noreferrer" data-testid="checks-also-link">
              the validation page
            </a>
            .
          </p>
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
        <span className={styles.status} data-tone="ok">
          Agrees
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
    <li className={styles.paper} data-testid="checks-paper" data-id={paper.id} data-calibrated={paper.calibratedOn !== null}>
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
        <span className={styles.status} data-tone="ok">
          {paper.calibratedOn ? "Reproduced" : "Agrees"}
        </span>
      </div>
      {paper.calibratedOn && (
        <p className={styles.note} data-testid="checks-calibrated">
          Power not stated ({paper.unstated}): calibrated on <Symbol text={paper.calibratedOn} />, the other frequencies predicted.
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
              <tr key={r.quantity} data-agrees={r.agrees} data-calibrated={r.calibrated}>
                <th scope="row">
                  <Symbol text={r.quantity} />
                </th>
                <td>{r.paper}</td>
                <td>{r.levtrap}</td>
                {r.calibrated ? (
                  <td className={styles.calibratedMark}>calibrated</td>
                ) : (
                  <td className={styles.mark} data-agrees={r.agrees} aria-label="agrees">
                    ✓
                  </td>
                )}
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
