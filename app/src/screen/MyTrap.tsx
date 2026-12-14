"use client";

/**
 * "My trap" (#143): type a setup in as a paper's table gives it, fit the
 * power to a frequency measured on one's own trap, and see how much a real
 * objective changes the ideal lens's numbers. The steps are in mytrap.ts.
 */
import { useEffect, useRef, useState } from "react";
import type { Engine } from "../engine/client.ts";
import type { BeamField, Polarisation, Setup } from "../engine/types.ts";
import { MATERIAL_NAMES } from "../engine/materials.ts";
import { formatNumber, formatSI } from "../lib/format.ts";
import { calibratePower, calibrationNote, DEFAULT_TABLE, hasIdealLens, objectiveRange, setupFromTable, type ObjectiveRange, type PaperTable, type Solve } from "./mytrap.ts";
import { AXES, formProblem, reproduce, TEBBENJOHANNS_FORM, type Axis, type PaperForm, type Reproduction } from "./paper.ts";
import { setLensUnknown } from "./plots/spreadStore.ts";
import { subscripts } from "../validation/report.ts";
import { NumberField, SelectField } from "./ui/fields.tsx";
import { Icon } from "./ui/Icon.tsx";
import ui from "./ui/ui.module.css";
import styles from "./MyTrap.module.css";

export interface MyTrapProps {
  open: boolean;
  setup: Setup;
  engine: (() => Engine) | null;
  onClose(): void;
  /** a setup typed in: opened as an edit */
  onLoad(setup: Setup): void;
  /** the power fitted: the setup, and the sentence the screen keeps while it is on screen */
  onCalibrated(setup: Setup, note: string): void;
  /** open the Checks panel (#272: from a paper levtrap is checked against) */
  onChecks?(): void;
  /**
   * The setup with the power as typed, when the one on screen has a fitted power (#143): the range
   * over a real objective is taken at it. null or absent: the power on screen is the one typed.
   */
  typed?: Setup | null;
}

export function MyTrap({ open, setup, engine, onClose, onLoad, onCalibrated, onChecks, typed = null }: MyTrapProps) {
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
      aria-labelledby="mytrap-title"
      data-testid="mytrap"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open && <Body setup={setup} engine={engine} onClose={onClose} onLoad={onLoad} onCalibrated={onCalibrated} onChecks={onChecks} typed={typed} />}
    </dialog>
  );
}

function Body({ setup, engine, onClose, onLoad, onCalibrated, onChecks, typed = null }: Omit<MyTrapProps, "open">) {
  const solve: Solve | null = engine ? (s, start) => engine().solve(s, [], { start }) : null;
  return (
    <div className={styles.body}>
      <header className={styles.head}>
        <div>
          <h2 id="mytrap-title" className={styles.title}>
            My trap
          </h2>
          <p className={styles.lead}>
            Reproduce a paper, or anchor the numbers to your own trap. An ideal lens is the stiffest focus there is: real objectives give 20–50 % lower frequencies at the same power.
          </p>
        </div>
        <button type="button" className={ui.iconButton} aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <TypeIn solve={solve} onLoad={onLoad} onCalibrated={onCalibrated} onChecks={onChecks} onClose={onClose} />
      <Calibrate setup={setup} solve={solve} onCalibrated={onCalibrated} />
      <Range setup={typed ?? setup} fitted={typed !== null} solve={solve} />
    </div>
  );
}

type Linear = Extract<Polarisation, string>;
const POLARISATIONS: { value: Linear; label: string }[] = [
  { value: "x", label: "Linear x" },
  { value: "y", label: "Linear y" },
  { value: "circular+", label: "Circular +" },
  { value: "circular-", label: "Circular −" },
];

const NOT_STATED = "Not stated";

/**
 * Reproduce a paper (#272): its table, laid out as a paper gives it, where the power at the focus and the lens's
 * filling can be "not stated"; the frequencies it measured; and levtrap's prediction beside them, ratios first.
 */
