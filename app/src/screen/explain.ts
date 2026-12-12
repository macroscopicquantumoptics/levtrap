/**
 * Every number explains itself: what it is, the formula (formulas.ts), the
 * values that went in, and the model behind it with its validity. Entries
 * are data, so a test can check each one and typeset every formula.
 */
import type { ModelInfo, Multipoles, PaulField, Result, Setup } from "../engine/types.ts";
import { formatKelvin, formatMass, formatNumber, formatSci, formatSI } from "../lib/format.ts";
import { toFieldText } from "../lib/units.ts";
import { lightPercent, restsSentence, shownFrequency } from "./answer.ts";
import type { Quantity } from "./compare.ts";
import type { FormulaId } from "./formulas.ts";
import { environmentOf, paulAxisOf, pressureText, subscript } from "./model.ts";

export interface Explanation {
  /** "Trap frequency along x" */
  title: string;
  /**
   * What the number means, in one plain sentence without symbols: the
   * explanation opens with it, before the formula (#113).
   */
  meaning: string;
  /** a plain sentence after the meaning, in words (#220: where the particle rests, under More numbers → Position) */
  where?: string;
  /** the value as shown, with its unit; subscripts written k_{B}T (lib/notation.ts) */
  value: string;
  /** the pinned setup's value and how this one changed from it (#120, compare.ts) */
  pinned?: { value: string; change: string };
  /** the full SI value, for the clipboard */
  copy: string;
  formula: FormulaId;
  /** symbols are TeX */
  inputs: { symbol: string; value: string; note: string }[];
  model: { name: string; validity: string; notes: string[] } | null;
}

/** A model with one more note. */
const withNote = (m: Explanation["model"], note: string): Explanation["model"] => (m ? { ...m, notes: [...m.notes, note] } : null);

const MODELS: Record<string, string> = {
  mie: "Mie theory (T-matrix): exact for a homogeneous sphere of any size",
  mathieu: "Mathieu equation: exact secular frequency",
  pseudopotential: "Pseudopotential approximation of the RF field",
  "knudsen-interpolation": "Knudsen-number interpolation from the free-molecular to the continuum limit",
  stokes: "Stokes drag in the liquid, far from any wall; the motion overdamped",
  "coherent scattering (dipole)": "Coherent scattering into the cavity, the particle as a dipole, its spring taken at the motion's own frequency",
  "dipole-pattern": "Photon recoil with the scattered light's dipole pattern",
  "mie-pattern": "Photon recoil with the scattered light's Mie pattern and plane-wave beam photons",
  information: "Photon recoil from the position information in the scattered light (backaction = information)",
  "conduction-radiation": "Steady state: the gas and thermal radiation carry off the absorbed power",
};

const VALIDITY: Record<string, string> = { ok: "Valid here", approximate: "Approximate here" };

function describeModel(info: ModelInfo | undefined): Explanation["model"] {
  if (!info) return null;
  return { name: MODELS[info.model] ?? info.model, validity: VALIDITY[info.validity] ?? info.validity, notes: info.notes };
}

const model = (result: Result, quantity: string) => describeModel(result.models.find((m) => m.quantity === quantity));
const AXES = ["x", "y", "z"] as const;
type Axis = (typeof AXES)[number];
const triple = (values: (number | null | undefined)[], format: (v: number | null | undefined) => string) => values.map(format).join(" · ");
const copyTriple = (values: (number | null | undefined)[], unit: string) => values.map((v) => (v == null ? "" : `${v} ${unit}`)).join(", ");
const KB = 1.380649e-23;

/** The multipoles of the scattered light, in the order Mie theory counts them (#80). */
export const MULTIPOLES: { key: keyof Multipoles; name: string }[] = [
  { key: "ED", name: "electric dipole" },
  { key: "MD", name: "magnetic dipole" },
  { key: "EQ", name: "electric quadrupole" },
  { key: "MQ", name: "magnetic quadrupole" },
  { key: "EO", name: "electric octupole" },
  { key: "MO", name: "magnetic octupole" },
  { key: "higher", name: "all orders from n = 4 up" },
];

export interface MultipoleShare {
  key: keyof Multipoles;
  name: string;
  /** W, scattered by the beams at the equilibrium */
  power: number;
  /** of the scattered power */
  share: number;
  /** the same share for a plane wave (Q_sca per multipole over Q_sca) */
  planeWave: number;
}

/** Each multipole's share of the scattered power, largest first (#80): the
 * beams' own split at the equilibrium, beside a plane wave's. A focused or
 * structured beam excites each order with its own weight: in the dark trap
 * of arXiv:2607.09896 the magnetic quadrupole overtakes the magnetic dipole
 * on spheres below about 294 nm, where a plane wave on the same sphere
 * scatters mostly into the magnetic dipole. Empty without the split (a Result from before #80, or no light). */
export function multipoleShares(result: Result): MultipoleShare[] {
  const o = result.optical;
  const P = o?.P_sca_multipoles;
  const Q = o?.Qsca_multipoles;
  if (!o || !P || !Q) return [];
  const total = MULTIPOLES.reduce((sum, m) => sum + P[m.key], 0);
  const qTotal = MULTIPOLES.reduce((sum, m) => sum + Q[m.key], 0);
  if (!(total > 0) || !(qTotal > 0)) return [];
  return MULTIPOLES.map((m) => ({ ...m, power: P[m.key], share: P[m.key] / total, planeWave: Q[m.key] / qTotal })).sort((a, b) => b.share - a.share);
}

/** The plane-wave efficiency and size parameter, for scale: at the one
 * wavelength, or at each beam's when there are several (#121). */
function wavelengthInputs(o: NonNullable<Result["optical"]>) {
  const at = o.by_wavelength && o.by_wavelength.length > 1 ? o.by_wavelength : null;
  if (!at)
    return [
      { symbol: String.raw`Q_\mathrm{sca}`, value: formatSci(o.Qsca, 3), note: "plane-wave scattering efficiency, for scale" },
      { symbol: "x", value: formatNumber(o.size_parameter, 3), note: "size parameter 2πnR/λ" },
    ];
  return at.flatMap((w) => {
    const nm = `${formatNumber(w.wavelength * 1e9, 4)} nm`;
    return [
      { symbol: String.raw`Q_\mathrm{sca}`, value: formatSci(w.Qsca, 3), note: `plane-wave scattering efficiency at ${nm} (n = ${formatNumber(w.n, 4)}), for scale` },
      { symbol: "x", value: formatNumber(w.size_parameter, 3), note: `size parameter 2πnR/λ at ${nm}` },
    ];
  });
}

/** A share as a percentage with three figures; below 0.1 % it reads "< 0.1". */
const percent = (share: number) => (share < 1e-3 ? "< 0.1" : formatNumber(100 * share, 3, true));

// --- headline numbers ---------------------------------------------------------------

/** What a mode's frequency means (#113): the explanation's first sentence and the strip's hover text. */
export const frequencyMeaning = (axis: string) =>
  `How many times a second the particle swings back and forth along ${["x", "y", "z"].includes(axis) ? axis : "one of its three directions of swing"}.`;

/** What a corner frequency means (#144): the hover text of the corner frequency under each stiffness in a liquid (#220). */
export const cornerMeaning = (axis: string) =>
  `How fast the particle drifts back along ${["x", "y", "z"].includes(axis) ? axis : "one of its axes"} after the liquid's jostling pushes it away: above this frequency its jiggling fades.`;

/** What a stiffness means (#220): the explanation's first sentence and the strip's hover text in a liquid. */
export const stiffnessMeaning = (axis: string) =>
  `How firmly the trap pulls the particle back along ${["x", "y", "z"].includes(axis) ? axis : "one of its axes"}: the force for each nanometre it is pushed away.`;

