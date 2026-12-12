"use client";

/**
 * "How levtrap is checked", inside the app (#224): each paper levtrap's
 * numbers are compared with, its values against levtrap's, why a difference
 * is there, and a button that opens the paper's setup. Built from the
 * validation report (checks.ts), the data behind the /validation page.
 */
import { Fragment, useEffect, useMemo, useRef } from "react";
import { VALIDATION_URL } from "../lib/version.ts";
import { REPORT } from "../validation/report.ts";
import { checksModel, type CheckedPaper } from "./checks.ts";
import { PRESETS, presetById, type PresetId } from "./presets.ts";
import { REFERENCES } from "./references.ts";
import { Icon } from "./ui/Icon.tsx";
import ui from "./ui/ui.module.css";
import styles from "./Checks.module.css";

export interface ChecksProps {
  open: boolean;
  onClose(): void;
  /** load a paper's preset */
  onOpenPreset(id: PresetId): void;
}

export function Checks({ open, onClose, onOpenPreset }: ChecksProps) {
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
      aria-labelledby="checks-title"
      data-testid="checks"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open && <Body onClose={onClose} onOpenPreset={onOpenPreset} />}
    </dialog>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Body({ onClose, onOpenPreset }: Omit<ChecksProps, "open">) {
  const model = useMemo(() => checksModel(REPORT.papers, REPORT.comparisons, REFERENCES, PRESETS), []);
  return (
    <div className={styles.body}>
      <header className={styles.head}>
        <div>
          <h2 id="checks-title" className={styles.title}>
            How levtrap is checked
          </h2>
          <p className={styles.lead} data-testid="checks-summary">
            {plural(model.papers.length, "paper", "papers")} compared: {model.agree} {model.agree === 1 ? "agrees" : "agree"}, {model.differ}{" "}
            {model.differ === 1 ? "differs" : "differ"}. Differences are shown, with why.
          </p>
        </div>
        <button type="button" className={ui.iconButton} aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      {model.papers.map((p) => (
        <PaperCheck key={p.ids[0]} paper={p} onOpen={onOpenPreset} />
      ))}
      <section className={styles.section} data-testid="checks-repeat">
        <h3 className={styles.heading}>Repeat a check</h3>
        <ol className={styles.steps}>
          <li>Open the setup.</li>
          <li>Read the numbers in the results (More numbers has the rest) and compare them with the paper&apos;s column.</li>
          <li>File → Copy as Python gives the same numbers in code.</li>
        </ol>
        <a href={VALIDATION_URL} target="_blank" rel="noreferrer" data-testid="checks-validation">
          Every check, on the Validation page
        </a>
      </section>
    </div>
  );
}

function PaperCheck({ paper, onOpen }: { paper: CheckedPaper; onOpen(id: PresetId): void }) {
  const preset = paper.preset ? presetById(paper.preset) : undefined;
  const testId = `checks-paper-${paper.ids[0]}`;
  return (
    <section className={styles.section} data-testid={testId} data-agrees={paper.agrees}>
      <div className={styles.paperHead}>
        <h3 className={styles.heading}>
          {paper.url ? (
            <a href={paper.url} target="_blank" rel="noreferrer">
              {paper.citation}
            </a>
          ) : (
            paper.citation
          )}
        </h3>
        <span className={`${ui.tag} ${styles.status}`} data-tone={paper.agrees ? "checked" : "differs"}>
          {paper.agrees ? "Agrees" : "Differs"}
        </span>
      </div>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Quantity</th>
            <th scope="col">Paper</th>
            <th scope="col">levtrap</th>
            <th scope="col">
              <span className={styles.srOnly}>Agrees</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {paper.spheres.map((s) => (
            <Fragment key={s.id}>
              {s.label && (
                <tr>
                  <th scope="rowgroup" colSpan={4} className={styles.sphere}>
                    {s.label}
                  </th>
                </tr>
              )}
              {s.rows.map((r, i) => (
                <tr key={i} data-agrees={r.agrees}>
                  <th scope="row">{r.label}</th>
                  <td>{r.paper}</td>
                  <td>{r.levtrap}</td>
                  <td className={styles.mark} aria-label={r.agrees ? "agrees" : "differs"}>
                    {r.agrees ? "✓" : "✗"}
                  </td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
      {paper.notes.map((n) => (
        <p key={n} className={styles.note}>
          {n}
        </p>
      ))}
      {preset ? (
        <button type="button" className={ui.button} onClick={() => onOpen(preset.id)} data-testid={`${testId}-open`} title={`Load the ${preset.name} preset`}>
          Open this setup
        </button>
      ) : (
        <p className={styles.note}>No preset yet.</p>
      )}
    </section>
  );
}
