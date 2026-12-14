"use client";

/**
 * "How sure?" (#159): solve the setup again with each uncertain input at the
 * low and then the high end of its range, the others as given, and show per
 * number its range and which input moves it most. Opt-in: two solves per
 * input, run on demand; the table fills as the solves come in and the strip
 * shows each frequency's range once it is there.
 */
import { useEffect, useRef, useState } from "react";
import type { Engine } from "../../engine/client.ts";
import { isAbortError } from "../../engine/client.ts";
import type { Result, Setup } from "../../engine/types.ts";
import { formatNumber, formatSI } from "../../lib/format.ts";
import { canonical } from "../model.ts";
import ui from "../ui/ui.module.css";
import { hasLensModel, LENS_NOTE, spreadInputs, spreadTable, type SpreadInput, type SpreadRow, type SpreadTable } from "./spread.ts";
import { setLensUnknown, setSpread, useLensUnknown, useSpread } from "./spreadStore.ts";
import styles from "./tabs.module.css";

/** A value in its unit: "227 kHz", "386 kT", "301 K", "95 nm", "1.45". */
export function spreadValue(v: number | null, unit: string): string {
  if (v === null) return "no trap";
  if (unit === "Hz" || unit === "m" || unit === "W") return formatSI(v, unit, 3);
  if (unit === "kT" || unit === "K" || unit === "kg/m^3") return `${formatNumber(v, 3)} ${unit === "kg/m^3" ? "kg/m³" : unit}`;
  return formatNumber(v, 3);
}

function inputRange(i: Omit<SpreadInput, "setups" | "words">): string {
  if (i.id.startsWith("lens:")) return `the Gaussian of the NA (as given) against the ideal objective filled to ${Number(i.low.toPrecision(3))} to ${Number(i.high.toPrecision(3))}`;
  if (i.unit === "") return `${formatNumber(i.low, 3)} to ${formatNumber(i.high, 3)}`;
  return `${spreadValue(i.low, i.unit)} to ${spreadValue(i.high, i.unit)}`;
}

/** The swing of one input on one output, as a fraction of the largest swing on it (1 where it loses the trap). */
function share(row: SpreadRow, b: SpreadRow["by"][number]): number {
  const swing = (x: SpreadRow["by"][number]) => (x.low === null || x.high === null ? Infinity : Math.max(Math.abs(x.low - row.value), Math.abs(x.high - row.value)));
  const top = Math.max(...row.by.map(swing).filter(Number.isFinite), 0);
  const s = swing(b);
  return !Number.isFinite(s) ? 1 : top > 0 ? s / top : 0;
}

