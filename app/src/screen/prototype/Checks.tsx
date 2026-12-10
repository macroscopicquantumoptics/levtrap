"use client";
// PROTOTYPE: throwaway. "How levtrap is checked", inside the app: the benchmarks of src/validation/report.json,
// each with a link that opens the preset of the paper's setup, so the check can be repeated on screen.
import { useEffect, useRef } from "react";
import { g, paperTone, REPORT, subscripts, type Comparison, type Paper } from "../../validation/report.ts";
import { VALIDATION_URL } from "../../lib/version.ts";
import { PRESETS, type Preset } from "../presets.ts";
import { disagreementNote } from "../referenceTypes.ts";
import { formatSI } from "../../lib/format.ts";

const TONE: Record<ReturnType<typeof paperTone>, string> = { agrees: "agrees", partly: "partly agrees", disagrees: "differs", untested: "not compared yet" };

function Sub({ text }: { text: string }) {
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

/** the preset whose setup is this paper's (or a verified variation of it), if any */
function presetOf(paper: Paper): Preset | undefined {
  return PRESETS.find((p) => p.references.some((r) => r.id === paper.id && r.status === "verified")) ?? PRESETS.find((p) => p.after?.id === paper.id);
}

/** "frequency.x/frequency.y" -> "f_x / f_y" */
function quantity(q: string): string {
  return q
    .replace(/frequency\.(\w)/g, "f$1")
    .replace(/equilibrium\.(\w)/g, "rest position $1")
    .replace(/reheating\.(\w)/g, "heating $1")
    .replace("depth.kT", "depth")
    .replace("/", " / ");
}
const SI_UNITS = new Set(["Hz", "m", "K", "W", "s"]);
const value = (v: number, unit: string) => (SI_UNITS.has(unit) ? formatSI(v, unit, 3) : unit === "k_BT" ? `${g(v)} k_BT` : unit ? `${g(v)} ${unit}` : g(v));

const row = (c: Comparison) => (
  <tr key={c.quantity} data-ok={c.agrees || undefined}>
    <td>{quantity(c.quantity)}</td>
    <td>{value(c.paper, c.unit)}</td>
    <td>{value(c.levtrap, c.unit)}</td>
    <td title={`within ±${Math.round(c.tolerance * 100)} %?`}>{c.agrees ? "✓" : "✗"}</td>
  </tr>
);

export function Checks({ open, onClose, onOpenPreset }: { open: boolean; onClose(): void; onOpenPreset(preset: Preset): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const tested = REPORT.papers.filter((p) => p.tested);
  const agree = tested.filter((p) => p.agrees).length;
  return (
    <dialog ref={ref} className="pk" aria-label="How levtrap is checked" data-testid="checks" onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      {open && (
        <div className="pk-body">
          <header>
            <h2>How levtrap is checked</h2>
            <button type="button" aria-label="Close" onClick={onClose}>
              ×
            </button>
          </header>
          <p className="pk-sum">
            {tested.length} papers compared with levtrap: <b>{agree} agree</b>, <b>{tested.length - agree} differ</b>. Differences are shown, not hidden.
          </p>
          <ol className="pk-how">
            <li>Press <b>Open this setup</b>: the paper&apos;s trap is loaded here.</li>
            <li>Read the numbers in the results strip (&quot;More numbers&quot; has the rest) and compare them with the paper&apos;s column.</li>
            <li>To run it in code: File → Copy as Python gives the same numbers.</li>
          </ol>
          {tested.map((paper) => {
            const rows = REPORT.comparisons.filter((c) => c.reference === paper.id);
            const preset = presetOf(paper);
            const tone = paperTone(paper);
            const ref = preset?.references.find((r) => r.id === paper.id);
            const why = ref?.disagrees ? disagreementNote(ref) : null;
            return (
              <section key={paper.id} className="pk-paper" data-tone={tone}>
                <div className="pk-head">
                  <span className="pk-cite">{paper.url ? <a href={paper.url} target="_blank" rel="noreferrer"><Sub text={paper.citation} /></a> : <Sub text={paper.citation} />}</span>
                  <span className="pk-tone" data-tone={tone}>{TONE[tone]}</span>
                  {preset ? (
                    <button type="button" className="pk-open" data-testid={`check-open-${paper.id}`} onClick={() => onOpenPreset(preset)}>
                      Open this setup
                    </button>
                  ) : (
                    <span className="pk-none">no preset yet</span>
                  )}
                </div>
                {why && <p className="pk-why">{why}</p>}
                {rows.length > 0 && (
                  <table>
                    <thead>
                      <tr><th>Quantity</th><th>Paper</th><th>levtrap</th><th></th></tr>
                    </thead>
                    <tbody>{rows.map(row)}</tbody>
                  </table>
                )}
              </section>
            );
          })}
          <p className="pk-foot">
            <a href={VALIDATION_URL} target="_blank" rel="noreferrer">The full report</a>, with the theory checks, the tests that hold each claim and the other papers still to compare.
          </p>
        </div>
      )}
    </dialog>
  );
}
