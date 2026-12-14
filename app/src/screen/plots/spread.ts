/**
 * "How sure?" (#159): each headline output's range as each uncertain input
 * moves alone, the others as given. The same inputs, ranges and table as
 * `levtrap.spread` (spread.test.ts runs both on the presets); the app solves
 * each end itself, one solve at a time, so the panel fills as it goes and can
 * be stopped. A sensitivity, not a confidence interval. Pure.
 */
import type { BeamField, Result, Setup } from "../../engine/types.ts";
import { getMaterial } from "../../engine/materials.ts";
import { withField, withParticle } from "../model.ts";

/** The issue's defaults, as `levtrap.spread.DEFAULTS`. */
export const SPREAD_DEFAULTS = { radius: 0.05, density: 0.03, n: 0.01, k: 10, power: 0.1, filling: [0.7, 1.0] as [number, number], lens: [0.7, 1.0] as [number, number] };

/** What the lens model's two ends mean, in a line (#273), as `levtrap.spread.LENS_NOTE`. */
export const LENS_NOTE = "Real lenses fall between these two models; the axial frequency depends most on how the lens's edge focuses.";

/** The frequency ratios followed, as `levtrap.spread.RATIOS`: they do not depend on the power (#273). */
export const SPREAD_RATIOS: [string, string][] = [
  ["y", "x"],
  ["y", "z"],
  ["x", "z"],
];

/** A focus that is the Gaussian of its NA (the default lens), as `levtrap.spread.gaussian_na`: the ideal objective is the other model (#273). */
export function gaussianNA(focus: BeamField["focus"]): boolean {
  const f = focus as { kind?: string; NA?: number | null; filling?: number | null; aberration?: unknown };
  return (f.kind ?? "lens") === "lens" && f.NA != null && f.filling == null && f.aberration == null;
}

/** Whether this setup has a lens the lens model can bracket: a beam focused as the Gaussian of its NA. */
export function hasLensModel(setup: Setup): boolean {
  return setup.trap.fields.some((f) => f.kind === "beam" && gaussianNA(f.focus));
}

export interface SpreadInput {
  /** "radius", "density", "n", "k", "power:<beam>", "filling:<beam>", "lens:<beam>" */
  id: string;
  label: string;
  unit: string;
  /** null for the lens model: the setup's own lens is the Gaussian of the NA, not a filling */
  value: number | null;
  low: number;
  high: number;
  /** the setup at each end */
  setups: [Setup, Setup];
  /** "a 5 % larger sphere": each end in words, for a verdict that flips there */
  words: [string, string];
  note?: string;
}

const pct = (x: number) => `${Number((x * 100).toPrecision(3))} %`;
const g = (x: number) => String(Number(x.toPrecision(6)));

function firstBeam(setup: Setup): BeamField | undefined {
  return setup.trap.fields.find((f): f is BeamField => f.kind === "beam");
}

/**
 * The inputs to vary for this setup, as `levtrap.spread.inputs(setup)` with every default; with `lens`, the
 * lens model too (`{"lens": True}`), for a lens that is not stated (#273).
 */
