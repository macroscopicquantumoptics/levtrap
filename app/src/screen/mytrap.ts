/**
 * Anchor the numbers to one's own trap (#143), as levtrap.calibrate does in
 * Python: type a setup in as a paper's parameter table gives it, scale the
 * power to a measured frequency, and see the range over a real objective.
 * The engine is passed in (`solve`), so the steps are tested without one.
 */
import type { BeamField, Environment, Polarisation, Result, Setup, Vec3 } from "../engine/types.ts";
import { formatNumber, formatSI } from "../lib/format.ts";

export type Solve = (setup: Setup, start: Vec3 | null) => Promise<Result>;

/** A paper's parameter table for a single-beam tweezer (#143). SI units. */
export interface PaperTable {
  wavelength: number;
  /** W, at the focus */
  power: number;
  NA: number;
  /** the beam's 1/e² radius over the objective's pupil; null: an ideal lens of that NA */
  filling: number | null;
  polarisation: Polarisation;
  material: string;
  /** m */
  diameter: number;
  /** Pa; ignored in water */
  pressure: number;
  water: boolean;
}

export const DEFAULT_TABLE: PaperTable = { wavelength: 1.064e-6, power: 0.1, NA: 0.8, filling: null, polarisation: "x", material: "SiO2", diameter: 200e-9, pressure: 1e-4, water: false };

/** The setup of a paper's table: one beam, one sphere, its environment. */
export function setupFromTable(t: PaperTable): Setup {
  const environment: Environment = t.water ? { temperature: 293.15, liquid: "water", medium_index: 1.33 } : { pressure: t.pressure, temperature: 300, gas: "N2", medium_index: 1 };
  const focus: BeamField["focus"] = t.filling != null ? { kind: "lens", NA: t.NA, filling: t.filling } : { kind: "lens", NA: t.NA };
  return {
    version: 1,
    particle: { radius: t.diameter / 2, material: t.material },
    environment,
    trap: { fields: [{ kind: "beam", id: "beam1", wavelength: t.wavelength, power: t.power, focus, mode: { type: "lg", indices: [0, 0] }, polarisation: t.polarisation }] },
  };
}

const beamsOf = (s: Setup) => s.trap.fields.filter((f): f is BeamField => f.kind === "beam");

/** Every beam's power times `factor`. */
export function scaledPower(setup: Setup, given: readonly number[], factor: number): Setup {
  let i = 0;
  const fields = setup.trap.fields.map((f) => (f.kind === "beam" ? { ...f, power: given[i++] * factor } : f));
  return { ...setup, trap: { ...setup.trap, fields } };
}

const frequencyOf = (r: Result, axis: string) => (r.stable ? (r.modes.find((m) => m.name === axis)?.frequency ?? null) : null);

export interface Calibration {
  setup: Setup;
  factor: number;
  powers: number[];
  result: Result;
  steps: number;
  converged: boolean;
}

/**
 * Scale the beams' power so the mode along `axis` has `frequency` [Hz]
 * (levtrap.calibrate.calibrate_power): the first step by (f_measured / f)²,
 * exact for light alone; then secant steps in ln f against ln P, for a
 * cavity's spring, gravity or a Paul trap. Throws when the trap is lost.
 */
export async function calibratePower(setup: Setup, axis: string, frequency: number, solve: Solve, rtol = 1e-4, maxSteps = 8): Promise<Calibration> {
  if (!(frequency > 0)) throw new Error("The measured frequency must be positive.");
  const given = beamsOf(setup).map((b) => b.power);
  if (!given.length) throw new Error("Calibration scales a beam's power: this setup has no beam.");
  let factor = 1;
  let start: Vec3 | null = null;
  const seen: [number, number][] = [];
  let last: { setup: Setup; result: Result } | null = null;
  for (let step = 1; step <= maxSteps; step += 1) {
    const s = scaledPower(setup, given, factor);
    const result = await solve(s, start);
    const f = frequencyOf(result, axis);
    if (f == null) throw new Error(`No stable trap with a frequency along ${axis} at ${formatNumber(factor, 3)} times the power.`);
    last = { setup: s, result };
    if (Math.abs(f / frequency - 1) <= rtol) return { setup: s, factor, powers: given.map((p) => p * factor), result, steps: step, converged: true };
    seen.push([Math.log(factor), Math.log(f)]);
    let slope = 0.5;
    const [a, b] = seen.slice(-2);
    if (seen.length >= 2 && a[0] !== b[0]) slope = Math.min(2, Math.max(0.1, (b[1] - a[1]) / (b[0] - a[0])));
    factor *= Math.exp((Math.log(frequency) - seen[seen.length - 1][1]) / slope);
    start = result.equilibrium;
  }
  return { setup: last!.setup, factor, powers: given.map((p) => p * factor), result: last!.result, steps: maxSteps, converged: false };
}

