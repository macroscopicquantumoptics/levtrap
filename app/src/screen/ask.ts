/**
 * Question-first start (#140): "What do you want to know?" Each question is
 * a short form with only the inputs it needs (the rest at the tweezer's
 * defaults), and its answer is one plain sentence first, then the numbers.
 * No React here; Ask.tsx draws the forms and runs the engine. The sentences
 * are built from the same Result the full editor shows, so they say nothing
 * the editor does not.
 */
import type { BeamField, Result, Setup } from "../engine/types.ts";
import { formatKelvin, formatNumber, formatSI } from "../lib/format.ts";
import { setupFromTable, DEFAULT_TABLE } from "./mytrap.ts";
import { DEPTH_WEAK } from "./explain.ts";

export type QuestionId = "held" | "firm" | "sizes" | "heating" | "compare" | "paper";

export interface Question {
  id: QuestionId;
  title: string;
  /** a line under the title */
  blurb: string;
  /** the inputs the form asks for */
  inputs: FormKey[];
}

export type FormKey = "material" | "radius" | "wavelength" | "power" | "NA" | "wavelengthB" | "NAB";

/** The form, in the units it shows: nm, nm, mW. */
export interface Form {
  material: string;
  /** nm */
  radius: number;
  /** nm */
  wavelength: number;
  /** mW */
  power: number;
  NA: number;
  /** the second setup of "Which is better, A or B?" */
  wavelengthB: number;
  NAB: number;
}

export const DEFAULT_FORM: Form = { material: "SiO2", radius: 100, wavelength: 1064, power: 200, NA: 0.8, wavelengthB: 1550, NAB: 0.8 };

/** Plain labels with the unit written out. */
/** Each input's label: short, so two fit side by side; what it means goes under it (#218) */
export const LABELS: Record<FormKey, string> = {
  material: "Particle material",
  radius: "Radius (nm)",
  wavelength: "Wavelength (nm)",
  power: "Power (mW)",
  NA: "Lens NA",
  wavelengthB: "B: wavelength (nm)",
  NAB: "B: lens NA",
};

/** The line under an input, for a newcomer (#218) */
export const HINTS: Partial<Record<FormKey, string>> = {
  radius: "Of the sphere, in nanometres: 100 is a typical silica bead",
  wavelength: "Of the laser, in nanometres: 1064 and 1550 are common",
  power: "Of the laser at the lens, in milliwatts",
  NA: "Numerical aperture: how steeply the lens focuses, 0.1 to 0.95",
  NAB: "The second lens's numerical aperture",
};

const BASE: FormKey[] = ["material", "radius", "wavelength", "power", "NA"];

export const QUESTIONS: Question[] = [
  { id: "held", title: "Will my particle be held?", blurb: "Yes or no, and why", inputs: BASE },
  { id: "firm", title: "How firmly is it held?", blurb: "How fast it wobbles, and how deep the trap is", inputs: BASE },
  { id: "sizes", title: "Which particle sizes work in this trap?", blurb: "Eight radii from a fifth to five times yours", inputs: ["material", "radius", "wavelength", "power", "NA"] },
  { id: "heating", title: "How much does the light heat its motion?", blurb: "The kicks of the scattered photons", inputs: BASE },
  { id: "compare", title: "Which is better, A or B?", blurb: "Two wavelengths or two lenses, side by side", inputs: [...BASE, "wavelengthB", "NAB"] },
  { id: "paper", title: "Show me a trap from a paper", blurb: "The presets, each checked against its paper", inputs: [] },
];

/** The tweezer the form describes: one beam through an ideal lens, in high vacuum. */
export function setupFromForm(f: Form, which: "A" | "B" = "A"): Setup {
  return setupFromTable({
    ...DEFAULT_TABLE,
    material: f.material,
    diameter: (2 * f.radius) / 1e9,
    wavelength: (which === "B" ? f.wavelengthB : f.wavelength) / 1e9,
    power: f.power / 1e3,
    NA: which === "B" ? f.NAB : f.NA,
  });
}

/** What is wrong with the form, or null. */
export function formProblem(f: Form, inputs: readonly FormKey[]): string | null {
  const positive: [FormKey, number][] = [
    ["radius", f.radius],
    ["wavelength", f.wavelength],
    ["power", f.power],
    ["wavelengthB", f.wavelengthB],
  ];
  for (const [k, v] of positive) if (inputs.includes(k) && !(v > 0)) return `${LABELS[k]}: give a number above 0.`;
  for (const k of ["NA", "NAB"] as const) if (inputs.includes(k) && !(f[k] > 0 && f[k] < 1)) return `${LABELS[k]}: give a number between 0 and 1 (in air).`;
  return null;
}

