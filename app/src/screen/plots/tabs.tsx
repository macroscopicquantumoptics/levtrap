"use client";

/**
 * The drawer's tabs. Each asks the engine for what it draws, and only while
 * it is open: Forces and Potential the force cuts (and the dipole overlay on
 * request), Radiation the pattern. Heating and Spectrum draw from the result
 * the strip already has; Sweep runs one solve per value, on demand.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Engine } from "../../engine/client.ts";
import { isAbortError } from "../../engine/client.ts";
import type { LensResult, Pattern, Result, Setup, Want } from "../../engine/types.ts";
import { formatKelvin, formatNumber, formatSci, formatSI } from "../../lib/format.ts";
import { plainNotation } from "../../lib/notation.ts";
import { toFieldText } from "../../lib/units.ts";
import { answerFromError } from "../answer.ts";
import { sourceOf, useAnswer } from "../hooks.ts";
import type { Provenance } from "../../lib/version.ts";
import { canonical, environmentOf, pressureText, subscript } from "../model.ts";
import { NumberField, SelectField } from "../ui/fields.tsx";
import { Notation } from "../ui/Notation.tsx";
import ui from "../ui/ui.module.css";
import { atTrapNA, axisCuts, collectedAgainstNA, harmonic, heatingCurves, informationAgainstNA, LENS_DIRECTIONS, polarCut, potential, trapLensNote, type LensDirection } from "./data.ts";
import { Plot, type PlotSeries, type Tone } from "./Plot.tsx";
import { PolarPlot } from "./PolarPlot.tsx";
import { spectrum } from "./spectrum.ts";
import { waveRange, wavefrontPixels, weightedRms } from "./wavefront.ts";
import { LIQUID_HEATING, LIQUID_SPECTRUM, LIQUID_TEMPERATURE, radiationUnavailable } from "./availability.ts";
import { riseText, temperatureCurve } from "./temperature.ts";
import {
  defaultRange,
  followFrom,
  INFO_DIRECTIONS,
  INFORMATION,
  infoCollector,
  informationOutput,
  isSideLens,
  jumpsAt,
  logByDefault,
  MAX_POINTS,
  naLadder,
  OUTPUTS,
  pointsOf,
  runsAt,
  stabilityEdges,
  sweepParams,
  sweepRows,
  sweepValues,
  twoTrapsAt,
  unstableRuns,
  withLens,
  type InfoAxis,
  type InfoChoice,
  type SweepOutput,
  type SweepParam,
  type SweepRow,
} from "./sweep.ts";
import { download, plotCsv } from "./export.ts";
import { axisPoints, axisSentence, mapRange, NO_PAUL, regionEdges, samePoint } from "./stability.ts";
import { PythonDialog, type PythonText } from "../files/PythonDialog.tsx";
import { sweepPythonScript, sweptUnit } from "../files/sweepPython.ts";
import styles from "./tabs.module.css";

export interface TabProps {
  setup: Setup;
  engine: (() => Engine) | null;
  /** use the presets' recorded results */
  recorded: boolean;
}

/** The sweep's Python, in the dialog of "Copy as Python" (#120). */
const SWEEP_PYTHON: PythonText = {
  title: "Copy the sweep as Python",
  lead: "This sweep, computed with the levtrap package: for each value, whether the trap is stable and the plotted numbers, written to a CSV.",
  testId: "sweep-python-dialog",
};

const tone = (name: string): Tone => (name === "x" || name === "y" || name === "z" ? name : "ink");

/** A tab with nothing to draw says why, in a sentence. */
export function Note({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={styles.note} data-testid="tab-note">
      <p className={styles.noteTitle}>{title}</p>
      <p className={styles.noteText}>{children}</p>
    </div>
  );
}

/** What a tab shows while its data is on the way, or when it cannot have it. */
function waiting(title: string, answer: ReturnType<typeof useAnswer>, what: string): ReactNode | null {
  if (answer.answer.result) return null;
  if (answer.answer.notice) return <Note title={title}>{answer.answer.notice.text}</Note>;
  return (
    <Note title={title}>
      <span className={styles.busy}>Computing {what}…</span>
    </Note>
  );
}

// --- Forces -----------------------------------------------------------------------------

export function ForcesTab({ setup, engine, recorded }: TabProps) {
  const [dipole, setDipole] = useState(false);
  const light = setup.trap.fields.some((f) => f.kind === "beam");
  const solving = useAnswer(setup, engine, recorded, dipole && light ? ["dipole"] : ["curves"]);
  const wait = waiting("Forces", solving, dipole ? "the force in the dipole approximation" : "the force curves");
  const result = solving.answer.result;
  const toggle = light && (
    <label className={styles.check}>
      <input type="checkbox" checked={dipole} onChange={(e) => setDipole(e.target.checked)} data-testid="forces-dipole" />
      Dipole approximation
    </label>
  );
  if (wait || !result) return wait;
  const cuts = axisCuts(result);
  if (!cuts.length) return <Note title="Forces">The force curves were not computed for this result.</Note>;
  const series: PlotSeries[] = cuts.flatMap((c) => [
    { id: c.name, label: `along ${c.name}`, tone: tone(c.name), points: c.s.map((s, i) => [s, c.force[i]] as [number, number]) },
    ...(c.dipole ? [{ id: `${c.name}-dipole`, label: `along ${c.name}, dipole`, tone: tone(c.name), dashed: true, points: c.s.map((s, i) => [s, c.dipole![i]] as [number, number]) }] : []),
  ]);
  return (
    <div className={styles.tab} data-pending={solving.pending || undefined}>
      <Plot
        id="forces"
        title={dipole ? "Force along each eigen-axis: Mie theory, and the dipole approximation dashed" : "Force along each eigen-axis, through the equilibrium"}
        x={{ label: "Displacement from the equilibrium", unit: "m" }}
        y={{ label: "Force", unit: "N" }}
        series={series}
        at="from the equilibrium"
        dashed="dipole approximation"
        controls={toggle}
        source={solving.source}
      />
    </div>
  );
}

// --- Potential ----------------------------------------------------------------------------