/** The sentence the screen keeps while the fitted setup is on it: the power was fitted, not given. */
export function calibrationNote(axis: string, frequency: number, c: Calibration): string {
  const powers = c.powers.map((p) => formatSI(p, "W", 3)).join(", ");
  return `The power is fitted, not measured: ${powers} (${formatNumber(c.factor, 3)} times the power typed) gives f_${axis} = ${formatSI(frequency, "Hz", 4)}, as measured. The other numbers are predicted from it.`;
}

/** A typical real objective (#143): pupil filled 0.7–1.0, 0–0.1 waves rms of primary spherical aberration. */
export const FILLINGS = [0.7, 0.85, 1.0] as const;
export const SPHERICAL = [0, 0.05, 0.1] as const;

/** The setup with every ideal lens given by its NA made an objective of that NA, filled and aberrated. */
export function withObjective(setup: Setup, filling: number, spherical: number): Setup {
  const fields = setup.trap.fields.map((f) => {
    if (f.kind !== "beam" || f.focus.kind !== "lens" || f.focus.NA == null) return f;
    // a filled objective maps by the sine condition: the ideal lens's mapping goes
    const focus = { ...f.focus };
    delete focus.mapping;
    return { ...f, focus: { ...focus, filling, aberration: { ...(f.focus.aberration ?? {}), spherical } } };
  });
  return { ...setup, trap: { ...setup.trap, fields } };
}

/** Whether the range over an objective applies: an ideal lens given by its NA. */
export const hasIdealLens = (setup: Setup) => beamsOf(setup).some((b) => b.focus.kind === "lens" && b.focus.NA != null);

export interface ObjectiveRange {
  ideal: Record<string, number | null>;
  corners: { filling: number; spherical: number; stable: boolean; frequencies: Record<string, number | null> }[];
  /** per mode name, and per ratio ("y/x", "z/x", "z/y"): [low, high], or null where no corner is stable */
  range: Record<string, [number, number] | null>;
}

/** The frequencies over a typical real objective beside the ideal lens's (levtrap.calibrate.objective_range). */
export async function objectiveRange(setup: Setup, solve: Solve): Promise<ObjectiveRange> {
  if (!hasIdealLens(setup)) throw new Error("The range is over an objective of the lens's NA: give an ideal lens by its NA.");
  const freqs = (r: Result) => Object.fromEntries(r.modes.map((m) => [m.name, r.stable ? m.frequency : null]));
  const base = await solve(setup, null);
  const names = base.modes.map((m) => m.name);
  const corners: ObjectiveRange["corners"] = [];
  for (const filling of FILLINGS)
    for (const spherical of SPHERICAL) {
      const r = await solve(withObjective(setup, filling, spherical), base.equilibrium);
      corners.push({ filling, spherical, stable: r.stable, frequencies: freqs(r) });
    }
  const span = (values: (number | null | undefined)[]): [number, number] | null => {
    const v = values.filter((x): x is number => x != null);
    return v.length ? [Math.min(...v), Math.max(...v)] : null;
  };
  const range: ObjectiveRange["range"] = Object.fromEntries(names.map((n) => [n, span(corners.map((c) => c.frequencies[n]))]));
  for (const [a, b] of [
    ["y", "x"],
    ["z", "x"],
    ["z", "y"],
  ])
    if (names.includes(a) && names.includes(b))
      range[`${a}/${b}`] = span(corners.map((c) => (c.frequencies[a] && c.frequencies[b] ? c.frequencies[a]! / c.frequencies[b]! : null)));
  return { ideal: freqs(base), corners, range };
}

/**
 * A calibration's powers (#143): the beams' powers as typed and as fitted, in setup order.
 * The fitted powers say which setups it still applies to.
 */
export interface FittedPowers {
  typed: number[];
  fitted: number[];
}

const beamPowersOf = (setup: Setup) => setup.trap.fields.flatMap((f) => (f.kind === "beam" ? [f.power] : []));

/** The powers of a calibration from the setup before it and after it; fitted again, the power typed stays the first. */
export function fittedPowers(before: Setup, after: Setup, earlier: FittedPowers | null): FittedPowers {
  const typed = earlier && typedPowerSetup(before, earlier) ? earlier.typed : beamPowersOf(before);
  return { typed, fitted: beamPowersOf(after) };
}

/**
 * The setup with the power as typed (#143), while its beams still carry the fitted powers: any
 * other edit (the radius, the NA) keeps it. null once a power is changed or a beam added or removed.
 */
export function typedPowerSetup(setup: Setup, fitted: FittedPowers | null): Setup | null {
  if (!fitted) return null;
  const powers = beamPowersOf(setup);
  if (powers.length !== fitted.fitted.length || powers.some((p, i) => p !== fitted.fitted[i])) return null;
  let i = 0;
  const fields = setup.trap.fields.map((f) => (f.kind === "beam" ? { ...f, power: fitted.typed[i++] } : f));
  return { ...setup, trap: { ...setup.trap, fields } };
}