export function SpreadTab({ setup, engine }: { setup: Setup; engine: (() => Engine) | null }) {
  const lensUnknown = useLensUnknown();
  const lensModel = hasLensModel(setup);
  const inputs = spreadInputs(setup, { lens: lensUnknown && lensModel });
  const table = useSpread(setup);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  const key = canonical(setup);
  useEffect(() => () => ctrl.current?.abort(), [key]);

  if (!engine) {
    return (
      <div className={styles.note}>
        <p className={styles.noteTitle}>How sure?</p>
        <p className={styles.noteText}>This preview has no engine, so it cannot vary the inputs.</p>
      </div>
    );
  }

  const run = async () => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setRunning(true);
    setError(null);
    try {
      const base = await engine().solve(setup, [], { signal: c.signal, start: null });
      const ends: [Result | null, Result | null][] = [];
      setSpread(setup, spreadTable(base, inputs, ends));
      for (const inp of inputs) {
        const pair: (Result | null)[] = [];
        for (const s of inp.setups) {
          try {
            pair.push(await engine().solve(s, [], { signal: c.signal, start: null }));
          } catch (err) {
            if (isAbortError(err)) throw err;
            pair.push(null); // an end the engine refuses: no trap there
          }
        }
        ends.push(pair as [Result | null, Result | null]);
        setSpread(setup, spreadTable(base, inputs, ends));
      }
    } catch (err) {
      if (!isAbortError(err)) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (ctrl.current === c) setRunning(false);
    }
  };
  const stop = () => {
    ctrl.current?.abort();
    setRunning(false);
  };

  return (
    <div className={styles.heating} data-testid="spread">
      <div className={styles.heatingHead}>
        <p className={styles.heatingTitle}>
          How sure is each number? Each input is moved alone to the ends of its range, the others as given: a sensitivity, not an error bar.
        </p>
        {running ? (
          <button type="button" className={ui.button} onClick={stop} data-testid="spread-stop">
            Stop
          </button>
        ) : (
          <button type="button" className={`${ui.button} ${styles.primary}`} onClick={() => void run()} data-testid="spread-run">
            {table ? "Run again" : `Run (${2 * inputs.length + 1} solves)`}
          </button>
        )}
      </div>
      <p className={styles.noteText} aria-live="polite" data-testid="spread-progress">
        {error
          ? `The engine refused the setup: ${error}`
          : running && table
            ? `Solved ${table.done} of ${inputs.length} inputs…`
            : table && table.done < inputs.length
              ? `Stopped after ${table.done} of ${inputs.length} inputs.`
              : null}
      </p>
      {lensModel && (
        <label className={styles.noteText} data-testid="spread-lens" title={LENS_NOTE}>
          <input
            type="checkbox"
            checked={lensUnknown}
            onChange={(e) => {
              ctrl.current?.abort();
              setLensUnknown(e.target.checked);
            }}
            data-testid="spread-lens-unknown"
          />{" "}
          Lens not stated: add the lens model (the Gaussian of the NA, as now, against the ideal objective filled to 0.7–1.0)
        </label>
      )}
      <ul className={styles.spreadInputs} data-testid="spread-inputs">
        {inputs.map((i) => (
          <li key={i.id} title={i.note}>
            <b>{i.label}</b> {inputRange(i)}
            {i.note && <span className={styles.noteText}> ({i.note})</span>}
          </li>
        ))}
      </ul>
      {/* the ranges looked editable and are not (#218): say where they come from and where another range is set */}
      <p className={styles.noteText} data-testid="spread-fixed">
        These ranges are levtrap&apos;s, the same for every setup, around the values you gave; they cannot be changed here. For another range, sweep that input, or in Python pass your own: <code>solve(setup, spread=&#123;&quot;radius&quot;: 0.1&#125;)</code>.
      </p>
      {table && <SpreadResults table={table} />}
    </div>
  );
}

function SpreadResults({ table }: { table: SpreadTable }) {
  const label = new Map(table.inputs.map((i) => [i.id, i.label]));
  return (
    <>
      {table.flips.length > 0 && (
        <div className={styles.spreadFlips} role="status" data-testid="spread-flips">
          <b>Knife-edge:</b> the verdict changes within the ranges. {table.flips.map((f) => f.sentence).join(" ")}
        </div>
      )}
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Number</th>
              <th scope="col">Now</th>
              <th scope="col">Range</th>
              <th scope="col" className={styles.spreadBy}>Moved most by (largest first)</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(table.outputs).map(([key, row]) => (
              <tr key={key} data-testid={`spread-row-${key}`}>
                <th scope="row">{row.label}</th>
                <td>{spreadValue(row.value, row.unit)}</td>
                <td>{row.by.length ? `${spreadValue(row.low, row.unit)} – ${spreadValue(row.high, row.unit)}` : "does not move"}</td>
                <td className={styles.spreadBy}>
                  <ul className={styles.spreadBars}>
                    {row.by.map((b) => (
                      <li key={b.input}>
                        <span className={styles.spreadBar} style={{ width: `${Math.max(4, Math.round(60 * share(row, b)))}px` }} aria-hidden="true" />
                        {label.get(b.input) ?? b.input}: {spreadValue(b.low, row.unit)} to {spreadValue(b.high, row.unit)}
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