/** One mode's stiffness and corner frequency in a liquid (#144): the strip's headline there, the stiffness first (#220). */
export function explainLiquidStiffness(result: Result, index: number): Explanation {
  const block = result.liquid!;
  const m = block.modes[index];
  const fc = formatSI(m.corner_frequency, "Hz");
  const kappa = `${formatNumber(m.stiffness_pN_per_nm, 3)} pN/nm`;
  const where = block.liquid === "other" ? "the liquid" : block.liquid;
  return {
    title: `Stiffness along ${m.name}, in ${where}`,
    meaning: stiffnessMeaning(m.name),
    value: kappa,
    copy: m.stiffness == null ? "" : `${m.stiffness} N/m`,
    formula: "corner-frequency",
    inputs: [
      { symbol: String.raw`\kappa_${m.name}`, value: `${kappa} (${formatSI(m.stiffness, "N/m")})`, note: "the trap's stiffness, from the force around the equilibrium" },
      { symbol: String.raw`f_{c,${m.name}}`, value: fc, note: "corner frequency: where the position spectrum falls to half" },
      { symbol: String.raw`\gamma_\mathrm{s}`, value: `${formatSci(block.drag, 3)} kg/s`, note: "Stokes drag 6πηR" },
      { symbol: String.raw`\eta`, value: `${formatNumber(block.viscosity * 1e3, 3)} mPa s`, note: block.liquid === "other" ? "the liquid's viscosity" : `${block.liquid}'s viscosity at the temperature set` },
      { symbol: String.raw`\sqrt{\langle x^2 \rangle}`, value: formatSI(m.rms, "m"), note: "the thermal spread of the position, √(k_BT/κ)" },
      { symbol: "Q", value: formatNumber(m.quality, 2), note: "√(κm)/γ_s: below 1/2 the particle does not oscillate" },
    ],
    model: model(result, "liquid"),
  };
}

/** What the depth means (#113): the explanation's first sentence and the strip's hover text. */
export const DEPTH_MEANING = "How much energy it takes to knock the particle out of the trap, compared with the thermal energy at the gas's temperature.";

/** k_BT: below this a trap is weak, the gas's heat can knock the particle out (#202; the "firmly" of Ask, ask.ts). */
export const DEPTH_WEAK = 10;
/** k_BT: above this a trap is very deep. */
export const DEPTH_DEEP = 100;

export type DepthTone = "weak" | "solid" | "deep";

/** Where a depth sits on the scale (#202): a word for the tag beside Depth, and its hover text. */
export function depthScale(kT: number): { tone: DepthTone; word: string; title: string } {
  const scale = `Weak below ${DEPTH_WEAK} k_BT, solid up to ${DEPTH_DEEP}, very deep above.`;
  if (kT < DEPTH_WEAK) return { tone: "weak", word: "weak", title: `Weak: the gas's heat can knock the particle out. ${scale}` };
  if (kT <= DEPTH_DEEP) return { tone: "solid", word: "solid", title: `Solid: a gas molecule's kick is far too weak to knock the particle out. ${scale}` };
  return { tone: "deep", word: "very deep", title: `Very deep: the particle stays however long you wait. ${scale}` };
}

/** One mode's frequency. */
export function explainFrequency(result: Result, setup: Setup, index: number): Explanation {
  const mode = result.modes[index];
  const frequency = shownFrequency(result, mode);
  const info = result.models.find((m) => m.quantity === "modes");
  const paul = setup.trap.fields.find((f): f is PaulField => f.kind === "paul");
  const base = {
    title: `Trap frequency along ${mode.name}`,
    meaning: frequencyMeaning(mode.name),
    value: formatSI(frequency, "Hz"),
    copy: frequency == null ? "" : `${frequency} Hz`,
    model: describeModel(info),
  };
  const axis = mode.name as Axis;
  if (result.paul && paul && axis in result.paul.q && !result.optical) {
    const a = { symbol: `a_${axis}`, value: formatNumber(result.paul.a[axis], 3), note: `Mathieu a along ${axis}: the static field` };
    const q = { symbol: `q_${axis}`, value: formatNumber(result.paul.q[axis], 3), note: `Mathieu q along ${axis}: the RF field` };
    const rf = { symbol: String.raw`f_\mathrm{RF}`, value: formatSI(paul.rf_frequency, "Hz", 3, true), note: "RF frequency" };
    if (info?.model === "mathieu") {
      const beta = frequency == null ? null : (2 * frequency) / paul.rf_frequency;
      return {
        ...base,
        formula: "paul-exact",
        inputs: [{ symbol: String.raw`\beta_${axis}`, value: formatNumber(beta, 3), note: "characteristic exponent of the Mathieu equation for a and q" }, a, q, rf],
      };
    }
    return { ...base, formula: "paul-pseudopotential", inputs: [a, q, rf] };
  }
  const cavity = result.cavity?.modes.find((m) => m.name === mode.name);
  if (cavity && mode.frequency != null) {
    return {
      ...base,
      formula: "cavity-frequency",
      inputs: [
        { symbol: String.raw`\Omega/2\pi`, value: formatSI(mode.frequency, "Hz"), note: "with the cavity's spring at the motion's own frequency: what the strip, the sweep and Copy as Python show" },
        {
          symbol: String.raw`\Omega_\mathrm{s}/2\pi`,
          value: formatSI(cavity.frequency_shift == null ? null : mode.frequency - cavity.frequency_shift, "Hz"),
          note: "with the cavity's static spring, which holds only for a cavity much faster than the motion (κ ≫ Ω)",
        },
        { symbol: String.raw`\kappa/2\pi`, value: formatSI(result.cavity!.linewidth, "Hz"), note: "the cavity's linewidth" },
        { symbol: String.raw`\Delta/2\pi`, value: formatSI(result.cavity!.detuning, "Hz"), note: "the laser less the cavity's resonance" },
      ],
      model: model(result, "cavity"),
    };
  }
  return {
    ...base,
    formula: "optical-frequency",
    inputs: [
      { symbol: `k_${mode.name}`, value: formatSI(mode.stiffness, "N/m"), note: "stiffness: how fast the restoring force grows away from the equilibrium" },
      { symbol: "m", value: formatMass(result.particle.mass), note: "mass of the sphere, from its radius and density" },
    ],
  };
}

/**
 * Where the depth was found, and whether it is a lower bound (#121): the
 * depth explanation's notes. Empty for a result from before #121.
 */
export function depthNotes(result: Result): string[] {
  const { along, lower_bound } = result.depth;
  if (along == null) return [];
  const where = along.startsWith("between") ? `${along}, the way out between the two shallowest axes` : `along ${along}`;
  const notes = [
    `The lowest barrier is ${where}. It is searched for along the three axes and the two directions between the two shallowest; a way out in another direction can be lower still.`,
  ];
  if (lower_bound) {
    notes.push(`A lower bound: ${along.startsWith("between") ? along : `along ${along}`} the barrier lies beyond the region searched, where the potential still rises, so the trap is deeper than this.`);
  }
  return notes;
}

/** The trap depth. */
export function explainDepth(result: Result, setup: Setup): Explanation {
  const temperature = environmentOf(setup).temperature;
  const bound = result.depth.lower_bound ? "≥ " : "";
  const info = model(result, "modes");
  const notes = depthNotes(result);
  return {
    title: "Trap depth",
    meaning: DEPTH_MEANING,
    value: `${bound}${formatNumber(result.depth.kT, 3)} k_{B}T`,
    copy: `${result.depth.J} J`,
    formula: "depth",
    inputs: [
      { symbol: "U", value: `${bound}${formatSI(result.depth.J, "J")}`, note: "the lowest barrier, over the three axes and between the two shallowest" },
      { symbol: String.raw`U / k_\mathrm{B}`, value: `${bound}${formatKelvin(result.depth.K)}`, note: "the same as a temperature" },
      { symbol: "T", value: `${formatNumber(temperature, 3, true)} K`, note: "temperature of the environment" },
      ...result.modes.map((m) => ({
        symbol: `U_${m.name}`,
        value: m.depth == null ? "—" : `${m.depth_lower_bound ? "≥ " : ""}${formatNumber(m.depth / (KB * temperature), 3)} k_{B}T`,
        note: `depth along ${m.name}`,
      })),
    ],
    model: info && notes.length ? { ...info, notes: [...notes, ...info.notes] } : info,
  };
}