function TypeIn({
  solve,
  onLoad,
  onCalibrated,
  onChecks,
  onClose,
}: {
  solve: Solve | null;
  onLoad(setup: Setup): void;
  onCalibrated(setup: Setup, note: string): void;
  onChecks?(): void;
  onClose(): void;
}) {
  const [form, setForm] = useState<PaperForm>({ table: DEFAULT_TABLE, powerStated: true, lensStated: true, measured: { x: null, y: null, z: null }, calibrateOn: "x" });
  const [example, setExample] = useState(false);
  const [state, setState] = useState<{ busy: boolean; result: Reproduction | null; error: string | null }>({ busy: false, result: null, error: null });
  const t = form.table;
  const change = (patch: Partial<PaperForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    setState({ busy: false, result: null, error: null });
    setExample(false);
  };
  const set = (patch: Partial<PaperTable>) => change({ table: { ...form.table, ...patch } });
  const problem = formProblem(form);
  const run = async () => {
    if (!solve) return;
    setState({ busy: true, result: null, error: null });
    try {
      setState({ busy: false, result: await reproduce(form, solve), error: null });
    } catch (e) {
      setState({ busy: false, result: null, error: e instanceof Error ? e.message : String(e) });
    }
  };
  const use = () => {
    const r = state.result;
    // a lens not stated: How sure? brackets it with the lens model (#273)
    setLensUnknown(!form.lensStated);
    if (!r) return onLoad(setupFromTable(form.table));
    if (form.powerStated) return onLoad(r.setup);
    const f = form.measured[form.calibrateOn]!;
    onCalibrated(r.setup, `The power is fitted, not stated in the paper: ${formatSI(r.powers[0], "W", 3)} gives f_${form.calibrateOn} = ${formatSI(f, "Hz", 4)}, as measured. The other numbers are predicted from it.`);
    onClose();
  };
  return (
    <section className={styles.section} aria-labelledby="mytrap-typein" data-testid="mytrap-paper">
      <h3 id="mytrap-typein" className={styles.heading}>
        1 · Type in a paper&apos;s setup, or yours
      </h3>
      <p className={styles.note}>
        As a paper&apos;s parameter table gives it: one beam, one sphere. Papers rarely state the power at the focus or how the lens is filled: mark them not stated, and levtrap calibrates the power on one measured frequency and shows
        the range over the two lens models.{" "}
        <button
          type="button"
          className={styles.link}
          onClick={() => {
            setForm(TEBBENJOHANNS_FORM);
            setState({ busy: false, result: null, error: null });
            setExample(true);
          }}
          data-testid="mytrap-example"
        >
          Fill in an example: Tebbenjohanns et al. 2021
        </button>
      </p>
      <div className={styles.grid}>
        <NumberField id="mt-wavelength" label="Wavelength" value={t.wavelength} quantity="length" unit="nm" check={(v) => (v > 0 ? null : "Must be positive.")} onCommit={(v) => set({ wavelength: v })} />
        <div>
          <NumberField id="mt-power" label="Power at the focus" value={t.power} quantity="power" unit="mW" disabled={!form.powerStated} check={(v) => (v > 0 ? null : "Must be positive.")} onCommit={(v) => set({ power: v })} />
          <label className={styles.notStated}>
            <input type="checkbox" checked={!form.powerStated} onChange={(e) => change({ powerStated: !e.target.checked })} data-testid="mt-power-unstated" /> {NOT_STATED}: calibrate it
          </label>
        </div>
        <NumberField id="mt-NA" label="NA" value={t.NA} quantity="number" check={(v) => (v > 0 && v < (t.water ? 1.33 : 1) ? null : `Between 0 and ${t.water ? "1.33" : "1"}.`)} onCommit={(v) => set({ NA: v })} />
        <div>
          <NumberField
            id="mt-filling"
            label="Filling"
            value={t.filling ?? 0}
            quantity="number"
            disabled={!form.lensStated}
            check={(v) => (v >= 0 && v <= 10 ? null : "From 0 to 10.")}
            onCommit={(v) => set({ filling: v > 0 ? v : null })}
            note="Beam radius over the pupil's; 0 for the Gaussian of the NA."
          />
          <label className={styles.notStated}>
            <input type="checkbox" checked={!form.lensStated} onChange={(e) => change({ lensStated: !e.target.checked })} data-testid="mt-lens-unstated" /> {NOT_STATED}: show the range
          </label>
        </div>
        <SelectField<Linear> id="mt-polarisation" label="Polarisation" value={t.polarisation as Linear} options={POLARISATIONS} onChange={(polarisation) => set({ polarisation })} />
        <SelectField id="mt-material" label="Material" value={t.material} options={MATERIAL_NAMES.map((m) => ({ value: m, label: m }))} onChange={(material) => set({ material })} />
        <NumberField id="mt-diameter" label="Diameter" value={t.diameter} quantity="length" unit="nm" check={(v) => (v > 0 ? null : "Must be positive.")} onCommit={(v) => set({ diameter: v })} />
        <SelectField id="mt-medium" label="Medium" value={t.water ? "water" : "gas"} options={[{ value: "gas", label: "Gas (N₂)" }, { value: "water", label: "Water" }]} onChange={(m) => set({ water: m === "water" })} />
        {!t.water && <NumberField id="mt-pressure" label="Pressure" value={t.pressure} quantity="pressure" unit="mbar" check={(v) => (v >= 0 ? null : "Must not be negative.")} onCommit={(v) => set({ pressure: v })} />}
      </div>
      <p className={styles.note}>Measured in the paper (0: not given):</p>
      <div className={styles.row}>
        {AXES.map((a) => (
          <NumberField
            key={a}
            id={`mt-measured-${a}`}
            label={`f_${a}`}
            value={form.measured[a] ?? 0}
            quantity="frequency"
            unit="kHz"
            check={(v) => (v >= 0 ? null : "Must not be negative.")}
            onCommit={(v) => change({ measured: { ...form.measured, [a]: v > 0 ? v : null } })}
          />
        ))}
        {!form.powerStated && (
          <SelectField<Axis> id="mt-calibrate-on" label="Calibrate on" value={form.calibrateOn} options={AXES.map((a) => ({ value: a, label: `f_${a}` }))} onChange={(calibrateOn) => change({ calibrateOn })} />
        )}
      </div>
      <div className={styles.row}>
        <button type="button" className={`${ui.button} ${styles.primary}`} disabled={!solve || !!problem || state.busy} onClick={() => void run()} data-testid="mytrap-reproduce">
          {state.busy ? "Computing…" : "Compare with the paper"}
        </button>
        <button type="button" className={ui.button} onClick={use} data-testid="mytrap-load">
          Use this setup
        </button>
      </div>
      {problem && <p className={styles.note}>{problem}</p>}
      {state.error && (
        <p className={styles.status} data-error role="alert">
          {state.error}
        </p>
      )}
      {state.result && <Comparison result={state.result} checked={example} onChecks={onChecks} />}
    </section>
  );
}