export function spreadInputs(setup: Setup, opts: { lens?: boolean } = {}): SpreadInput[] {
  const p = setup.particle;
  const beam = firstBeam(setup);
  const material = p.material ? getMaterial(p.material, beam?.wavelength ?? 1.064e-6) : null;
  const out: SpreadInput[] = [];
  const add = (input: SpreadInput) => out.push(input);

  const r = SPREAD_DEFAULTS.radius;
  add({
    id: "radius", label: "Radius", unit: "m", value: p.radius, low: p.radius * (1 - r), high: p.radius * (1 + r),
    setups: [withParticle(setup, { radius: p.radius * (1 - r) }), withParticle(setup, { radius: p.radius * (1 + r) })],
    words: [`a ${pct(r)} smaller sphere`, `a ${pct(r)} larger sphere`],
  });
  const rho = p.density ?? material?.density;
  const dr = SPREAD_DEFAULTS.density;
  if (rho != null) {
    add({
      id: "density", label: "Density", unit: "kg/m^3", value: rho, low: rho * (1 - dr), high: rho * (1 + dr),
      setups: [withParticle(setup, { density: rho * (1 - dr) }), withParticle(setup, { density: rho * (1 + dr) })],
      words: [`a ${pct(dr)} less dense particle`, `a ${pct(dr)} denser particle`],
    });
  }
  if (!beam) return out;
  const wavelengths = new Set(setup.trap.fields.flatMap((f) => (f.kind === "beam" ? [f.wavelength] : [])));
  const note = wavelengths.size > 1 && p.material ? "the material's n and k are set at the first beam's wavelength and used at every wavelength" : undefined;
  const n = p.n ?? material?.n;
  const dn = SPREAD_DEFAULTS.n;
  if (n != null && Number.isFinite(n)) {
    add({
      id: "n", label: "Refractive index n", unit: "", value: n, low: n - dn, high: n + dn,
      setups: [withParticle(setup, { n: n - dn }), withParticle(setup, { n: n + dn })],
      words: [`n lower by ${g(dn)}`, `n higher by ${g(dn)}`], ...(note ? { note } : {}),
    });
  }
  const k = p.k ?? material?.k ?? 0;
  const upper = !!p.material && (material?.source ?? "").includes("upper bound");
  if (k > 0 && upper) {
    const f = SPREAD_DEFAULTS.k;
    add({
      id: "k", label: "Absorption k", unit: "", value: k, low: k / f, high: k * f,
      setups: [withParticle(setup, { k: k / f }), withParticle(setup, { k: k * f })],
      words: [`k ${g(f)} times lower`, `k ${g(f)} times higher`], note: "the source gives k as an upper bound",
    });
  }
  const beams = setup.trap.fields.flatMap((f, i) => (f.kind === "beam" ? [[i, f] as const] : []));
  beams.forEach(([i, f], j) => {
    const name = f.id ?? `beam ${j + 1}`;
    const which = beams.length > 1 ? ` of ${name}` : "";
    const dp = SPREAD_DEFAULTS.power;
    add({
      id: `power:${name}`, label: `Power${which}`, unit: "W", value: f.power, low: f.power * (1 - dp), high: f.power * (1 + dp),
      setups: [withField<BeamField>(setup, i, { power: f.power * (1 - dp) }), withField<BeamField>(setup, i, { power: f.power * (1 + dp) })],
      words: [`${pct(dp)} less power${which}`, `${pct(dp)} more power${which}`],
    });
    const focus = f.focus as { filling?: number };
    if (focus.filling != null) {
      const [lo, hi] = SPREAD_DEFAULTS.filling;
      const at = (v: number) => withField<BeamField>(setup, i, { focus: { ...f.focus, filling: v } as BeamField["focus"] });
      add({
        id: `filling:${name}`, label: `Filling${which}`, unit: "", value: focus.filling, low: lo, high: hi,
        setups: [at(lo), at(hi)], words: [`a filling of ${g(lo)}${which}`, `a filling of ${g(hi)}${which}`],
      });
    }
    if (opts.lens && gaussianNA(f.focus)) {
      const [lo, hi] = SPREAD_DEFAULTS.lens;
      const at = (v: number) => withField<BeamField>(setup, i, { focus: { ...f.focus, filling: v } as BeamField["focus"] });
      add({
        id: `lens:${name}`, label: `Lens model${which}`, unit: "", value: null, low: lo, high: hi,
        setups: [at(lo), at(hi)], words: [`the ideal objective filled to ${g(lo)}${which}`, `the ideal objective filled to ${g(hi)}${which}`], note: LENS_NOTE,
      });
    }
  });
  return out;
}

/** The numbers followed, as `levtrap.spread.headline`. */
export function spreadHeadline(result: Result): Record<string, number | boolean> {
  const out: Record<string, number | boolean> = { stable: result.stable };
  for (const m of result.modes) if (m.frequency != null) out[`f_${m.name}`] = m.frequency;
  for (const [top, bottom] of SPREAD_RATIOS) {
    const [a, b] = [out[`f_${top}`], out[`f_${bottom}`]] as (number | undefined)[];
    if (a != null && b) out[`f_${top}/f_${bottom}`] = a / b;
  }
  if (result.stable && result.depth?.kT != null) out.depth = result.depth.kT;
  if (result.thermal?.temperature != null) out.temperature = result.thermal.temperature;
  return out;
}

export interface SpreadBy {
  input: string;
  /** the output at the input's low and high end; null where there was no trap (or no number) */
  low: number | null;
  high: number | null;
}

export interface SpreadRow {
  label: string;
  unit: string;
  value: number;
  low: number;
  high: number;
  /** the inputs that move it, largest swing first; an end without the number first of all */
  by: SpreadBy[];
}