// --- secondary numbers ----------------------------------------------------------------

/**
 * K's antisymmetric part per block (#101): the curl, which pushes a
 * displaced particle round an axis. Empty without the dynamics block.
 */
function curlInputs(result: Result): Explanation["inputs"] {
  const curl = result.dynamics?.curl;
  if (!curl) return [];
  const blocks = [
    ["xy", "z"],
    ["xz", "y"],
    ["yz", "x"],
  ] as const;
  return blocks.map(([b, about]) => ({
    symbol: String.raw`a_{${b}}`,
    value: curl[b] === 0 ? "0" : formatSI(curl[b], "N/m"),
    note: curl[b] === 0 ? `(K_${b[0]}${b[1]} − K_${b[1]}${b[0]}) / 2: no curl about ${about}` : `(K_${b[0]}${b[1]} − K_${b[1]}${b[0]}) / 2: the curl about ${about}, which pushes the particle round that axis`,
  }));
}

export interface Secondary {
  id: string;
  label: string;
  value: string;
  /** the value as numbers, to compare with a pinned setup's (#120); without it the row compares as shown */
  quantity?: Quantity;
  explain(): Explanation;
}

const meters = (v: number) => formatSI(v, "m");
const ratio = (values: (number | null | undefined)[], format: (v: number) => string): Quantity => ({ values, way: "ratio", format });
const delta = (values: (number | null | undefined)[], format: (v: number) => string): Quantity => ({ values, way: "delta", format });