export function PotentialTab({ setup, engine, recorded }: TabProps) {
  const solving = useAnswer(setup, engine, recorded, ["curves"]);
  const wait = waiting("Potential", solving, "the force curves");
  const result = solving.answer.result;
  if (wait || !result) return wait;
  const T = environmentOf(setup).temperature;
  const cuts = axisCuts(result);
  if (!cuts.length) return <Note title="Potential">The force curves were not computed for this result.</Note>;
  const series: PlotSeries[] = cuts.flatMap((c) => {
    const U = potential(c.s, c.force, T);
    const out: PlotSeries[] = [{ id: c.name, label: `along ${c.name}`, tone: tone(c.name), points: c.s.map((s, i) => [s, U[i]] as [number, number]) }];
    if (c.stiffness && c.stiffness > 0) {
      const H = harmonic(c.s, c.stiffness, T);
      out.push({ id: `${c.name}-harmonic`, label: `along ${c.name}, harmonic`, tone: tone(c.name), dashed: true, points: c.s.map((s, i) => [s, H[i]] as [number, number]) });
    }
    return out;
  });
  return (
    <div className={styles.tab} data-pending={solving.pending || undefined}>
      <Plot
        id="potential"
        title={`Potential along each eigen-axis in k_{B}T at ${formatNumber(T, 3, true)} K; the harmonic trap of the same stiffness dashed`}
        x={{ label: "Displacement from the equilibrium", unit: "m" }}
        y={{ label: "Potential", unit: "", display: { unit: "k_{B}T", factor: 1 } }}
        series={series}
        fitTo={cuts.map((c) => c.name)}
        dashed="harmonic, same stiffness"
        at="from the equilibrium"
        source={solving.source}
      />
    </div>
  );
}

// --- Heating --------------------------------------------------------------------------------

/** Heating and Spectrum draw from the strip's result; `source` is where it came from, for their CSVs. */
interface ResultTabProps {
  setup: Setup;
  result: Result | null;
  source?: Provenance | null;
}

export function HeatingTab({ setup, result, source }: ResultTabProps) {
  const [table, setTable] = useState(false);
  if (!result) return <Note title="Heating">The heating rates appear here once the trap is computed.</Note>;
  const h = heatingCurves(result, setup);
  if (!h || !h.modes.length) {
    return <Note title="Heating">{result.liquid ? LIQUID_HEATING : result.rates ? "There is no stable trap: no mode to heat." : "Heating rates are computed for traps with a beam. This trap has no light."}</Note>;
  }
  const env = environmentOf(setup);
  const series: PlotSeries[] = h.modes.flatMap((m) => [
    { id: m.name, label: `along ${m.name}`, tone: tone(m.name), points: h.pressure.map((p, i) => [p, m.total[i]] as [number, number]) },
    { id: `${m.name}-recoil`, label: `along ${m.name}, recoil alone`, tone: tone(m.name), dashed: true, points: [[h.pressure[0], m.recoil] as [number, number], [h.pressure[h.pressure.length - 1], m.recoil] as [number, number]] },
  ]);
  const toggle = (
    <button type="button" className={ui.button} aria-pressed={table} onClick={() => setTable((t) => !t)} data-testid="heating-rates-toggle">
      {table ? "Against pressure" : `At ${pressureText(env.pressure)}`}
    </button>
  );
  if (table) return <HeatingTable setup={setup} result={result} toggle={toggle} />;
  return (
    <div className={styles.tab} data-testid="heating">
      <Plot
        id="heating"
        title={`Reheating against the pressure of ${subscript(env.gas)} at ${formatNumber(env.temperature, 3, true)} K; dots where photon recoil and the gas heat equally${h.spiralsBelow != null ? "; shaded where the curl outgrows the gas damping" : ""}`}
        x={{ label: "Pressure", unit: "Pa", log: true, display: { unit: "mbar", factor: 100 } }}
        y={{ label: "Reheating", unit: "", log: true, display: { unit: "phonons/s", factor: 1 } }}
        series={series}
        fitTo={h.modes.map((m) => m.name)}
        dashed="photon recoil alone"
        markers={[
          { x: h.now, label: `now: ${pressureText(h.now)}` },
          ...(h.spiralsBelow != null && Number.isFinite(h.spiralsBelow) ? [{ x: h.spiralsBelow, label: `spirals out below ${pressureText(h.spiralsBelow)}` }] : []),
        ]}
        bands={
          h.spiralsBelow != null
            ? [{ from: h.pressure[0], to: Math.min(h.spiralsBelow, h.pressure[h.pressure.length - 1]), label: "the particle spirals out" }]
            : []
        }
        dots={h.modes
          .filter((m) => m.crossover != null)
          .map((m) => ({ x: m.crossover!, y: 2 * m.recoil, tone: tone(m.name), label: `along ${m.name}: recoil exceeds gas heating below ${pressureText(m.crossover!)}` }))}
        controls={toggle}
        source={source}
      />
    </div>
  );
}

/**
 * The particle's temperature against the pressure (#160): how hot the light
 * it absorbs makes it, the material's limit across the plot, and the
 * pressures below which it is passed shaded. The curve is the engine's
 * (levtrap.thermal); it is a lower bound.
 */
export function TemperatureTab({ setup, result, source }: ResultTabProps) {
  if (!result) return <Note title="Temperature">The particle&apos;s temperature appears here once the trap is computed.</Note>;
  const th = result.thermal;
  if (!th) return <Note title="Temperature">{result.liquid ? LIQUID_TEMPERATURE : "The particle heats up from the light it absorbs. This trap has no light."}</Note>;
  const env = environmentOf(setup);
  const c = temperatureCurve(th, env.pressure);
  // a particle that barely absorbs (silica at 1064 nm): a flat line at the gas temperature says nothing; words do (#218)
  if (c.negligible)
    return (
      <div className={styles.tab} data-testid="temperature" data-negligible="">
        <Note title="No noticeable heating">
          {`The light this particle absorbs warms it by at most ${riseText(Math.max(th.rise, ...c.points.map(([, t]) => t - th.gas_temperature)))} above the gas, at any pressure from ${pressureText(c.points[0][0])} to ${pressureText(c.points[c.points.length - 1][0])}: its temperature is the gas's, ${formatNumber(th.gas_temperature, 3, true)} K. A material that absorbs more (a metal, silicon, or a custom k) shows its temperature against the pressure here.`}
        </Note>
      </div>
    );
  const series: PlotSeries[] = [
    { id: "temperature", label: "particle temperature, at least", tone: "light", points: c.points },
    ...(c.limit ? [{ id: "limit", label: `where it ${c.limit.what}`, tone: "ink" as Tone, dashed: true, points: c.limit.points }] : []),
  ];
  const lo = c.points[0][0];
  return (
    <div className={styles.tab} data-testid="temperature">
      <Plot
        id="temperature"
        title={`Particle temperature against the pressure of ${subscript(env.gas)} at ${formatNumber(env.temperature, 3, true)} K: a lower bound. ${c.sentence}`}
        x={{ label: "Pressure", unit: "Pa", log: true, display: { unit: "mbar", factor: 100 } }}
        y={{ label: "Temperature", unit: "", display: { unit: "K", factor: 1 } }}
        series={series}
        fitTo={["temperature", ...(c.limit ? ["limit"] : [])]}
        dashed={c.limit ? `where it ${c.limit.what}` : undefined}
        markers={[{ x: c.now, label: `now: ${pressureText(c.now)}` }]}
        bands={c.limit?.below != null ? [{ from: lo, to: c.limit.below, label: `it ${c.limit.what}` }] : []}
        source={source}
      />
    </div>
  );
}