const pct = (x: number | null) => (x == null ? "—" : `${x >= 0 ? "+" : "−"}${formatNumber(Math.abs(x) * 100, 2)} %`);

/** The paper's numbers beside levtrap's (#272): ratios first, the number the power was calibrated on marked. */
function Comparison({ result, checked, onChecks }: { result: Reproduction; checked: boolean; onChecks?(): void }) {
  const ranged = result.rows.some((r) => r.range);
  const show = (ratio: boolean, v: number | null) => (v == null ? "—" : ratio ? formatNumber(v, 3) : formatSI(v, "Hz", 3));
  return (
    <div data-testid="mytrap-comparison">
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col" />
            <th scope="col">Paper</th>
            <th scope="col">levtrap</th>
            {ranged && <th scope="col">Over the lens models</th>}
            <th scope="col">Difference</th>
          </tr>
        </thead>
        <tbody>
          {result.rows.map((r) => (
            <tr key={r.quantity} data-testid={`mytrap-row-${r.quantity.replace(/ /g, "")}`} data-calibrated={r.calibrated || undefined}>
              <th scope="row">
                {subscripts(r.quantity).map((s, i) => (
                  <span key={i}>
                    {s.base}
                    {s.sub && <sub>{s.sub}</sub>}
                  </span>
                ))}
              </th>
              <td>{show(r.ratio, r.paper)}</td>
              <td>{show(r.ratio, r.levtrap)}</td>
              {ranged && <td>{r.range ? `${show(r.ratio, r.range[0])} – ${show(r.ratio, r.range[1])}` : "—"}</td>}
              <td>{r.calibrated ? "calibrated" : pct(r.difference)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={styles.note}>The ratios come first: they do not depend on the power. {result.notes.join(" ")}</p>
      {checked && onChecks && (
        <p className={styles.note}>
          levtrap is checked against this paper:{" "}
          <button type="button" className={styles.link} onClick={onChecks} data-testid="mytrap-checks">
            see it in Checks
          </button>
          .
        </p>
      )}
    </div>
  );
}

/** Fit the power to one measured frequency. */
function Calibrate({ setup, solve, onCalibrated }: { setup: Setup; solve: Solve | null; onCalibrated(setup: Setup, note: string): void }) {
  const [axis, setAxis] = useState<"x" | "y" | "z">("x");
  const [frequency, setFrequency] = useState(100e3);
  const [state, setState] = useState<{ busy: boolean; text: string | null; error: boolean }>({ busy: false, text: null, error: false });
  const beams = setup.trap.fields.some((f) => f.kind === "beam");
  const run = async () => {
    if (!solve) return;
    setState({ busy: true, text: "Fitting the power: a few solves…", error: false });
    try {
      const c = await calibratePower(setup, axis, frequency, solve);
      const note = calibrationNote(axis, frequency, c);
      setState({ busy: false, text: c.converged ? note : `${note} (not converged within ${c.steps} solves: check the trap)`, error: !c.converged });
      onCalibrated(c.setup, note);
    } catch (e) {
      setState({ busy: false, text: e instanceof Error ? e.message : String(e), error: true });
    }
  };
  return (
    <section className={styles.section} aria-labelledby="mytrap-calibrate">
      <h3 id="mytrap-calibrate" className={styles.heading}>
        2 · Calibrate to a frequency you measured
      </h3>
      <p className={styles.note}>levtrap scales every beam&apos;s power by one factor until this frequency matches, and predicts the rest from there. The power is then fitted, and the screen says so.</p>
      <div className={styles.row}>
        <SelectField<"x" | "y" | "z">
          id="mt-axis"
          label="Along"
          value={axis}
          options={[
            { value: "x", label: "x" },
            { value: "y", label: "y" },
            { value: "z", label: "z" },
          ]}
          onChange={setAxis}
        />
        <NumberField id="mt-frequency" label="Measured frequency" value={frequency} quantity="frequency" unit="kHz" check={(v) => (v > 0 ? null : "Must be positive.")} onCommit={setFrequency} onDraft={(v) => v != null && setFrequency(v)} />
        <button type="button" className={`${ui.button} ${styles.primary}`} disabled={!solve || !beams || state.busy} onClick={() => void run()} data-testid="mytrap-calibrate">
          Fit the power
        </button>
      </div>
      {!beams && <p className={styles.note}>This setup has no beam to scale.</p>}
      {state.text && (
        <p className={styles.status} data-error={state.error || undefined} role="status" data-testid="mytrap-calibrated">
          {state.text}
        </p>
      )}
    </section>
  );
}

/** The beams' powers as the range says them: "200 mW", or "100 mW + 50 mW". */
const beamPowers = (setup: Setup) =>
  setup.trap.fields
    .filter((f): f is BeamField => f.kind === "beam")
    .map((b) => formatSI(b.power, "W", 3))
    .join(" + ");

/** The ideal lens's frequencies beside a typical real objective's range. */
function Range({ setup, fitted, solve }: { setup: Setup; fitted: boolean; solve: Solve | null }) {
  const [state, setState] = useState<{ busy: boolean; range: ObjectiveRange | null; error: string | null }>({ busy: false, range: null, error: null });
  const applies = hasIdealLens(setup);
  const run = async () => {
    if (!solve) return;
    setState({ busy: true, range: null, error: null });
    try {
      setState({ busy: false, range: await objectiveRange(setup, solve), error: null });
    } catch (e) {
      setState({ busy: false, range: null, error: e instanceof Error ? e.message : String(e) });
    }
  };
  const r = state.range;
  const span = (v: [number, number] | null | undefined, f: (x: number) => string) => (v ? `${f(v[0])} – ${f(v[1])}` : "no stable trap");
  return (
    <section className={styles.section} aria-labelledby="mytrap-range">
      <h3 id="mytrap-range" className={styles.heading}>
        3 · The range over a real objective
      </h3>
      <p className={styles.note}>
        The ideal lens beside an objective of the same NA, its pupil filled 0.7 to 1.0, with 0 to 0.1 waves rms of spherical aberration (a 3 × 3 grid, nine solves). The ratios do not depend on the power: they show what the
        optics leave uncertain even after a calibration.
      </p>
      {fitted && (
        <p className={styles.note} data-testid="mytrap-range-typed">
          At the power typed, {beamPowers(setup)}, not the fitted one: the range shows what the optics leave uncertain at the power you gave.
        </p>
      )}
      <button type="button" className={ui.button} disabled={!solve || !applies || state.busy} onClick={() => void run()} data-testid="mytrap-range">
        {state.busy ? "Computing…" : "Compute the range"}
      </button>
      {!applies && <p className={styles.note}>The range needs an ideal lens given by its NA.</p>}
      {state.error && (
        <p className={styles.status} data-error role="alert">
          {state.error}
        </p>
      )}
      {r && (
        <table className={styles.table} data-testid="mytrap-range-table">
          <thead>
            <tr>
              <th scope="col" />
              <th scope="col">Ideal lens</th>
              <th scope="col">Real objective</th>
            </tr>
          </thead>
          <tbody>
            {Object.keys(r.ideal).map((n) => (
              <tr key={n}>
                <th scope="row">f_{n}</th>
                <td>{formatSI(r.ideal[n], "Hz")}</td>
                <td>{span(r.range[n], (v) => formatSI(v, "Hz"))}</td>
              </tr>
            ))}
            {Object.keys(r.range)
              .filter((k) => k.includes("/"))
              .map((k) => {
                const [a, b] = k.split("/");
                const ideal = r.ideal[a] && r.ideal[b] ? r.ideal[a]! / r.ideal[b]! : null;
                return (
                  <tr key={k}>
                    <th scope="row">
                      f_{a} / f_{b}
                    </th>
                    <td>{formatNumber(ideal, 3)}</td>
                    <td>{span(r.range[k], (v) => formatNumber(v, 3))}</td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      )}
    </section>
  );
}