/** The numbers behind the headline ones, each with its explanation. */
export function secondaryNumbers(result: Result, setup: Setup): Secondary[] {
  const out: Secondary[] = [];
  const env = environmentOf(setup);
  const modeNames = result.modes.map((m) => m.name).join(", ");

  if (result.equilibrium) {
    const eq = result.equilibrium;
    const value = eq.map((c) => (Math.abs(c) < 1e-15 ? "0" : formatSI(c, "m"))).join(" · ");
    out.push({
      id: "position",
      label: "Position (x, y, z)",
      value,
      quantity: delta(eq.map((c) => (Math.abs(c) < 1e-15 ? 0 : c)), meters),
      explain: () => ({
        title: "Equilibrium position",
        meaning: "Where the particle comes to rest: the point where all the forces on it cancel out.",
        where: restsSentence(result, setup) ?? undefined,
        value,
        copy: copyTriple(eq, "m"),
        formula: "equilibrium",
        inputs: [
          { symbol: String.raw`\mathbf{r}_0`, value, note: "where the forces of all the fields add to zero, and pull back from every side" },
          ...(result.breakdown ?? []).map((share, i) => ({
            symbol: String.raw`\mathbf{F}_{${i + 1}}`,
            value: triple(share.force, (v) => formatSI(v, "N")),
            note: `${share.kind === "beam" ? "light" : share.kind === "paul" ? "Paul trap" : share.kind === "cavity" ? "cavity" : "gravity"} (field ${share.fields.map((f) => f + 1).join(", ")})`,
          })),
        ],
        model: model(result, "modes"),
      }),
    });
  }

  // dark or bright: the light at the particle over its peak (#139, #170)
  const light = result.light;
  if (light && light.fraction != null && setup.trap.fields.filter((f) => f.kind === "beam").length > 1) {
    const fraction = light.fraction;
    const value = `${lightPercent(fraction)} of the peak (${light.dark ? "dark" : "bright"})`;
    out.push({
      id: "light",
      label: "Light at the particle",
      value,
      quantity: ratio([fraction], (v) => lightPercent(v)),
      explain: () => ({
        title: "Light at the particle",
        meaning: "How bright the light is where the particle rests, compared with the brightest light nearby: a dark trap holds it where there is little light.",
        value,
        copy: String(fraction),
        formula: "light-fraction",
        inputs: [
          { symbol: String.raw`I(\mathbf{r}_0)`, value: formatSI(light.intensity, "W/m²"), note: "the intensity at the particle" },
          { symbol: String.raw`I_\mathrm{peak}`, value: formatSI(light.peak, "W/m²"), note: "the largest on the three lab planes through the particle, over the searched box" },
        ],
        model: model(result, "optical"),
      }),
    });
  }

  if (result.modes.length) {
    const ks = result.modes.map((m) => m.stiffness);
    const value = triple(ks, (v) => formatSI(v, "N/m"));
    out.push({
      id: "stiffness",
      label: `Stiffness (${modeNames})`,
      value,
      quantity: ratio(ks, (v) => formatSI(v, "N/m")),
      explain: () => ({
        title: "Stiffness",
        meaning: "How strongly the trap pulls the particle back when it moves a little away, like the stiffness of a spring.",
        value,
        copy: copyTriple(ks, "N/m"),
        formula: "stiffness",
        inputs: [
          ...result.modes.map((m) => ({
            symbol: `k_${m.name}`,
            value: formatSI(m.stiffness, "N/m"),
            note: `along (${m.axis.map((c) => formatNumber(c, 2, true)).join(", ")})`,
          })),
          ...curlInputs(result),
        ],
        model: model(result, "modes"),
      }),
    });
  }

  // the frequencies over each other (#244): what a paper's frequencies are best compared by, since
  // papers rarely say where they measured the power, and in a trap of light alone every frequency
  // scales as √(P/ρ), which the ratios cancel
  const moving = result.modes
    .flatMap((m) => (m.frequency != null && m.frequency > 0 ? [{ name: m.name, frequency: m.frequency }] : []))
    .sort((a, b) => b.frequency - a.frequency);
  if (moving.length > 1) {
    const pairs = moving.flatMap((a, i) => moving.slice(i + 1).map((b) => ({ a, b, r: a.frequency / b.frequency })));
    const value = pairs.map(({ a, b, r }) => `f${a.name}/f${b.name} ${formatNumber(r, 3)}`).join(" · ");
    const light = setup.trap.fields.every((f) => f.kind === "beam");
    out.push({
      id: "ratios",
      label: "Frequency ratios",
      value,
      quantity: ratio(pairs.map((p) => p.r), (v) => formatNumber(v, 3)),
      explain: () => ({
        title: "Frequency ratios",
        meaning: light
          ? "How many times faster the particle swings along one axis than along another, a number that does not change with the laser power or the particle's density."
          : "How many times faster the particle swings along one axis than along another.",
        value,
        copy: pairs.map(({ a, b, r }) => `f_${a.name}/f_${b.name} = ${r}`).join(", "),
        formula: "frequency-ratio",
        inputs: pairs.map(({ a, b, r }) => ({
          symbol: String.raw`f_${a.name}/f_${b.name}`,
          value: formatNumber(r, 4),
          note: `${formatSI(a.frequency, "Hz")} over ${formatSI(b.frequency, "Hz")}`,
        })),
        model: light
          ? withNote(
              model(result, "modes"),
              "In a trap made of light alone every frequency grows as the square root of the power over the density, so the ratios cancel both: compare them with an experiment's when its power at the particle is not known.",
            )
          : model(result, "modes"),
      }),
    });
  }

  const liquid = result.liquid;
  if (liquid && result.stable) {
    // in a liquid (#144): the drag, the thermal spread, and the trap frequencies the drag hides
    const where = liquid.liquid === "water" ? "water" : "the liquid";
    const drag = `${formatNumber(liquid.viscosity * 1e3, 3)} mPa s · ${formatSci(liquid.drag, 3)} kg/s`;
    out.push({
      id: "drag",
      label: `Viscosity · Stokes drag in ${where}`,
      value: drag,
      explain: () => ({
        title: `Drag in ${where}`,
        meaning: "How strongly the liquid resists the particle's motion: it is so strong that the particle drifts back to the trap instead of swinging.",
        value: drag,
        copy: `${liquid.drag} kg/s`,
        formula: "corner-frequency",
        inputs: [
          { symbol: String.raw`\eta`, value: `${formatNumber(liquid.viscosity * 1e3, 3)} mPa s`, note: liquid.liquid === "water" ? `water at ${formatNumber(env.temperature, 3, true)} K (Vogel's equation)` : "the viscosity given" },
          { symbol: "R", value: formatSI(setup.particle.radius, "m"), note: "the particle's radius" },
          { symbol: String.raw`\gamma_\mathrm{s}`, value: `${formatSci(liquid.drag, 3)} kg/s`, note: "6πηR" },
          { symbol: String.raw`\gamma_\mathrm{s}/m`, value: `${formatSci(liquid.damping, 3)} /s`, note: "the damping rate, far above the trap frequencies" },
        ],
        model: model(result, "liquid"),
      }),
    });
    const rms = liquid.modes.map((m) => m.rms);
    const spread = triple(rms, (v) => formatSI(v, "m"));
    out.push({
      id: "spread",
      label: `Position spread √⟨x²⟩ (${modeNames})`,
      value: spread,
      quantity: ratio(rms, (v) => formatSI(v, "m")),
      explain: () => ({
        title: "Thermal spread of the position",
        meaning: "How far the particle wanders around the equilibrium, kicked by the liquid's molecules.",
        value: spread,
        copy: copyTriple(rms, "m"),
        formula: "corner-frequency",
        inputs: liquid.modes.map((m) => ({ symbol: String.raw`\sqrt{\langle ${m.name}^2 \rangle}`, value: formatSI(m.rms, "m"), note: `√(k_BT/κ) along ${m.name}` })),
        model: model(result, "liquid"),
      }),
    });
    const fs = result.modes.map((m) => m.frequency);
    const undamped = triple(fs, (v) => formatSI(v, "Hz"));
    out.push({
      id: "undamped",
      label: `Trap frequencies without the drag (${modeNames})`,
      value: undamped,
      explain: () => ({
        title: "Trap frequencies without the drag",
        meaning: "How often the particle would swing in the trap with nothing to slow it; in a liquid it does not swing, so these are not seen.",
        value: undamped,
        copy: copyTriple(fs, "Hz"),
        formula: "optical-frequency",
        inputs: result.modes.map((m, i) => ({ symbol: `f_${m.name}`, value: formatSI(m.frequency, "Hz"), note: `Q = ${formatNumber(liquid.modes[i]?.quality, 2)}: overdamped below 1/2` })),
        model: model(result, "modes"),
      }),
    });
  }

  const dyn = result.dynamics;
  // shown only when the force has a curl that needs damping (#101); without one there is nothing to add
  if (dyn && dyn.damping_needed > 0 && result.modes.length === dyn.growth_rate.length) {
    const p = dyn.pressure_threshold;
    // in a liquid no pressure changes the drag (#144)
    const value = liquid
      ? dyn.unstable
        ? "spirals out: the drag is too weak"
        : "held by the liquid's drag"
      : dyn.unstable
        ? p != null
          ? `spirals out below ${pressureText(p)}`
          : "spirals out at any pressure"
        : `held above ${p != null ? pressureText(p) : "—"}`;
    out.push({
      id: "dynamics",
      label: "Motion with the curl",
      value,
      explain: () => ({
        title: "Motion with the curl and the gas damping",
        meaning: "The light can push the particle round in circles; this says whether that makes its motion grow until it escapes, and how much gas it takes to calm it.",
        value,
        copy: copyTriple(dyn.growth_rate, "1/s"),
        formula: "dynamics",
        inputs: [
          ...result.modes.map((m, i) => ({
            symbol: String.raw`\sigma_${m.name}`,
            value: `${formatSci(dyn.growth_rate[i], 3)} /s`,
            note:
              dyn.growth_rate[i] > 0 && dyn.unstable
                ? `grows along ${m.name}: a factor e every ${formatSI(1 / dyn.growth_rate[i], "s")}`
                : dyn.growth_rate[i] < 0
                  ? `damped along ${m.name}`
                  : `along ${m.name}: neither grows nor decays (no damping)`,
          })),
          { symbol: String.raw`\gamma`, value: `${formatSci(dyn.gas_damping, 3)} /s`, note: liquid ? "the liquid's Stokes drag over the mass" : `gas damping at ${pressureText(env.pressure)}` },
          {
            symbol: String.raw`\gamma^{*}`,
            value: `${formatSci(dyn.damping_needed, 3)} /s`,
            note: dyn.damping_needed > 0 ? "the damping the curl needs: less, and the motion grows" : "no curl: any damping holds it",
          },
          ...(dyn.damping_needed > 0 && !liquid
            ? [
                {
                  symbol: "p^{*}",
                  value: dyn.pressure_threshold != null ? pressureText(dyn.pressure_threshold) : "—",
                  note: dyn.pressure_threshold != null ? "the gas damps enough above this pressure" : "no gas pressure damps enough",
                },
              ]
            : []),
          ...curlInputs(result),
        ],
        model: { name: "Linear stability with the full stiffness matrix", validity: "Valid for small motion", notes: dyn.notes },
      }),
    });
  }

  {
    const p = setup.particle;
    const value = formatMass(result.particle.mass);
    out.push({
      id: "mass",
      label: "Mass",
      value,
      quantity: ratio([result.particle.mass], (v) => formatMass(v)),
      explain: () => ({
        title: "Mass",
        meaning: "How heavy the particle is, from its size and the density of its material.",
        value,
        copy: `${result.particle.mass} kg`,
        formula: "mass",
        inputs: [
          { symbol: "R", value: formatSI(p.radius, "m"), note: "radius" },
          { symbol: String.raw`\rho`, value: `${formatNumber(result.particle.density, 4, true)} kg/m³`, note: p.material ? `density of ${subscript(p.material)}` : "density" },
        ],
        model: null,
      }),
    });
  }

  const paul = setup.trap.fields.find((f): f is PaulField => f.kind === "paul");
  if (result.paul && paul) {
    const pb = result.paul;
    const Q = { symbol: "Q", value: `${result.particle.charge ?? setup.particle.charge ?? 0} e`, note: "charge of the particle" };
    const m = { symbol: "m", value: formatMass(result.particle.mass), note: "mass" };
    const rf = { symbol: String.raw`f_\mathrm{RF}`, value: formatSI(paul.rf_frequency, "Hz", 3, true), note: "RF frequency" };
    const qValue = triple(AXES.map((a) => pb.q[a]), (v) => formatNumber(v, 3));
    out.push({
      id: "mathieu-q",
      label: "Mathieu q (x, y, z)",
      value: qValue,
      quantity: ratio(AXES.map((a) => pb.q[a]), (v) => formatNumber(v, 3)),
      explain: () => ({
        title: "Mathieu q",
        meaning: "How hard the oscillating voltage drives the particle along each axis; once its size passes about 0.9, either sign, it throws the particle out.",
        value: qValue,
        copy: AXES.map((a) => pb.q[a]).join(", "),
        formula: "mathieu-q",
        inputs: [
          Q,
          m,
          rf,
          { symbol: "V", value: `${formatNumber(paul.rf_voltage, 3, true)} V`, note: "RF amplitude" },
          { symbol: "r_0", value: formatSI(paul.r0, "m", 3, true), note: "electrode distance: the curvature c′ goes as η V / r₀²" },
          ...(pb.radial_factor
            ? [
                {
                  symbol: String.raw`\eta`,
                  value: formatNumber(pb.radial_factor.value, 4),
                  note:
                    pb.radial_factor.source === "rods"
                      ? `radial geometry factor, worked out from the rods (radius ${formatSI(paul.rod_radius ?? 0, "m", 3, true)}, ${formatNumber((paul.rod_radius ?? 0) / paul.r0, 3, true)} r₀): 1 for hyperbolic electrodes`
                      : "radial geometry factor, as entered: 1 for hyperbolic electrodes",
                },
              ]
            : []),
        ],
        model: model(result, "modes"),
      }),
    });
    const aValue = triple(AXES.map((a) => pb.a[a]), (v) => formatSci(v, 3));
    out.push({
      id: "mathieu-a",
      label: "Mathieu a (x, y, z)",
      value: aValue,
      quantity: delta(AXES.map((a) => pb.a[a]), (v) => formatSci(v, 3)),
      explain: () => ({
        title: "Mathieu a",
        meaning: "How strongly the steady voltages pull the particle towards the centre (above zero) or push it away (below zero) along each axis.",
        value: aValue,
        copy: AXES.map((a) => pb.a[a]).join(", "),
        formula: "mathieu-a",
        inputs: [
          Q,
          m,
          rf,
          { symbol: "U", value: `${formatNumber(paul.dc_voltage ?? 0, 3, true)} V`, note: "DC offset on the electrodes" },
          ...(paul.geometry === "linear"
            ? [{ symbol: String.raw`U_\mathrm{ec}`, value: `${formatNumber(paul.endcap_voltage ?? 0, 3, true)} V`, note: `end-cap voltage: the well along the trap's axis (${paulAxisOf(paul)})` }]
            : []),
        ],
        model: model(result, "modes"),
      }),
    });
    if (pb.micromotion) {
      const mm = pb.micromotion;
      const value = formatSI(Math.hypot(...mm), "m");
      out.push({
        id: "micromotion",
        label: "Micromotion amplitude",
        value,
        quantity: ratio([Math.hypot(...mm)], meters),
        explain: () => ({
          title: "Micromotion amplitude",
          meaning: "How far the particle jiggles in step with the oscillating voltage, because it rests away from the point where that voltage's field is zero.",
          value,
          copy: `${Math.hypot(...mm)} m`,
          formula: "micromotion",
          inputs: [
            { symbol: String.raw`\mathbf{x}_0`, value: triple(result.equilibrium ?? [0, 0, 0], (v) => formatSI(v, "m")), note: "the equilibrium, away from the RF null" },
            { symbol: "q", value: qValue, note: "Mathieu q per axis" },
            { symbol: "A", value: triple(mm, (v) => formatSI(v, "m")), note: "per axis; the value shown is their length" },
          ],
          model: model(result, "modes"),
        }),
      });
    }
  }

  if (result.optical) {
    const o = result.optical;
    const sca = formatSI(o.P_sca, "W");
    out.push({
      id: "scattered",
      label: "Scattered power",
      value: sca,
      quantity: ratio([o.P_sca], (v) => formatSI(v, "W")),
      explain: () => ({
        title: "Scattered power",
        meaning: "How much light the particle throws out of the beams, as power.",
        value: sca,
        copy: `${o.P_sca} W`,
        formula: "scattered-power",
        inputs: [
          { symbol: "P", value: formatSI(o.power, "W"), note: "the beams' power" },
          ...wavelengthInputs(o),
        ],
        model: model(result, "optical"),
      }),
    });
    const shares = multipoleShares(result);
    if (shares.length) {
      const value = shares
        .filter((s, i) => i === 0 || (i < 3 && s.share >= 0.01))
        .map((s) => `${s.key} ${percent(s.share)} %`)
        .join(" · ");
      out.push({
        id: "multipoles",
        label: "Scattered by multipole",
        value,
        explain: () => ({
          title: "Scattered power by multipole",
          meaning: "How the scattered light splits among its basic patterns: a small sphere radiates like a tiny antenna, a larger one in more complex patterns as well.",
          value,
          copy: shares.map((s) => `${s.key} ${s.power} W`).join(", "),
          formula: "multipole-power",
          inputs: shares
            .filter((s, i) => i === 0 || s.share >= 1e-3 || s.planeWave >= 1e-3)
            .map((s) => ({
              symbol: s.key === "higher" ? String.raw`P_{n \geq 4}` : String.raw`P_\mathrm{${s.key}}`,
              value: `${formatSI(s.power, "W")} (${percent(s.share)} %)`,
              note: `${s.name}; ${percent(s.planeWave)} % for a plane wave on the same sphere`,
            })),
          model: model(result, "optical"),
        }),
      });
    }
    // absorption is Q_ext - Q_sca: a lossless sphere's comes out as negative round-off (-1e-16), shown as 0 (#145);
    // a positive value can be real even at that size (silica, k = 2.5e-16, absorbs attowatts)
    const pAbs = noRoundOff(o.P_abs, o.power);
    const abs = formatSI(pAbs, "W");
    out.push({
      id: "absorbed",
      label: "Absorbed power",
      value: abs,
      quantity: ratio([pAbs], (v) => formatSI(v, "W")),
      explain: () => ({
        title: "Absorbed power",
        meaning: "How much of the light the particle soaks up and turns into heat, as power.",
        value: abs,
        copy: `${pAbs} W`,
        formula: "absorbed-power",
        inputs: [
          { symbol: "P", value: formatSI(o.power, "W"), note: "the beams' power" },
          { symbol: String.raw`Q_\mathrm{abs}`, value: formatSci(noRoundOff(o.Qabs, o.Qext), 3), note: "plane-wave absorption efficiency, for scale" },
          { symbol: "k", value: formatSci(result.particle.k, 3), note: "absorption index of the particle" },
        ],
        model: model(result, "optical"),
      }),
    });
    out.push(...temperatureRows(result, setup));
  }

  for (const lens of result.lenses ?? []) {
    const beam = setup.trap.fields[lens.field];
    const which = setup.trap.fields.filter((f) => f.kind === "beam").length > 1 ? ` (lens ${lens.field + 1})` : "";
    const focus = beam?.kind === "beam" && beam.focus.kind === "asphere" ? beam.focus : null;
    const tilt = focus?.tilt_deg ?? [0, 0];
    const set = [
      { symbol: String.raw`\theta_x, \theta_y`, value: `${formatNumber(tilt[0], 3, true)}°, ${formatNumber(tilt[1], 3, true)}°`, note: "tilt of the lens about its centre" },
      { symbol: "D", value: focus ? formatSI(focus.beam_diameter, "m", 3, true) : "—", note: "beam diameter on the lens (1/e² intensity)" },
    ];
    const lensModel = model(result, "lens");
    const shift = Math.hypot(...lens.focus_shift);
    out.push({
      id: `lens${lens.field}-focus`,
      label: `Focus moved by the lens${which}`,
      value: formatSI(shift, "m"),
      quantity: delta([shift], meters),
      explain: () => ({
        title: "Focus moved by the lens",
        meaning: "How far the lens, tilted or moved off centre, moves the focus from where a lined-up lens puts it.",
        value: formatSI(shift, "m"),
        copy: copyTriple(lens.focus_shift, "m"),
        formula: "lens-focus-shift",
        inputs: [
          { symbol: String.raw`\Delta\mathbf{r}`, value: triple(lens.focus_shift, (v) => formatSI(v, "m")), note: "x, y, z in the lab" },
          ...set,
          { symbol: String.raw`W_\mathrm{rms}`, value: `${formatNumber(lens.rms_waves, 3)} λ`, note: `wavefront error about the focus (${formatNumber(lens.rms_waves_untilted, 3)} λ aligned)` },
        ],
        model: lensModel,
      }),
    });
    out.push({
      id: `lens${lens.field}-clipping`,
      label: `Clipped by the lens${which}`,
      value: `${formatNumber(100 * lens.clipping_loss, 3)} %`,
      quantity: delta([100 * lens.clipping_loss], (v) => `${formatNumber(v, 3)} %`),
      explain: () => ({
        title: "Light clipped by the lens",
        meaning: "The share of the beam's light that misses the lens and never reaches the focus.",
        value: `${formatNumber(100 * lens.clipping_loss, 3)} %`,
        copy: String(lens.clipping_loss),
        formula: "lens-clipping",
        inputs: [...set, { symbol: String.raw`n_\mathrm{glass}`, value: formatNumber(lens.n_glass, 5), note: "the lens glass at the beam's wavelength" }],
        model: lensModel,
      }),
    });
    if (lens.trap_axis_tilt_mrad != null) {
      out.push({
        id: `lens${lens.field}-axis`,
        label: `Trap axis tilted${which}`,
        value: `${formatNumber(lens.trap_axis_tilt_mrad, 3)} mrad`,
        quantity: delta([lens.trap_axis_tilt_mrad], (v) => `${formatNumber(v, 3)} mrad`),
        explain: () => ({
          title: "Trap axis tilted",
          meaning: "How far the trap's axis turns away from the beam's direction when the lens is tilted or off centre.",
          value: `${formatNumber(lens.trap_axis_tilt_mrad!, 3)} mrad`,
          copy: `${lens.trap_axis_tilt_mrad! / 1e3} rad`,
          formula: "trap-axis-tilt",
          inputs: [
            ...set,
            { symbol: String.raw`\boldsymbol{\delta}`, value: `${formatNumber(lens.pointing_mrad[0], 3)}, ${formatNumber(lens.pointing_mrad[1], 3)} mrad`, note: "the light's mean direction behind the lens, off the axis" },
          ],
          model: model(result, "modes"),
        }),
      });
    }
  }

  for (const mirror of result.mirrors ?? []) {
    const beam = setup.trap.fields[mirror.field];
    const which = setup.trap.fields.filter((f) => f.kind === "beam").length > 1 ? ` (mirror ${mirror.field + 1})` : "";
    const focus = beam?.kind === "beam" && beam.focus.kind === "parabolic_mirror" ? beam.focus : null;
    const mirrorModel = model(result, "mirror");
    const value = `${formatNumber(100 * mirror.reflected, 3)} %`;
    const length = (v: number | undefined) => (v == null ? "—" : formatSI(v, "m", 3, true));
    out.push({
      id: `mirror${mirror.field}-reflected`,
      label: `Reflected by the mirror${which}`,
      value,
      quantity: delta([100 * mirror.reflected], (v) => `${formatNumber(v, 3)} %`),
      explain: () => ({
        title: "Light reflected to the focus",
        meaning: "The share of the beam's power the mirror sends to the focus: what does not go through its hole or past its rim.",
        value,
        copy: String(mirror.reflected),
        formula: "mirror-reflected",
        inputs: [
          { symbol: String.raw`\rho_\mathrm{h}`, value: length(focus?.hole_radius ?? 0), note: "radius of the mirror's hole" },
          { symbol: "R", value: length(focus?.rim_radius), note: "radius of the mirror's rim" },
          { symbol: "w", value: length(focus ? focus.beam_diameter / 2 : undefined), note: "the beam's radius (1/e² intensity)" },
        ],
        model: mirrorModel,
      }),
    });
    const rim = `${formatNumber(mirror.rim_angle_deg, 4)}°`;
    out.push({
      id: `mirror${mirror.field}-rim`,
      label: `Light from up to${which}`,
      value: rim,
      quantity: delta([mirror.rim_angle_deg], (v) => `${formatNumber(v, 4)}°`),
      explain: () => ({
        title: mirror.deep ? "Rim angle (a deep mirror: light from beyond 90°)" : "Rim angle",
        meaning: "The widest angle from the mirror's axis at which its light reaches the focus: how far round the particle the mirror reaches.",
        value: rim,
        copy: `${mirror.rim_angle_deg} deg`,
        formula: "mirror-rim-angle",
        inputs: [
          { symbol: "R", value: length(focus?.rim_radius), note: "radius of the mirror's rim" },
          { symbol: "f", value: length(focus?.focal_length), note: "focal length (vertex to focus)" },
          { symbol: String.raw`\alpha_\mathrm{h}`, value: `${formatNumber(mirror.hole_angle_deg, 4)}°`, note: "the hole's edge, seen from the focus" },
        ],
        model: mirrorModel,
      }),
    });
  }

  if (result.rates) {
    const r = result.rates;
    const value = formatSI(r.gas_damping / (2 * Math.PI), "Hz");
    out.push({
      id: "damping",
      label: `Gas damping γ/2π in ${subscript(env.gas)}`,
      value,
      quantity: ratio([r.gas_damping / (2 * Math.PI)], (v) => formatSI(v, "Hz")),
      explain: () => ({
        title: "Gas damping",
        meaning: "How fast the gas around the particle slows its motion down, like friction.",
        value,
        copy: `${r.gas_damping} 1/s`,
        formula: "gas-damping",
        inputs: [
          { symbol: String.raw`\mathrm{Kn}`, value: formatSci(r.gas.knudsen, 3), note: "Knudsen number: mean free path over radius" },
          { symbol: String.raw`\ell`, value: formatSI(r.gas.mean_free_path, "m"), note: `mean free path in ${subscript(env.gas)} at ${toFieldText(env.pressure, "pressure", "mbar", 3)} mbar` },
          { symbol: String.raw`\eta`, value: `${formatSci(r.gas.viscosity, 3)} Pa s`, note: "viscosity of the gas" },
          { symbol: String.raw`\gamma_\mathrm{Epstein}`, value: `${formatSci(r.epstein_damping, 3)} /s`, note: "the free-molecular limit, for comparison" },
        ],
        model: model(result, "gas_damping"),
      }),
    });
    const reheat = triple(r.reheating_phonons_per_s, (v) => formatSci(v, 3));
    out.push({
      id: "reheating",
      label: `Heating of the motion, in phonons/s (${modeNames})`,
      value: reheat,
      quantity: ratio(r.reheating_phonons_per_s, (v) => formatSci(v, 3)),
      explain: () => ({
        title: "Heating of the motion",
        meaning: "How fast the gas and the light heat the particle's motion, counted in the smallest steps of motion energy per second.",
        value: `${reheat} phonons/s`,
        copy: copyTriple(r.reheating_phonons_per_s, "1/s"),
        formula: "reheating",
        inputs: r.modes.flatMap((m) => [
          { symbol: String.raw`\Gamma_{\mathrm{gas},${m.name}}`, value: `${formatSci(m.gas_heating, 3)} /s`, note: `gas heating along ${m.name}` },
          { symbol: String.raw`\Gamma_{\mathrm{recoil},${m.name}}`, value: `${formatSci(m.recoil_heating, 3)} /s`, note: `photon recoil along ${m.name}` },
        ]),
        model: model(result, "recoil_heating"),
      }),
    });
    // Γ_recoil/Ω, the number papers quote, split into scattered photons and beam photons (#78, #95)
    const omegaOf = (name: string) => {
      const f = result.modes.find((m) => m.name === name)?.frequency;
      return f ? 2 * Math.PI * f : null;
    };
    const perOmega = (v: number | null | undefined, name: string) => {
      const om = omegaOf(name);
      return v == null || om == null ? null : v / om;
    };
    const recoilRatio = r.modes.map((m) => perOmega(m.recoil_heating, m.name));
    if (recoilRatio.some((v) => v != null)) {
      const value = triple(recoilRatio, (v) => formatSci(v, 3));
      const mean = r.scattered_moments?.mean;
      // the photon picture (#78) ties the cross term to <n>: forward scattering gives back part of the
      // beam photon's kick. The information (#95) does not: there it is the interference of the light
      // scattered from the field's gradient and from the moved sphere, along any axis.
      const photonPicture = result.models.find((m) => m.quantity === "recoil_heating")?.model !== "information";
      const crossNote = (cross: number, axis: string) =>
        !photonPicture
          ? `interference of the scattered and beam photons' kicks, along ${axis}`
          : cross < 0
            ? `forward scattering gives back part of the beam photon's kick, along ${axis}`
            : `backward scattering adds to the beam photon's kick, along ${axis}`;
      out.push({
        id: "recoil",
        label: `Photon recoil Γ/Ω (${modeNames})`,
        value,
        quantity: ratio(recoilRatio, (v) => formatSci(v, 3)),
        explain: () => ({
          title: "Photon recoil per radian of swing",
          meaning: "How much the light's kicks heat the motion while the particle swings through one radian, about a sixth of a full swing, counted in the smallest steps of motion energy.",
          value,
          copy: recoilRatio.map((v) => (v == null ? "" : String(v))).join(", "),
          formula: "recoil",
          inputs: [
            ...r.modes.flatMap((m) => {
              const rows = [
                { symbol: String.raw`\Gamma_{\mathrm{sca},${m.name}}/\Omega_{${m.name}}`, value: formatSci(perOmega(m.recoil_scattered, m.name), 3), note: `scattered photons, along ${m.name}` },
                { symbol: String.raw`\Gamma_{\mathrm{beam},${m.name}}/\Omega_{${m.name}}`, value: formatSci(perOmega(m.recoil_incident, m.name), 3), note: `photons taken from the beam (the field's gradient at the sphere), along ${m.name}` },
              ];
              const cross = m.recoil_cross ?? 0;
              if (m.recoil_heating != null && Math.abs(cross) > 1e-6 * Math.abs(m.recoil_heating)) {
                rows.push({
                  symbol: String.raw`\Gamma_{\times,${m.name}}/\Omega_{${m.name}}`,
                  value: formatSci(perOmega(cross, m.name), 3),
                  note: crossNote(cross, m.name),
                });
              }
              return rows;
            }),
            ...(mean ? [{ symbol: String.raw`\langle \hat{n} \rangle`, value: mean.map((v) => formatNumber(Math.abs(v) < 1e-9 ? 0 : v, 3)).join(" · "), note: "mean direction of the scattered photons (x · y · z)" }] : []),
          ],
          model: model(result, "recoil_heating"),
        }),
      });
    }
    // the dipole formula papers quote, in their convention and the physical one, side by side (#139, #170)
    const dipole = result.recoil_ratio?.modes;
    if (dipole?.some((m) => m.paper != null)) {
      const paper = dipole.map((m) => m.paper);
      const physical = dipole.map((m) => m.physical);
      const explainDipole = (): Explanation => ({
        title: "Recoil per radian of swing, as papers write it",
        meaning:
          "The heating by scattered photons from the simpler formula of Jain et al. (2016) and Illetschek et al. (2026), which treats the sphere as a point.",
        value: triple(paper, (v) => formatSci(v, 3)),
        copy: paper.map((v) => (v == null ? "" : String(v))).join(", "),
        formula: "recoil-dipole",
        inputs: dipole.flatMap((m) => [
          { symbol: String.raw`(\Gamma/\Omega)_{${m.name}}^\mathrm{paper}`, value: formatSci(m.paper, 3), note: `P_sca as arXiv:2607.09896 counts it (ED, MD, EQ, MQ without the factor 4), along ${m.name}` },
          { symbol: String.raw`(\Gamma/\Omega)_{${m.name}}^\mathrm{phys}`, value: formatSci(m.physical, 3), note: `the physical P_sca, four times the paper's, along ${m.name}` },
          { symbol: String.raw`(\Gamma/\Omega)_{${m.name}}^\mathrm{levtrap}`, value: formatSci(m.levtrap, 3), note: `levtrap's own recoil, from the light's position information, along ${m.name}` },
        ]),
        model: withNote(
          model(result, "recoil_heating"),
          "The formula gives every axis the same factor 1/5, while a point dipole gets 1/5 along the polarisation, 2/5 across it and 7/5 along the beam. The paper convention counts a quarter of the physical scattered power; the physical row uses all of it. Why levtrap's own number (Photon recoil Γ/Ω) differs: it counts the kicks along each axis separately, the photons the sphere takes from the beam as well as those it scatters, and every multipole, so it does not reduce to this formula, and in a dark focus it can be far larger.",
        ),
      });
      for (const [id, label, values] of [
        ["recoil-dipole", `Recoil Γ/Ω, dipole formula, paper convention: ¼ of the physical P_sca, no axis factors (${modeNames})`, paper],
        ["recoil-dipole-physical", `Recoil Γ/Ω, dipole formula, physical P_sca (${modeNames})`, physical],
      ] as const) {
        if (!values.some((v) => v != null)) continue;
        out.push({
          id,
          label,
          value: triple(values, (v) => formatSci(v, 3)),
          quantity: ratio(values, (v) => formatSci(v, 3)),
          explain: () => ({ ...explainDipole(), value: triple(values, (v) => formatSci(v, 3)), copy: values.map((v) => (v == null ? "" : String(v))).join(", ") }),
        });
      }
    }
    const crossover = r.modes.map((m) => m.crossover_pressure);
    if (crossover.every((p) => p != null)) {
      const value = `${crossover.map((p) => toFieldText(p!, "pressure", "mbar", 2)).join(" · ")} mbar`;
      out.push({
        id: "crossover",
        label: `Recoil exceeds gas heating below (${modeNames})`,
        value,
        quantity: ratio(crossover, (v) => `${toFieldText(v, "pressure", "mbar", 2)} mbar`),
        explain: () => ({
          title: "Recoil-limited below",
          meaning: "The pressure below which the light's kicks heat the particle's motion more than the gas does.",
          value,
          copy: copyTriple(crossover, "Pa"),
          formula: "crossover",
          inputs: r.modes.map((m) => ({
            symbol: `p_${m.name}`,
            value: `${toFieldText(m.crossover_pressure!, "pressure", "mbar", 3)} mbar`,
            note: `below this, photon recoil heats the ${m.name} mode more than the gas`,
          })),
          model: model(result, "recoil_heating"),
        }),
      });
    }
  }
  if (result.cavity) out.push(...cavityNumbers(result, result.cavity, modeNames));
  // for a cooling experiment the heating per mode is the number that matters (#245): first, and the
  // recoil's Γ/Ω variants, which papers quote, after the rest as detail
  const RECOIL = ["recoil", "recoil-dipole", "recoil-dipole-physical"];
  const rank = (row: Secondary) => (row.id === "reheating" ? 0 : RECOIL.includes(row.id) ? 2 : 1);
  out.sort((a, b) => rank(a) - rank(b));
  return out;
}