/** The rates at the setup's pressure, as before D5. */
function HeatingTable({ setup, result, toggle }: { setup: Setup; result: Result; toggle: ReactNode }) {
  const rates = result.rates!;
  const env = environmentOf(setup);
  return (
    <div className={styles.heating} data-testid="heating">
      <div className={styles.heatingHead}>
        <p className={styles.heatingTitle}>
          Heating rates in phonons per second, at {pressureText(env.pressure)} of {subscript(env.gas)} and {formatNumber(env.temperature, 3, true)} K
        </p>
        {toggle}
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Axis</th>
              <th scope="col">Gas collisions</th>
              <th scope="col">Photon recoil</th>
              <th scope="col">Total</th>
              <th scope="col">Oscillations before one phonon</th>
              <th scope="col">Recoil exceeds gas below</th>
            </tr>
          </thead>
          <tbody>
            {rates.modes.map((m) => (
              <tr key={m.name}>
                <th scope="row">
                  <span className={styles.key} data-axis={m.name} aria-hidden="true" /> {m.name}
                </th>
                <td>{formatSci(m.gas_heating)}</td>
                <td>{formatSci(m.recoil_heating)}</td>
                <td>{formatSci(m.reheating)}</td>
                <td>{formatSci(m.coherent_oscillations)}</td>
                <td>{m.crossover_pressure == null ? "—" : `${toFieldText(m.crossover_pressure, "pressure", "mbar", 2)} mbar`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// --- Stability (a Paul trap's Mathieu a and q, #120) -----------------------------------------

export function StabilityTab({ setup, result, source }: ResultTabProps) {
  if (!setup.trap.fields.some((f) => f.kind === "paul")) return <Note title="Stability">{NO_PAUL}</Note>;
  if (!result) return <Note title="Stability">The stability map appears here once the trap is computed.</Note>;
  const points = axisPoints(result);
  if (!points) return <Note title="Stability">This result has no Mathieu a and q.</Note>;
  const qMax = mapRange(points);
  const { lower, upper } = regionEdges(qMax);
  const hybrid = points.some((p) => p.light !== undefined);
  return (
    // the sentences under the map scroll into view where the drawer is short (a phone), so the map keeps its height
    <div className={`${styles.tab} ${styles.scrolls}`} data-testid="stability">
      <Plot
        id="stability"
        title="Where each axis of the Paul trap sits in its first stability region (Mathieu a against |q|)"
        x={{ label: "Mathieu |q|", unit: "" }}
        y={{ label: "Mathieu a", unit: "" }}
        series={[
          { id: "b1", label: "upper edge b₁(q)", tone: "ink", points: upper },
          { id: "a0", label: "lower edge a₀(q)", tone: "ink", points: lower },
        ]}
        region={{ lower: "a0", upper: "b1", label: "stable", at: [0.3, 0.3] }}
        dots={points.filter((p) => Math.abs(p.q) <= qMax).map((p) => ({ x: Math.abs(p.q), y: p.a, tone: p.axis, label: hybrid ? `along ${p.axis}, the RF alone` : `along ${p.axis}` }))}
        exportDots
        at="|q|"
        source={source}
      />
      <p className={styles.atTrap} data-testid="stability-axes">
        {samePoint(points)
          .map((g) => axisSentence(g, qMax))
          .join(" ")}
        {hybrid && " With light, the dots place the RF's own a and q; the verdict judges each axis by its full a."}
      </p>
    </div>
  );
}

// --- Spectrum --------------------------------------------------------------------------------

/** The Spectrum's feedback field, with its subscript (lib/notation.ts) */
const FEEDBACK = "Feedback damping γ_{fb}/2π";

export function SpectrumTab({ setup, result, source }: ResultTabProps) {
  const [table, setTable] = useState(false);
  // feedback damping, as the linewidth it adds, γ_fb / 2π [Hz]; the same on every mode
  const [feedback, setFeedback] = useState(0);
  if (!result) return <Note title="Spectrum">The spectrum appears here once the trap is computed.</Note>;
  const s = spectrum(result, 2 * Math.PI * feedback);
  if (!s) {
    return (
      <Note title="Spectrum">
        {result.liquid ? LIQUID_SPECTRUM : result.rates ? "There is no stable trap: no mode to oscillate." : "The spectrum needs the heating rates, which are computed for traps with a beam. This trap has no light."}
      </Note>
    );
  }
  const env = environmentOf(setup);
  const controls = (
    <div className={styles.sweepControls} data-testid="spectrum-controls">
      <NumberField
        id="spectrum-feedback"
        label={<Notation text={FEEDBACK} />}
        name={plainNotation(FEEDBACK)}
        value={feedback}
        quantity="frequency"
        unit="Hz"
        check={(v) => (v >= 0 ? null : "0 or more: feedback damps.")}
        onCommit={setFeedback}
      />
      <button type="button" className={ui.button} aria-pressed={table} onClick={() => setTable((t) => !t)} data-testid="spectrum-table-toggle">
        {table ? "Spectrum" : "Occupation"}
      </button>
    </div>
  );
  const cooled = feedback > 0 ? `, feedback adding ${toFieldText(feedback, "frequency", "Hz", 3)} Hz of linewidth` : "";
  if (table) {
    return (
      <div className={styles.heating} data-testid="spectrum">
        <div className={styles.heatingHead}>
          <p className={styles.heatingTitle}>
            Each mode in its steady state at {pressureText(env.pressure)} and {formatNumber(env.temperature, 3, true)} K{cooled}
          </p>
        </div>
        {controls}
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Axis</th>
                <th scope="col">Frequency</th>
                <th scope="col">Linewidth γ/2π</th>
                <th scope="col">Phonons</th>
                <th scope="col">
                  <Notation text="T_{eff}" />
                </th>
                <th scope="col">rms displacement</th>
              </tr>
            </thead>
            <tbody>
              {s.modes.map((m) => (
                <tr key={m.name} data-testid={`spectrum-row-${m.name}`}>
                  <th scope="row">
                    <span className={styles.key} data-axis={m.name} aria-hidden="true" /> {m.name}
                  </th>
                  <td>{formatSI(m.frequency, "Hz")}</td>
                  <td>{formatSI(m.linewidth, "Hz")}</td>
                  <td>{formatSci(m.occupation)}</td>
                  <td>{formatKelvin(m.temperature)}</td>
                  <td>{formatSI(m.rms, "m")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }
  const series: PlotSeries[] = s.modes.map((m) => ({ id: m.name, label: `along ${m.name}`, tone: tone(m.name), points: s.frequency.map((f, i) => [f, m.psd[i]] as [number, number]) }));
  return (
    <div className={styles.tab} data-testid="spectrum">
      <Plot
        id="spectrum"
        title={`Displacement spectrum at ${pressureText(env.pressure)}${cooled}; each peak's area is k_{B}T_{eff}/(mΩ²)`}
        x={{ label: "Frequency", unit: "Hz" }}
        y={{ label: "Displacement PSD", unit: "m²/Hz", log: true, display: { unit: "m²/Hz", factor: 1 } }}
        series={series}
        markers={s.modes.map((m) => ({ x: m.frequency, label: `${m.name}: ${formatSI(m.frequency, "Hz", 3)}, T_{eff} ${formatKelvin(m.temperature)}` }))}
        controls={controls}
        source={source}
      />
    </div>
  );
}

// --- Wavefront --------------------------------------------------------------------------------

export function WavefrontTab({ setup, engine, recorded }: TabProps) {
  const realLens = setup.trap.fields.some((f) => f.kind === "beam" && f.focus.kind === "asphere");
  const solving = useAnswer(setup, engine, recorded, ["lens"], realLens);
  if (!realLens) return <Note title="Wavefront">The wavefront error is traced for a real lens: choose Lens → Type → Asphere 354330-C.</Note>;
  const wait = waiting("Wavefront", solving, "the rays through the lens");
  const lenses = (solving.answer.result?.lenses ?? []).filter((l) => l.wavefront);
  if (wait) return wait;
  if (!lenses.length) return <Note title="Wavefront">The wavefront was not traced for this result.</Note>;
  return (
    <div className={styles.wavefronts} data-pending={solving.pending || undefined} data-testid="wavefront">
      {lenses.map((l) => (
        <WavefrontMap key={l.field} lens={l} name={lenses.length > 1 ? `Lens ${l.field + 1}` : "The lens"} />
      ))}
    </div>
  );
}

function WavefrontMap({ lens, name }: { lens: LensResult; name: string }) {
  const wf = lens.wavefront!;
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const range = waveRange(wf);
  const rms = weightedRms(wf);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const img = wavefrontPixels(wf, range);
    const off = document.createElement("canvas");
    off.width = img.width;
    off.height = img.height;
    off.getContext("2d")!.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.imageSmoothingEnabled = true;
    // y up: the first row of the map at the bottom
    ctx.save();
    ctx.translate(0, c.height);
    ctx.scale(1, -1);
    ctx.drawImage(off, 0, 0, c.width, c.height);
    ctx.restore();
  }, [wf, range]);
  const half = (wf.x[wf.x.length - 1] - wf.x[0]) / 2;
  return (
    <figure className={styles.wavefrontFigure}>
      <canvas ref={canvas} width={240} height={240} className={styles.wavefrontCanvas} role="img" aria-label={`${name}: wavefront error map, rms ${formatNumber(rms, 3)} waves`} data-testid={`wavefront-map-${lens.field}`} />
      <figcaption className={styles.wavefrontCaption}>
        <p className={styles.noteTitle}>{name}: wavefront error about its best focus</p>
        <p className={styles.noteText}>
          Across the beam on the lens, ±{formatSI(half, "m", 2, true)} (x right, y up): how far each ray&apos;s wave runs ahead of (red) or behind (blue) a perfect
          spherical wave converging on the focus. Tilt and defocus are taken out: the focus moved instead.
        </p>
        <dl className={styles.wavefrontNumbers} data-testid={`wavefront-numbers-${lens.field}`}>
          <dt>rms</dt>
          <dd>{formatNumber(rms, 3)} λ</dd>
          <dt>scale</dt>
          <dd>
            <span className={styles.wavefrontScale} aria-hidden="true" /> −{formatNumber(range, 2)} to +{formatNumber(range, 2)} λ
          </dd>
        </dl>
        <p className={styles.noteText}>The rms is weighted by the beam&apos;s intensity, as in the lens&apos;s readout; the map shows where the beam is above 1 % of its peak.</p>
      </figcaption>
    </figure>
  );
}

// --- Radiation -------------------------------------------------------------------------------

/** The Radiation tab; it hands the pattern up once it is computed, for the results export (#75). */
export function RadiationTab({ setup, engine, recorded, onPattern }: TabProps & { onPattern?(setup: Setup, pattern: Pattern): void }) {
  const light = setup.trap.fields.some((f) => f.kind === "beam");
  const solving = useAnswer(setup, engine, recorded, ["pattern"], light);
  type View = "pattern" | "collection" | "information";
  const [view, setView] = useState<View>("pattern");
  const [direction, setDirection] = useState<LensDirection>("backward");
  const pattern = solving.answer.result?.pattern;
  const fresh = !solving.pending && pattern ? pattern : null;
  useEffect(() => {
    if (fresh && onPattern) onPattern(setup, fresh);
  }, [fresh, setup, onPattern]);
  if (!light) return <Note title="Radiation">There is no light in this trap, so nothing is scattered.</Note>;
  const wait = waiting("Radiation", solving, "the radiation pattern");
  if (wait) return wait;
  if (!pattern) return <Note title="Radiation">The radiation pattern was not computed for this result.</Note>;
  const { theta, phi } = pattern.grid;
  const choose = (
    <SelectField<View>
      id="radiation-view"
      label="Show"
      value={view}
      options={[
        { value: "pattern", label: "Where the light goes" },
        { value: "collection", label: "Light collected" },
        { value: "information", label: "Position information" },
      ]}
      onChange={setView}
    />
  );
  if (view === "pattern") {
    const xz = polarCut(theta, phi, pattern.scattered, "xz");
    const yz = polarCut(theta, phi, pattern.scattered, "yz");
    return (
      <div className={styles.tab} data-pending={solving.pending || undefined}>
        <PolarPlot
          id="radiation"
          title="Scattered power per solid angle, in two planes through the beam axis (z, up)"
          unit="W/sr"
          series={[
            { id: "xz", label: "x-z plane", tone: "x", angle: xz.angle, value: xz.value },
            { id: "yz", label: "y-z plane", tone: "y", angle: yz.angle, value: yz.value },
          ]}
          controls={<span className={styles.controls}>{choose}</span>}
          source={solving.source}
        />
      </div>
    );
  }
  const NA = pattern.NA;
  const curve = (values: number[] | null) => (values ?? []).map((v, i) => [NA[i], v] as [number, number]);
  const lens = LENS_DIRECTIONS.find((d) => d.value === direction) ?? LENS_DIRECTIONS[0];
  const percent = (v: number) => `${formatNumber(100 * v, 2, true)} %`;
  const trapNA = pattern.trap_NA ? formatNumber(pattern.trap_NA, 2, true) : "";
  // which beam's NA that is, when there are several (#97)
  const lensNote = trapLensNote(pattern, setup);
  const atLens = `At the trapping lens's NA ${trapNA}${lensNote ? ` (${lensNote})` : ""}`;
  let series: PlotSeries[];
  let atTrap: string | null = null;
  if (view === "collection") {
    // forward and backward, and the two together: the cones do not overlap for NA ≤ n, so the fractions add (#75)
    series = [
      { id: "forward", label: "forward (+z)", tone: "a", points: curve(collectedAgainstNA(pattern, "forward")) },
      { id: "backward", label: "backward (−z)", tone: "b", points: curve(collectedAgainstNA(pattern, "backward")) },
      { id: "both", label: "forward + backward", tone: "ink", points: curve(collectedAgainstNA(pattern, "both")) },
    ];
    const [b, f, both] = (["backward", "forward", "both"] as const).map((d) => atTrapNA(pattern, d));
    if (b && f && both)
      atTrap = `${atLens}: the trapping lens collects ${percent(b.collection)} of the scattered light looking back, a lens of the same NA opposite it ${percent(f.collection)}, the two together ${percent(both.collection)}.`;
  } else {
    series = (["x", "y", "z"] as const).map((ax) => ({
      id: ax,
      // the title names the lens; the legend names the axis, as the other plots do
      label: `along ${ax}`,
      tone: ax,
      points: curve(informationAgainstNA(pattern, direction, ax)),
    }));
    const at = atTrapNA(pattern, direction);
    if (at) {
      const who = direction === "backward" ? "the trapping lens collects" : direction === "forward" ? "a forward lens of the same NA collects" : "the trapping lens and a forward lens of the same NA collect";
      atTrap = `${atLens}, ${who} this share of the position information: x ${percent(at.information.x)}, y ${percent(at.information.y)}, z ${percent(at.information.z)}.`;
    }
  }
  const controls = (
    <span className={styles.controls}>
      {choose}
      {view === "information" && (
        <SelectField<LensDirection>
          id="radiation-direction"
          label="Lens"
          value={direction}
          options={LENS_DIRECTIONS.map((d) => ({ value: d.value, label: d.label }))}
          onChange={setDirection}
        />
      )}
    </span>
  );
  return (
    <div className={styles.tab} data-pending={solving.pending || undefined}>
      <Plot
        id="radiation"
        title={
          view === "collection"
            ? "Fraction of the scattered power a lens of each NA collects"
            : `Fraction of the position information ${lens.phrase} collects (Tebbenjohanns et al., PRA 100, 043821)`
        }
        x={{ label: "Collection NA", unit: "" }}
        y={{ label: view === "collection" ? "Collected" : "Information collected", unit: "" }}
        series={series}
        markers={pattern.trap_NA ? [{ x: pattern.trap_NA, label: `trapping lens: NA ${trapNA}` }] : []}
        controls={controls}
        source={solving.source}
      />
      {atTrap && (
        <p className={styles.atTrap} data-testid="radiation-at-trap">
          {atTrap}
        </p>
      )}
    </div>
  );
}

// --- Sweep -------------------------------------------------------------------------------------

interface SweepRun {
  key: string;
  param: string;
  output: string;
  /** the blocks each solve computed */
  want: Want[];
  xs: number[];
  /** per value: the result, or null if it failed */
  results: (Result | null)[];
  /**
   * per value, when following: a fresh search's result, to say where it
   * finds another trap (#138); undefined where it was not run (not
   * following, or the followed trap vanished and the engine searched afresh)
   */
  fresh: (Result | null | undefined)[];
  done: boolean;
  error?: string;
  /** ISO 8601: when the engine returned the latest value; the CSV's first line says it (#111) */
  computed?: string;
}

export function SweepTab({ setup, engine, name = "This setup", initialParam }: TabProps & { name?: string; initialParam?: string }) {
  const params = sweepParams(setup);
  const [paramId, setParamId] = useState(initialParam ?? params[0]?.id ?? "");
  const param = params.find((p) => p.id === paramId) ?? params[0];
  const [range, setRange] = useState<Record<string, [number, number]>>({});
  const [from, to] = range[param.id] ?? defaultRange(param, setup);
  const [count, setCount] = useState(13);
  // typed values not yet applied: Run applies them (#138)
  const [pending, setPending] = useState<{ from?: number | null; to?: number | null; count?: number | null }>({});
  const [log, setLog] = useState<Record<string, boolean>>({});
  // log spacing starts on only over a decade or more (#72); the box overrides it
  const isLog = log[param.id] ?? logByDefault(from, to);
  const [outputId, setOutputId] = useState("frequencies");
  // the information output (#79): which lens, along which axis, at which NA (null: the trapping lens's)
  const [info, setInfo] = useState<InfoChoice>({ direction: "backward", axis: "all", NA: null });
  const output = outputId === INFORMATION.id ? informationOutput(info) : OUTPUTS.find((o) => o.id === outputId)!;
  const noPattern = radiationUnavailable(setup);
  const nMedium = environmentOf(setup).medium_index;
  const [follow, setFollow] = useState(true);
  const [run, setRun] = useState<SweepRun | null>(null);
  const [python, setPython] = useState(false);
  const ctrl = useRef<AbortController | null>(null);
  const setupKey = canonical(setup);

  // a sweep belongs to its setup: a new setup stops it and clears it
  useEffect(() => {
    return () => ctrl.current?.abort();
  }, [setupKey]);
  if (run && !run.key.startsWith(`${setupKey}|`)) setRun(null);

  if (!engine) return <Note title="Sweep">This preview has no engine, so it cannot sweep.</Note>;

  const start = async () => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    // the values typed and not yet applied are the ones to run (#138)
    const [f, t] = [pending.from ?? from, pending.to ?? to];
    const n = pointsOf(pending.count ?? count);
    if (pending.from != null || pending.to != null) setRange((r) => ({ ...r, [param.id]: [f, t] }));
    if (pending.count != null) setCount(n);
    setPending({});
    const xs = sweepValues(f, t, n, isLog);
    const key = `${setupKey}|${param.id}|${f}|${t}|${n}|${isLog}`;
    const results: (Result | null)[] = [];
    const fresh: (Result | null | undefined)[] = [];
    const want = output.want ?? [];
    setRun({ key, param: param.id, output: outputId, want, xs, results: [], fresh: [], done: false });
    for (const v of xs) {
      if (c.signal.aborted) return;
      const at = param.set(setup, v);
      try {
        // continuation: start from the last stable equilibrium, so the sweep follows one trap
        const r = await engine().solve(at, want, { signal: c.signal, start: follow ? followFrom(results) : null });
        results.push(r);
        // and a fresh search beside it, which may find another trap (#138); where the followed
        // trap vanished the engine has already searched afresh
        let other: Result | null | undefined;
        if (follow && r.followed && !r.followed.jumped) {
          try {
            other = await engine().solve(at, want, { signal: c.signal, start: null });
          } catch (err) {
            if (isAbortError(err)) return;
            other = null;
          }
        }
        fresh.push(other);
      } catch (err) {
        if (isAbortError(err)) return;
        // one value the engine refuses does not end the sweep: it is a gap
        results.push(null);
        fresh.push(undefined);
        if (results.length === 1) setRun((r) => r && { ...r, error: answerFromError(err, at).notice?.text });
      }
      const computed = new Date().toISOString();
      setRun((r) => (r && r.key === key ? { ...r, results: [...results], fresh: [...fresh], computed } : r));
    }
    setRun((r) => (r && r.key === key ? { ...r, done: true } : r));
  };
  const cancel = () => {
    ctrl.current?.abort();
    setRun((r) => r && { ...r, done: true });
  };

  const running = run !== null && !run.done;
  const twoTraps = run ? twoTrapsAt(run.xs, run.results, run.fresh).length : 0;
  const controls = (
    <div className={styles.sweepControls} data-testid="sweep-controls">
      <SelectField id="sweep-param" label="Sweep" value={param.id} options={params.map((p) => ({ value: p.id, label: p.label }))} onChange={setParamId} />
      <NumberField
        key={`${param.id}-from`}
        id="sweep-from"
        label="From"
        value={from}
        quantity={param.quantity}
        unit={param.unit}
        check={param.check}
        onCommit={(v) => (setRange((r) => ({ ...r, [param.id]: [v, to] })), setPending((p) => ({ ...p, from: null })))}
        onDraft={(v) => setPending((p) => ({ ...p, from: v }))}
      />
      <NumberField
        key={`${param.id}-to`}
        id="sweep-to"
        label="To"
        value={to}
        quantity={param.quantity}
        unit={param.unit}
        check={param.check}
        onCommit={(v) => (setRange((r) => ({ ...r, [param.id]: [from, v] })), setPending((p) => ({ ...p, to: null })))}
        onDraft={(v) => setPending((p) => ({ ...p, to: v }))}
      />
      <NumberField
        id="sweep-count"
        label="Points"
        value={count}
        quantity="number"
        // more than the limit are cut to it, and the limit is said beside the field (#138)
        check={(v) => (v >= 1.5 ? null : "At least 2 points.")}
        onCommit={(v) => (setCount(pointsOf(v)), setPending((p) => ({ ...p, count: null })))}
        onDraft={(v) => setPending((p) => ({ ...p, count: v }))}
        note={`At most ${MAX_POINTS}.`}
      />
      <label className={styles.check}>
        <input type="checkbox" checked={isLog} onChange={(e) => setLog((l) => ({ ...l, [param.id]: e.target.checked }))} data-testid="sweep-log" />
        Log spacing
      </label>
      <label className={styles.check} title="Start each value from the trap found at the one before, and mark where it vanished">
        <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} data-testid="sweep-follow" />
        Follow one trap
      </label>
      <SelectField
        id="sweep-output"
        label="Plot"
        value={outputId}
        options={[...OUTPUTS.map((o) => ({ value: o.id, label: o.label })), { value: INFORMATION.id, label: INFORMATION.label, disabled: noPattern !== null }]}
        onChange={setOutputId}
      />
      {outputId === INFORMATION.id && (
        <>
          <SelectField<InfoChoice["direction"]>
            id="sweep-info-lens"
            label="Lens"
            value={info.direction}
            options={INFO_DIRECTIONS}
            onChange={(direction) => setInfo((i) => withLens(i, direction, nMedium))}
          />
          <SelectField<InfoAxis>
            id="sweep-info-axis"
            label="Along"
            value={info.axis}
            options={[
              { value: "all", label: "x, y and z" },
              { value: "x", label: "x" },
              { value: "y", label: "y" },
              { value: "z", label: "z" },
            ]}
            onChange={(axis) => setInfo((i) => ({ ...i, axis }))}
          />
          <SelectField
            id="sweep-info-na"
            label="NA"
            value={info.NA === null ? "trap" : String(info.NA)}
            // a side lens has no value at the trapping lens's NA, only on the ladder (#97)
            options={[{ value: "trap", label: "The trapping lens's", disabled: isSideLens(info.direction) }, ...naLadder(nMedium).map((na) => ({ value: String(na), label: formatNumber(na, 3, true) }))]}
            onChange={(v) => setInfo((i) => ({ ...i, NA: v === "trap" ? null : Number(v) }))}
          />
        </>
      )}
      {running ? (
        <button type="button" className={ui.button} onClick={cancel} data-testid="sweep-cancel">
          Cancel
        </button>
      ) : (
        <button type="button" className={`${ui.button} ${styles.primary}`} onClick={() => void start()} data-testid="sweep-run">
          Run
        </button>
      )}
      <button type="button" className={ui.button} onClick={() => setPython(true)} data-testid="sweep-python" title="The script that runs this sweep with the levtrap package and writes a CSV">
        Copy as Python
      </button>
      {run && (
        <span className={styles.progress} data-testid="sweep-progress" role="status">
          {running ? `${run.results.length} of ${run.xs.length}` : run.results.length < run.xs.length ? `Stopped at ${run.results.length} of ${run.xs.length}` : `${run.xs.length} solves`}
          {jumpsAt(run.xs, run.results).length > 0 && ` · the trap jumped ${jumpsAt(run.xs, run.results).length}× (the followed trap vanished; marked)`}
          {edgeLine(run, params.find((p) => p.id === run.param) ?? param)}
          {twoTraps > 0 && ` · two traps exist at ${twoTraps === 1 ? "1 value" : `${twoTraps} values`}: a fresh search finds another (dashed)`}
          <progress max={run.xs.length} value={run.results.length} />
        </span>
      )}
    </div>
  );

  let plot: ReactNode = (
    <Note title="Sweep">
      Choose an input and a range, and Run: the engine computes the trap at each value, following one trap from value to value; where it vanishes, a line marks the jump. The unstable values are shaded. Each value takes about a second.
    </Note>
  );
  const missing = (output.want ?? []).filter((w) => !(run?.want ?? []).includes(w));
  if (outputId === INFORMATION.id && noPattern) {
    plot = <Note title="Sweep">{noPattern}</Note>;
  } else if (run && run.results.length && missing.length) {
    plot = <Note title="Sweep">This sweep did not compute the radiation pattern at each value. Run it again to plot the information collected.</Note>;
  } else if (run && run.results.length) {
    const swept = params.find((p) => p.id === run.param) ?? param;
    const done = run.xs.slice(0, run.results.length);
    const names = new Map<string, [number, number][]>();
    run.results.forEach((r, i) => {
      if (!r) return;
      for (const { name, value } of output.read(r, swept.set(setup, done[i]))) {
        if (!names.has(name)) names.set(name, []);
        if (value != null) names.get(name)!.push([done[i], value]);
      }
    });
    const stable = run.results.map((r) => Boolean(r?.stable));
    // where a fresh search finds another trap, its values dashed beside the followed one's (#138)
    const two = twoTrapsAt(done, run.results, run.fresh);
    const others = new Map<string, [number, number][]>();
    if (two.length)
      run.results.forEach((r, i) => {
        const src = run.fresh[i] ?? r;
        if (!src?.stable) return;
        for (const { name, value } of output.read(src, swept.set(setup, done[i]))) {
          if (!others.has(name)) others.set(name, []);
          if (value != null) others.get(name)!.push([done[i], value]);
        }
      });
    // every value was computed by the engine; the CSV names it and the time of the latest value
    const first = run.results.find((r) => r);
    const sweepSource = first ? sourceOf({ result: first, origin: "engine", notice: null, computed: run.computed }, engine().status) : null;
    const unit = swept.quantity === "number" ? "" : swept.quantity === "charge" ? "e" : swept.quantity === "temperature" ? "K" : siUnit(swept.quantity);
    const xAxis =
      swept.quantity === "pressure"
        ? { label: swept.label, unit: "Pa", log: isLogRun(run), display: { unit: "mbar", factor: 100 } }
        : swept.quantity === "phase"
          ? { label: swept.label, unit: "rad", log: isLogRun(run), display: { unit: "π rad", factor: Math.PI } }
          : swept.quantity === "density"
            ? // kg/m³ takes no SI prefix: "2.2 kkg/m³" would not read (#120)
              { label: swept.label, unit: "kg/m³", log: isLogRun(run), display: { unit: "kg/m³", factor: 1 } }
            : { label: swept.label, unit, log: isLogRun(run) };
    plot = (
      <Plot
        id="sweep"
        title={output.id === INFORMATION.id ? `Fraction of the position information ${infoCollector(info)} collects, against ${swept.label}` : `${output.label}${output.display ? ` in ${output.display}` : ""} against ${swept.label}`}
        x={xAxis}
        y={output.unit ? { label: output.label, unit: output.unit } : { label: output.label, unit: "", display: { unit: output.display ?? "", factor: 1 } }}
        series={[
          ...[...names].map(([name, points]) => ({ id: name, label: names.size > 1 || output.id === INFORMATION.id ? `along ${name}` : output.label, tone: tone(name), points })),
          ...[...others].map(([name, points]) => ({ id: `${name}-other`, label: `${names.size > 1 ? `along ${name}` : output.label}, fresh search`, tone: tone(name), dashed: true, points })),
        ]}
        dashed={two.length ? "a fresh search's trap" : undefined}
        bands={[
          ...unstableRuns(done, stable).map(([a, b]) => ({ from: a, to: b, label: "no stable trap" })),
          ...runsAt(done, two).map(([a, b]) => ({ from: a, to: b, label: "two traps" })),
        ]}
        markers={[
          // where the trap starts or stops holding, with its value (#199)
          ...stabilityEdges(done, run.results.map((r) => (r ? r.stable : null))).map((e) => ({ x: e.x, label: edgeText(e, swept) })),
          // one label for the jumps, on the first; the others are lines alone, so the labels do not crowd (#216)
          ...jumpsAt(done, run.results).map((x, i, all) => ({ x, label: i ? "" : all.length > 1 ? `${all.length} jumps` : "jump" })),
        ]}
        source={sweepSource}
      />
    );
  }
  const outputLabel = output.id === INFORMATION.id ? `Fraction of the position information ${infoCollector(info)} collects` : output.label;
  return (
    <div className={styles.sweep} data-testid="sweep">
      {controls}
      <PythonDialog
        open={python}
        text={SWEEP_PYTHON}
        code={python ? sweepPythonScript({ setup, name, param, from, to, count, log: isLog, follow, output, outputLabel }) : ""}
        onClose={() => setPython(false)}
      />
      {run?.error && (
        <p className={styles.error} role="alert">
          Some values could not be computed: {run.error}
        </p>
      )}
      <div className={`${styles.tab} ${styles.sweepPlot}`}>{plot}</div>
      {run && run.results.length > 0 && !missing.length && !(outputId === INFORMATION.id && noPattern) && (
        <SweepTable run={run} output={output} setup={setup} param={params.find((p) => p.id === run.param) ?? param} source={sourceOf({ result: run.results.find((r) => r) ?? null, origin: "engine", notice: null, computed: run.computed }, engine().status)} />
      )}
    </div>
  );
}

/**
 * The sweep's numbers, shown under the plot (#138): each value's equilibrium,
 * whether it is the same trap as the value before, where a fresh search finds
 * another, and the plotted quantity; with a button for the CSV.
 */
function SweepTable({ run, output, setup, param, source }: { run: SweepRun; output: SweepOutput; setup: Setup; param: SweepParam; source: Provenance | null }) {
  const xs = run.xs.slice(0, run.results.length);
  const rows = sweepRows(xs, run.results, run.fresh, (r, x) => output.read(r, param.set(setup, x)));
  const names = [...new Set(rows.flatMap((r) => Object.keys(r.values)))];
  const anyOther = rows.some((r) => r.other);
  const unit = output.unit || (output.display ? plainNotation(output.display) : "");
  const xUnit = sweptUnit(param);
  const header = [
    `${param.label} [${xUnit || "1"}]`,
    "stable",
    "equilibrium x [m]",
    "equilibrium y [m]",
    "equilibrium z [m]",
    "same trap as the value before",
    ...(anyOther ? ["other trap x [m]", "other trap y [m]", "other trap z [m]"] : []),
    ...names.map((n) => `${plainNotation(output.label)}${names.length > 1 ? ` along ${n}` : ""} [${unit || "1"}]`),
    ...(anyOther ? names.map((n) => `${plainNotation(output.label)}${names.length > 1 ? ` along ${n}` : ""} at the other trap [${unit || "1"}]`) : []),
  ];
  const same = (r: SweepRow) => (r.jumped === null ? "" : r.jumped ? "no: it vanished" : "yes");
  const csvRows = rows.map((r) => [
    r.x,
    r.stable ? "true" : "false",
    ...(r.equilibrium ?? [null, null, null]),
    same(r),
    ...(anyOther ? (r.other ?? [null, null, null]) : []),
    ...names.map((n) => r.values[n] ?? null),
    ...(anyOther ? names.map((n) => r.otherValues[n] ?? null) : []),
  ]);
  // an SI prefix only where one reads ("2.20 kkg/m³" would not)
  const show = (v: number | null | undefined, u: string) =>
    u === "Pa" ? `${formatSci(v)} Pa` : ["m", "W", "Hz", "V", "K", "s"].includes(u) ? formatSI(v, u, 3) : `${formatNumber(v, 3)}${u ? ` ${u}` : ""}`;
  return (
    <div className={styles.sweepTable} data-testid="sweep-table">
      <div className={styles.heatingHead}>
        <p className={styles.heatingTitle}>The numbers</p>
        <button type="button" className={ui.button} onClick={() => download("levtrap-sweep.csv", new Blob([plotCsv(header, csvRows, source)], { type: "text/csv" }))} data-testid="sweep-csv">
          Download CSV
        </button>
      </div>
      <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="The sweep's numbers">
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{param.label}</th>
              <th scope="col">Equilibrium (x, y, z)</th>
              <th scope="col">Same trap as before</th>
              {anyOther && <th scope="col">Other trap (x, y, z)</th>}
              {names.map((n) => (
                <th key={n} scope="col">
                  <Notation text={`${names.length > 1 ? n : output.label}${output.display ? ` [${output.display}]` : ""}`} />
                </th>
              ))}
              {anyOther &&
                names.map((n) => (
                  <th key={`${n}-other`} scope="col">
                    {names.length > 1 ? n : "value"} at the other trap
                  </th>
                ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} data-two={r.other ? "" : undefined}>
                <th scope="row">{show(r.x, xUnit)}</th>
                <td>{r.stable && r.equilibrium ? r.equilibrium.map((c) => formatSI(c, "m", 3)).join(", ") : "no stable trap"}</td>
                <td>{same(r) || "—"}</td>
                {anyOther && <td>{r.other ? r.other.map((c) => formatSI(c, "m", 3)).join(", ") : "—"}</td>}
                {names.map((n) => (
                  <td key={n}>{show(r.values[n], output.unit)}</td>
                ))}
                {anyOther &&
                  names.map((n) => (
                    <td key={`${n}-other`}>{r.other ? show(r.otherValues[n], output.unit) : "—"}</td>
                  ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const isLogRun = (run: SweepRun) => run.key.endsWith("|true");

/** A swept value as the plot's axis reads it: pressure in mbar, a phase in π rad, an SI prefix where one reads. */
function sweptValueText(v: number, quantity: string): string {
  if (quantity === "pressure") return `${formatSci(v / 100, 2)} mbar`;
  if (quantity === "phase") return `${formatNumber(v / Math.PI, 2, true)} π rad`;
  if (quantity === "density") return `${formatNumber(v, 3, true)} kg/m³`;
  if (quantity === "number") return formatNumber(v, 3, true);
  if (quantity === "charge") return `${formatNumber(v, 3, true)} e`;
  return formatSI(v, quantity === "temperature" ? "K" : siUnit(quantity), 3, true);
}

/**
 * An edge of stability as a plot marker says it (#199): "stable up to 310 nm",
 * and a radius with its diameter too, since spheres are sold by their diameter.
 */
function edgeText(e: { x: number; holds: "below" | "above" }, swept: Pick<SweepParam, "id" | "quantity">): string {
  const value = sweptValueText(e.x, swept.quantity);
  const diameter = swept.id === "particle-radius" ? ` (diameter ${sweptValueText(2 * e.x, swept.quantity)})` : "";
  return `${e.holds === "below" ? "stable up to" : "stable from"} ${value}${diameter}`;
}

/** The progress line's note of the edges: " · stable up to 310 nm (diameter 620 nm)". */
function edgeLine(run: SweepRun, swept: SweepParam): string {
  const done = run.xs.slice(0, run.results.length);
  const edges = stabilityEdges(done, run.results.map((r) => (r ? r.stable : null)));
  return edges.length ? ` · ${edges.map((e) => edgeText(e, swept)).join(", ")}` : "";
}

function siUnit(q: string): string {
  return { length: "m", power: "W", frequency: "Hz", voltage: "V", pressure: "Pa" }[q] ?? "";
}