/** "227 000": a count to three figures, with thin groups, for "times a second". */
export function plainCount(x: number): string {
  if (x < 1000) return formatNumber(x, 3, true);
  const p = 10 ** (Math.floor(Math.log10(x)) - 2);
  return (Math.round(x / p) * p).toLocaleString("en-US").replace(/,/g, " ");
}

const held = (r: Result) => r.stable && !r.dynamics?.unstable;

/** The answer: one plain sentence, then the numbers. */
export interface Plain {
  yes: boolean | null;
  sentence: string;
  numbers: { label: string; value: string }[];
}

function firmNumbers(r: Result): Plain["numbers"] {
  const out = r.modes.filter((m) => m.frequency != null).map((m) => ({ label: `Wobbles along ${m.name}`, value: `${plainCount(m.frequency!)} times a second (${formatSI(m.frequency!, "Hz")})` }));
  if (r.stable) out.push({ label: "Depth", value: `${plainCount(r.depth.kT)} times its thermal energy (${formatKelvin(r.depth.K)})` });
  return out;
}

/** "Will my particle be held?" and "How firmly is it held?" */
export function heldAnswer(r: Result): Plain {
  if (!held(r)) {
    const why = r.dynamics?.unstable ? "the light pulls it back, but its motion grows in a spiral faster than the gas damps it" : "the light pushes it out of the focus harder than it pulls it back";
    return { yes: false, sentence: `No. Here ${why}. Try a smaller particle, a steeper lens (higher NA) or a second beam from the other side.`, numbers: [] };
  }
  const x = r.modes.find((m) => m.frequency != null);
  const wobble = x ? `It wobbles ${plainCount(x.frequency!)} times a second along ${x.name}, and it` : "It";
  const bound = r.depth.lower_bound ? "at least " : "";
  return { yes: true, sentence: `Yes. ${wobble} takes ${bound}${plainCount(r.depth.kT)} times its thermal energy to knock it out.`, numbers: firmNumbers(r) };
}

export const firmAnswer = (r: Result): Plain => {
  const a = heldAnswer(r);
  if (!a.yes) return a;
  const fs = r.modes.map((m) => m.frequency).filter((f): f is number => f != null);
  const firm = r.depth.kT >= DEPTH_WEAK ? "firmly: a gas molecule's kick is far too weak to knock it out" : "only weakly: the heat of the gas can knock it out";
  return { ...a, sentence: `Held ${firm}. It wobbles between ${plainCount(Math.min(...fs))} and ${plainCount(Math.max(...fs))} times a second, and the trap is ${plainCount(r.depth.kT)} times its thermal energy deep.` };
};

/** The radii "Which particle sizes work?" tries: from a fifth to five times the given one, evenly on a log scale. */
export function sizesToTry(radius: number, count = 8): number[] {
  return Array.from({ length: count }, (_, i) => Number(formatNumber(radius * 0.2 * 25 ** (i / (count - 1)), 2)));
}

/** The radius sweep as one sentence: which sizes are held. */
export function sizesAnswer(rows: { radius: number; result: Result | null }[]): Plain {
  const ok = rows.filter((r) => r.result && held(r.result)).map((r) => r.radius);
  const numbers = rows.map((r) => ({
    label: `${formatNumber(r.radius, 3, true)} nm`,
    value: !r.result ? "not computed" : held(r.result) ? `held, ${plainCount(r.result.depth.kT)} kT deep` : "not held",
  }));
  if (!ok.length) return { yes: false, sentence: "None of these sizes is held by this trap. A lens with a higher NA, or a second beam from the other side, holds bigger spheres.", numbers };
  const all = ok.length === rows.length;
  const contiguous = ok.length === rows.filter((r) => r.radius >= ok[0] && r.radius <= ok[ok.length - 1]).length;
  const range = ok.length === 1 ? `only ${formatNumber(ok[0], 3, true)} nm` : `${formatNumber(ok[0], 3, true)} to ${formatNumber(ok[ok.length - 1], 3, true)} nm`;
  const sentence = all
    ? `Every size tried is held, from ${range}.`
    : contiguous
      ? `Radii of ${range} are held; ${ok[ok.length - 1] < rows[rows.length - 1].radius ? "bigger spheres are pushed out along the beam" : "smaller ones are held too weakly"}.`
      : `Some sizes are held and some not (${ok.map((r) => formatNumber(r, 3, true)).join(", ")} nm are): the scattering of a sphere comparable to the wavelength rises and falls with its size.`;
  return { yes: true, sentence, numbers };
}