/** The cavity's numbers (#120): the motion's coupling to it, the cooling, the occupation, its photons. */
function cavityNumbers(result: Result, c: NonNullable<Result["cavity"]>, modeNames: string): Secondary[] {
  const out: Secondary[] = [];
  const cavityModel = model(result, "cavity");
  const hz = (v: number | null | undefined) => (v == null ? "—" : formatSI(v, "Hz"));
  const parameters = [
    { symbol: String.raw`\kappa/2\pi`, value: formatSI(c.linewidth, "Hz"), note: `the cavity's linewidth (finesse ${formatNumber(c.finesse, 4, true)})` },
    { symbol: String.raw`\Delta/2\pi`, value: formatSI(c.detuning, "Hz"), note: "the laser less the cavity's resonance; negative cools" },
    { symbol: "E_c", value: `${formatNumber(c.field_per_photon, 3)} V/m`, note: `the field of one photon in the mode volume V = ${formatSci(c.mode_volume, 3)} m³` },
  ];
  const coupling = c.modes.map((m) => m.coupling);
  const gValue = triple(coupling, hz);
  out.push({
    id: "cavity-coupling",
    label: `Cavity coupling g/2π (${modeNames})`,
    value: gValue,
    quantity: ratio(coupling, (v) => formatSI(v, "Hz")),
    explain: () => ({
      title: "Coupling of the motion to the cavity",
      meaning: "How strongly the particle's motion along each axis changes the light it scatters into the cavity.",
      value: gValue,
      copy: copyTriple(coupling.map((v) => (v == null ? null : 2 * Math.PI * v)), "rad/s"),
      formula: "cavity-coupling",
      inputs: [
        { symbol: String.raw`|\mathbf{E}\cdot\hat{\boldsymbol{\epsilon}}|`, value: `${formatSci(c.drive_field, 3)} V/m`, note: "the beam's field across the cavity's axis" },
        ...parameters,
      ],
      model: cavityModel,
    }),
  });
  const cooling = c.modes.map((m) => m.cooling_rate);
  const coolValue = triple(cooling, (v) => (v == null ? "—" : `${formatSci(v, 3)} /s`));
  out.push({
    id: "cavity-cooling",
    label: `Cavity cooling rate (${modeNames})`,
    value: coolValue,
    quantity: ratio(cooling, (v) => `${formatSci(v, 3)} /s`),
    explain: () => ({
      title: "Cavity cooling rate",
      meaning: "How fast the cavity takes energy out of the particle's motion; negative means it heats.",
      value: coolValue,
      copy: copyTriple(cooling, "1/s"),
      formula: "cavity-cooling",
      inputs: [
        ...c.modes.flatMap((m) => [
          { symbol: String.raw`A_{-,${m.name}}`, value: m.anti_stokes == null ? "—" : `${formatSci(m.anti_stokes, 3)} /s`, note: `phonons scattered out, along ${m.name}` },
          { symbol: String.raw`A_{+,${m.name}}`, value: m.stokes == null ? "—" : `${formatSci(m.stokes, 3)} /s`, note: `phonons scattered in, along ${m.name}` },
          { symbol: String.raw`\Omega_{${m.name}}/2\pi`, value: hz(m.frequency), note: `the frequency with the cavity's spring at it, along ${m.name}` },
        ]),
        ...parameters,
      ],
      model: cavityModel,
    }),
  });
  const occupation = c.modes.map((m) => m.occupation);
  const occValue = triple(occupation, (v) => (v == null ? "—" : formatSci(v, 3)));
  out.push({
    id: "cavity-occupation",
    label: `Occupation with the cavity (${modeNames})`,
    value: occValue,
    quantity: ratio(occupation, (v) => formatSci(v, 3)),
    explain: () => ({
      title: "Occupation with the cavity",
      meaning: "How many quanta of motion the particle keeps on average once the cavity's cooling balances the heating by the gas and the light; below one is near the ground state.",
      value: occValue,
      copy: occupation.map((v) => (v == null ? "" : String(v))).join(", "),
      formula: "cavity-occupation",
      inputs: c.modes.flatMap((m) => {
        const heat = result.rates?.modes.find((r) => r.name === m.name)?.reheating;
        return [
          { symbol: String.raw`\Gamma_{\mathrm{heat},${m.name}}`, value: heat == null ? "—" : `${formatSci(heat, 3)} /s`, note: `heating by the gas and the light, along ${m.name}` },
          { symbol: String.raw`\bar{n}_{\mathrm{min},${m.name}}`, value: m.occupation_min == null ? "—" : formatSci(m.occupation_min, 3), note: `what the cavity alone reaches, along ${m.name}` },
        ];
      }),
      model: cavityModel,
    }),
  });
  const photons = formatSci(c.photons, 3);
  out.push({
    id: "cavity-photons",
    label: "Photons in the cavity",
    value: photons,
    quantity: ratio([c.photons], (v) => formatSci(v, 3)),
    explain: () => ({
      title: "Photons in the cavity",
      meaning: "How many photons the particle scatters into the cavity where it rests; none at a node, many at an antinode.",
      value: photons,
      copy: String(c.photons),
      formula: "cavity-photons",
      inputs: [{ symbol: String.raw`|G|/2\pi\hbar`, value: formatSI(c.drive, "Hz"), note: "the beam's drive of the cavity through the particle" }, ...parameters],
      model: cavityModel,
    }),
  });
  return out;
}

