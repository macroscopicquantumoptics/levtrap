/**
 * Reproduce a paper (#272): its parameter table with the inputs it does not state marked, the frequencies it
 * measured, and levtrap's prediction beside them. An input not stated is either calibrated from one measured
 * number (the power at the focus, from one frequency) or shown as the range it could span (the lens: the
 * Gaussian of the NA against the ideal objective filled 0.7 to 1.0, #273). Ratios come first: they do not
 * depend on the power. The engine is passed in (`solve`), so this is tested without one.
 */
import type { Setup, Vec3 } from "../engine/types.ts";
import { calibratePower, setupFromTable, type PaperTable, type Solve } from "./mytrap.ts";
import { SPREAD_DEFAULTS } from "./plots/spread.ts";

export type Axis = "x" | "y" | "z";
export const AXES: Axis[] = ["x", "y", "z"];

/** The ratios shown first, as f_<top> / f_<bottom> (the same three as How sure?, #273). */
export const RATIOS: [Axis, Axis][] = [
  ["y", "x"],
  ["y", "z"],
  ["x", "z"],
];

/** A paper as typed: its table, which inputs it does not state, what it measured, and what to calibrate on. */
export interface PaperForm {
  table: PaperTable;
  /** false: the power at the focus is not stated; it is calibrated on `calibrateOn` */
  powerStated: boolean;
  /** false: how the lens is filled is not stated; the prediction is a range over the two lens models */
  lensStated: boolean;
  /** the paper's measured frequencies [Hz]; null where it gives none */
  measured: Record<Axis, number | null>;
  calibrateOn: Axis;
}

/** One lens model the prediction is made with. */
export interface LensModel {
  /** "the Gaussian of the NA" or "the ideal objective filled to 0.7" */
  label: string;
  filling: number | null;
}

export interface ComparisonRow {
  /** "f_y / f_x" or "f_x" */
  quantity: string;
  ratio: boolean;
  /** the paper's measured value, or null */
  paper: number | null;
  /** levtrap's, with the first lens model (the table's lens, or the Gaussian of the NA when it is not stated) */
  levtrap: number | null;
  /** over every lens model, when the lens is not stated; null otherwise */
  range: [number, number] | null;
  /** levtrap / paper - 1, or null */
  difference: number | null;
  /** the number the power was calibrated on: not a prediction */
  calibrated: boolean;
}

export interface Reproduction {
  setup: Setup;
  models: LensModel[];
  rows: ComparisonRow[];
  /** the power each lens model needs (calibrated), or the power typed [W] */
  powers: number[];
  /** sentences: what was calibrated, what is a range */
  notes: string[];
}

/** The lens models a form asks for: the table's lens, or, not stated, the Gaussian of the NA and the ideal objective filled 0.7 and 1.0. */
export function lensModels(form: PaperForm): LensModel[] {
  if (form.lensStated) return [{ label: form.table.filling != null ? `the ideal objective filled to ${form.table.filling}` : "the Gaussian of the NA", filling: form.table.filling }];
  const [lo, hi] = SPREAD_DEFAULTS.lens;
  return [
    { label: "the Gaussian of the NA", filling: null },
    { label: `the ideal objective filled to ${lo}`, filling: lo },
    { label: `the ideal objective filled to ${hi}`, filling: hi },
  ];
}

/** Why the form cannot be run yet, or null. */
export function formProblem(form: PaperForm): string | null {
  if (!form.powerStated && form.measured[form.calibrateOn] == null) return `The power is not stated: give the measured f_${form.calibrateOn} to calibrate it on, or another axis that was measured.`;
  return null;
}

const span = (v: (number | null)[]): [number, number] | null => {
  const ok = v.filter((x): x is number => x != null);
  return ok.length ? [Math.min(...ok), Math.max(...ok)] : null;
};

/** The paper's trap through levtrap: per lens model, calibrated where the power is not stated, and compared with what was measured. */
export async function reproduce(form: PaperForm, solve: Solve): Promise<Reproduction> {
  const problem = formProblem(form);
  if (problem) throw new Error(problem);
  const models = lensModels(form);
  const freqs: Record<Axis, number | null>[] = [];
  const powers: number[] = [];
  let first: Setup | null = null;
  let start: Vec3 | null = null;
  for (const m of models) {
    const setup = setupFromTable({ ...form.table, filling: m.filling });
    let s = setup;
    let result;
    if (form.powerStated) {
      result = await solve(setup, start);
    } else {
      const c = await calibratePower(setup, form.calibrateOn, form.measured[form.calibrateOn]!, solve);
      if (!c.converged) throw new Error(`The power could not be calibrated with ${m.label}: no trap matches the measured f_${form.calibrateOn}.`);
      s = c.setup;
      result = c.result;
    }
    start = result.equilibrium;
    first ??= s;
    powers.push(s.trap.fields.flatMap((f) => (f.kind === "beam" ? [f.power] : []))[0]);
    freqs.push(Object.fromEntries(AXES.map((a) => [a, result.stable ? (result.modes.find((x) => x.name === a)?.frequency ?? null) : null])) as Record<Axis, number | null>);
  }
  const several = models.length > 1;
  const row = (quantity: string, ratio: boolean, paper: number | null, values: (number | null)[], calibrated: boolean): ComparisonRow => {
    const levtrap = values[0];
    return { quantity, ratio, paper, levtrap, range: several ? span(values) : null, difference: paper != null && levtrap != null ? levtrap / paper - 1 : null, calibrated };
  };
  const ratioOf = (f: Record<Axis, number | null>, a: Axis, b: Axis) => (f[a] != null && f[b] ? f[a]! / f[b]! : null);
  const measuredRatio = (a: Axis, b: Axis) => (form.measured[a] != null && form.measured[b] ? form.measured[a]! / form.measured[b]! : null);
  const rows = [
    ...RATIOS.map(([a, b]) => row(`f_${a} / f_${b}`, true, measuredRatio(a, b), freqs.map((f) => ratioOf(f, a, b)), false)),
    ...AXES.map((a) => row(`f_${a}`, false, form.measured[a], freqs.map((f) => f[a]), !form.powerStated && a === form.calibrateOn)),
  ];
  const notes = [
    form.powerStated ? "The power is the paper's." : `The power is not stated: calibrated on the measured f_${form.calibrateOn}, so f_${form.calibrateOn} is not a prediction.`,
    several ? "The lens is not stated: each number is a range over the Gaussian of the NA (levtrap's value) and the ideal objective filled 0.7 to 1.0. Real lenses fall between these two models." : `The lens is ${models[0].label}.`,
  ];
  return { setup: first!, models, rows, powers, notes };
}

/** Tebbenjohanns et al., Nature 595, 378 (2021) (#270), as a paper's table: the power and the lens's filling not stated. */
export const TEBBENJOHANNS_FORM: PaperForm = {
  table: { wavelength: 1.55e-6, power: 1.2, NA: 0.75, filling: null, polarisation: "x", material: "SiO2", diameter: 106e-9, pressure: 3e-7, water: false },
  powerStated: false,
  lensStated: false,
  measured: { x: 202e3, y: 249e3, z: 77.6e3 },
  calibrateOn: "x",
};

/** The Checks panel's entry for the example, so the result can link to it. */
export const TEBBENJOHANNS_CHECK = "tebbenjohanns2021_ratios";