export interface SpreadTable {
  inputs: Omit<SpreadInput, "setups" | "words">[];
  outputs: Record<string, SpreadRow>;
  flips: { input: string; end: "low" | "high"; sentence: string }[];
  /** inputs whose ends are solved so far */
  done: number;
}

const LABELS: Record<string, [string, string]> = { depth: ["Trap depth", "kT"], temperature: ["Particle temperature", "K"] };
const labelOf = (key: string): [string, string] => (key.includes("/") ? [`Ratio ${key}`, ""] : key.startsWith("f_") ? [`Frequency ${key.slice(2)}`, "Hz"] : LABELS[key]);

/**
 * The table from the base result and, per input in order, the results at
 * its two ends (null: the engine refused that end, counted as no trap).
 * `ends` may be shorter than `inputs` while the solves run.
 */
export function spreadTable(base: Result, inputs: SpreadInput[], ends: [Result | null, Result | null][]): SpreadTable {
  const h0 = spreadHeadline(base);
  const rows: Record<string, SpreadRow> = {};
  const swings: Record<string, number[]> = {};
  for (const [key, v] of Object.entries(h0)) {
    if (key === "stable") continue;
    const [label, unit] = labelOf(key);
    rows[key] = { label, unit, value: v as number, low: v as number, high: v as number, by: [] };
    swings[key] = [];
  }
  const flips: SpreadTable["flips"] = [];
  ends.forEach((pair, i) => {
    const inp = inputs[i];
    const hs = pair.map((r) => (r ? spreadHeadline(r) : { stable: false }));
    hs.forEach((h, end) => {
      if (h.stable !== h0.stable) {
        const verdict = h0.stable ? "the particle is not held" : "the particle is held";
        flips.push({ input: inp.id, end: end === 0 ? "low" : "high", sentence: `With ${inp.words[end]} ${verdict}.` });
      }
    });
    for (const [key, row] of Object.entries(rows)) {
      const lo = (hs[0][key] as number | undefined) ?? null;
      const hi = (hs[1][key] as number | undefined) ?? null;
      const seen = [lo, hi].filter((v): v is number => v !== null);
      if (seen.length) [row.low, row.high] = [Math.min(row.low, ...seen), Math.max(row.high, ...seen)];
      const swing = seen.length ? Math.max(...seen.map((v) => Math.abs(v - row.value))) : 0;
      if (swing > 1e-6 * Math.abs(row.value) || lo === null || hi === null) {
        row.by.push({ input: inp.id, low: lo, high: hi });
        swings[key].push(lo === null || hi === null ? Infinity : swing);
      }
    }
  });
  for (const [key, row] of Object.entries(rows)) {
    const order = row.by.map((_, i) => i).sort((a, b) => swings[key][b] - swings[key][a] || a - b);
    row.by = order.map((i) => row.by[i]);
  }
  const strip = inputs.map((i) => {
    const rest: Partial<SpreadInput> = { ...i };
    delete rest.setups;
    delete rest.words;
    return rest as Omit<SpreadInput, "setups" | "words">;
  });
  return { inputs: strip, outputs: rows, flips, done: ends.length };
}

/**
 * A number's range and the inputs that move it most: { range: "210–245 kHz", from: "radius and power" };
 * null if nothing moves it. The unit is written once when both ends share it.
 */
export function spreadRange(table: SpreadTable, key: string, format: (v: number) => string, top = 2): { range: string; from: string } | null {
  const row = table.outputs[key];
  if (!row || !row.by.length) return null;
  const label = new Map(table.inputs.map((i) => [i.id, i.label.toLowerCase()]));
  const names = row.by.slice(0, top).map((b) => label.get(b.input) ?? b.input);
  const [low, high] = [format(row.low), format(row.high)];
  const unit = (s: string) => /^(\S+) (\S+)$/.exec(s);
  const [l, h] = [unit(low), unit(high)];
  const range = l && h && l[2] === h[2] ? `${l[1]}–${h[1]} ${h[2]}` : `${low}–${high}`;
  return { range, from: names.join(" and ") };
}

/** "210–245 kHz from radius and power": the range and the inputs that move it most; null if nothing does. */
export function spreadWords(table: SpreadTable, key: string, format: (v: number) => string, top = 2): string | null {
  const r = spreadRange(table, key, format, top);
  return r && `${r.range} from ${r.from}`;
}