/** "How much does the light heat its motion?" */
export function heatingAnswer(r: Result): Plain {
  if (!held(r)) return heldAnswer(r);
  const rates = r.rates?.recoil_heating ?? [];
  const i = rates.reduce<number>((best, v, k) => (v != null && (best < 0 || v > (rates[best] ?? 0)) ? k : best), -1);
  if (i < 0 || rates[i] == null) return { yes: null, sentence: "The engine gave no recoil heating for this setup.", numbers: firmNumbers(r) };
  const name = r.modes[i]?.name ?? "x";
  const every = 1 / rates[i]!;
  const ratio = r.recoil_ratio?.modes.find((m) => m.name === name)?.levtrap ?? null;
  const swings = ratio != null ? ` In that time it swings ${plainCount(1 / (2 * Math.PI * ratio))} times, so ${ratio < 1 ? "a quantum sensor could follow it" : "it heats faster than it swings"}.` : "";
  const numbers = r.modes.map((m, k) => ({ label: `Heating along ${m.name}`, value: rates[k] != null ? `${plainCount(rates[k]!)} quanta a second` : "—" }));
  if (ratio != null) numbers.push({ label: `Γ/Ω along ${name}`, value: formatNumber(ratio, 2) });
  numbers.push({ label: "Scattered light", value: formatSI(r.rates!.P_sca, "W") });
  return { yes: null, sentence: `The scattered photons add one quantum of motion along ${name} every ${formatSI(every, "s")}.${swings}`, numbers };
}

/** "Which is better, A or B?": better is held, then deeper. */
export function compareAnswer(a: Result, b: Result, f: Form): Plain {
  const name = (w: "A" | "B") => (w === "A" ? `A (${f.wavelength} nm, NA ${f.NA})` : `B (${f.wavelengthB} nm, NA ${f.NAB})`);
  const numbers = (["A", "B"] as const).flatMap((w) => {
    const r = w === "A" ? a : b;
    const fx = r.modes.find((m) => m.frequency != null)?.frequency;
    return [{ label: name(w), value: held(r) ? `held, ${plainCount(r.depth.kT)} kT deep${fx ? `, ${plainCount(fx)} wobbles a second` : ""}` : "not held" }];
  });
  if (!held(a) && !held(b)) return { yes: false, sentence: "Neither holds the particle.", numbers };
  if (held(a) !== held(b)) return { yes: true, sentence: `${held(a) ? name("A") : name("B")}: only it holds the particle.`, numbers };
  // one line per criterion, not the depth alone (#218): depth, stiffness, and the heating per swing
  const criteria = [
    { label: "Deeper", verb: "is deeper", a: a.depth.kT, b: b.depth.kT, more: true, what: "times deeper" },
    { label: "Stiffer", verb: "is stiffer", a: stiffness(a), b: stiffness(b), more: true, what: "times faster wobbles" },
    { label: "Heats less per swing", verb: "heats less per swing", a: perSwing(a), b: perSwing(b), more: false, what: "times less heating per swing (Γ/Ω)" },
  ].flatMap((c) => {
    if (c.a == null || c.b == null || !(c.a > 0) || !(c.b > 0)) return [];
    const r = c.a / c.b;
    const win: "A" | "B" | null = Math.abs(Math.log(r)) < Math.log(1.05) ? null : (r > 1) === c.more ? "A" : "B";
    const times = r >= 1 ? r : 1 / r;
    return [{ label: c.label, verb: c.verb, win, value: win ? `${win}, ${formatNumber(times, 2, true)} ${c.what}` : "about the same" }];
  });
  const depth = criteria[0];
  const head = !depth.win ? "Both hold it about equally deep." : `${name(depth.win)}: its trap is ${depth.value.slice(3)}.`;
  // when the criteria disagree, say so: which matters is the experiment's choice
  const others = criteria.filter((c) => c.win && depth.win && c.win !== depth.win);
  const sentence = others.length ? `${head} But ${others[0].win} ${others.map((c) => c.verb).join(" and ")}: which matters depends on the experiment.` : head;
  return { yes: true, sentence, numbers: [...numbers, ...criteria.map((c) => ({ label: c.label, value: c.value }))] };
}

/** Hz: the geometric mean of the trap frequencies, one number for how stiff the trap is */
function stiffness(r: Result): number | null {
  const f = r.modes.map((m) => m.frequency).filter((v): v is number => v != null && v > 0);
  return f.length ? Math.exp(f.reduce((s, v) => s + Math.log(v), 0) / f.length) : null;
}

/** the largest recoil heating per oscillation, Γ/Ω, over the modes (what a quantum experiment cares about) */
function perSwing(r: Result): number | null {
  const v = (r.recoil_ratio?.modes ?? []).map((m) => m.levtrap).filter((x): x is number => x != null && x > 0);
  return v.length ? Math.max(...v) : null;
}

/** The power of the form's beam, for tests and the editor's note. */
export const formPower = (s: Setup) => (s.trap.fields[0] as BeamField).power;