/** An absorption (Q_ext - Q_sca, which cannot be negative) as 0 when it is negative round-off of `scale`:
 *  above -1e-12 of it (#145). Exports keep the engine's number. */
export function noRoundOff(value: number, scale: number): number {
  return value < 0 && value >= -1e-12 * Math.abs(scale) ? 0 : value;
}

/** A pressure in Pa as labs quote it, in mbar. */
const mbar = pressureText;

/** The particle's temperature from the light it absorbs (#160): in a gas at least T; in a liquid the rise. */
export function temperatureRows(result: Result, setup: Setup): Secondary[] {
  const th = result.thermal;
  const radius = formatSI(setup.particle.radius, "m", 3, true);
  if (th) {
    const value = `≥ ${formatNumber(th.temperature, 4, true)} K`;
    const lim = th.limit;
    const limitNote = lim
      ? lim.below_pressure != null
        ? `it ${lim.what} at ${formatNumber(lim.temperature, 4, true)} K: reached below about ${mbar(lim.below_pressure)} (${lim.source})`
        : `it ${lim.what} at ${formatNumber(lim.temperature, 4, true)} K: not reached at any pressure (${lim.source})`
      : "";
    const hot = th.curve.filter((c) => c.temperature >= th.gas_temperature + 1);
    return [
      {
        id: "temperature",
        label: "Particle temperature",
        value,
        quantity: delta([th.temperature], (v) => `${formatNumber(v, 4, true)} K`),
        explain: () => ({
          title: "Particle temperature",
          meaning:
            "At least how hot the light the particle absorbs makes it, once the gas and its own glow carry the heat away as fast as it comes in.",
          value,
          copy: `${th.temperature} K`,
          formula: "particle-temperature",
          inputs: [
            { symbol: String.raw`P_\mathrm{abs}`, value: formatSI(th.P_abs, "W"), note: "absorbed power at the equilibrium" },
            { symbol: String.raw`T_\mathrm{gas}`, value: `${formatNumber(th.gas_temperature, 4, true)} K`, note: "the gas and the walls" },
            { symbol: "p", value: mbar(environmentOf(setup).pressure), note: "pressure" },
            { symbol: "R", value: radius, note: "radius" },
            { symbol: String.raw`G_\mathrm{gas}`, value: `${formatSci(th.conductance.gas, 3)} W/K`, note: "heat carried by the gas per kelvin" },
            { symbol: String.raw`4\varepsilon\sigma A T_\mathrm{gas}^3`, value: `${formatSci(th.conductance.radiation, 3)} W/K`, note: "heat radiated per kelvin, near the gas temperature" },
            { symbol: String.raw`\alpha, \varepsilon`, value: `${th.accommodation}, ${th.emissivity}`, note: "accommodation and emissivity: 1 loses the most heat, so T is a lower bound" },
            {
              symbol: String.raw`T(p)`,
              value: hot.length ? `${formatNumber(Math.max(...hot.map((c) => c.temperature)), 4, true)} K` : "≈ T_gas",
              note: hot.length ? `the hottest at any pressure; 1 K above the gas below about ${mbar(Math.max(...hot.map((c) => c.pressure)))}` : "never 1 K above the gas, from 1e-9 to 1e3 mbar",
            },
            ...(lim
              ? [{ symbol: String.raw`T_\mathrm{limit}`, value: `${formatNumber(lim.temperature, 4, true)} K`, note: limitNote }]
              : []),
            ...(th.k_over_10 != null
              ? [{ symbol: String.raw`T(k/10)`, value: `≥ ${formatNumber(th.k_over_10, 4, true)} K`, note: "the material's k is only an upper bound: the same with a tenth of it" }]
              : []),
          ],
          model: model(result, "thermal"),
        }),
      },
    ];
  }
  const heat = result.liquid?.heating;
  if (!heat) return [];
  const value = `+${formatNumber(heat.rise, 3, true)} K`;
  return [
    {
      id: "temperature",
      label: "Heating of the bead",
      value,
      quantity: delta([heat.rise], (v) => `${formatNumber(v, 3, true)} K`),
      explain: () => ({
        title: "Heating of the bead",
        meaning: "How much warmer than the liquid the absorbed light makes the bead's surface; the liquid around it warms less, falling off with distance.",
        value,
        copy: `${heat.rise} K`,
        formula: "liquid-heating",
        inputs: [
          { symbol: String.raw`P_\mathrm{abs}`, value: formatSI(heat.P_abs, "W"), note: "absorbed power at the equilibrium" },
          { symbol: "R", value: radius, note: "radius" },
          { symbol: String.raw`\kappa`, value: `${formatNumber(heat.conductivity, 3, true)} W/(m K)`, note: `thermal conductivity of ${heat.liquid}` },
        ],
        model: withNote(model(result, "liquid"), "heat leaves by conduction into the liquid (no convection); the liquid warms less with distance, as R / r"),
      }),
    },
  ];
}
