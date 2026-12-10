/**
 * The numbers of a Result as a file: CSV (one quantity per row, SI units,
 * the model behind it) or JSON (the setup and the engine's whole Result).
 * The radiation pattern is solved apart from the main answer; once the
 * Radiation tab or the scene has it for this setup it goes into both (#75).
 * Both say which levtrap computed the numbers and when, or that they were
 * recorded with a preset (#111, lib/version.ts): the CSV in its first line,
 * the JSON in result.engine and result.computed (or result.recorded).
 */
import type { Pattern, Result, Setup } from "../../engine/types.ts";
import { shownFrequency } from "../answer.ts";
import { atTrapNA, collectedAgainstNA, informationAgainstNA, LENS_DIRECTIONS } from "../plots/data.ts";
import { csvHeadLine, PAGE_BUILD, type Provenance } from "../../lib/version.ts";
import { csvText } from "./download.ts";

export interface Row {
  quantity: string;
  axis: string;
  value: number | string | null;
  unit: string;
  model: string;
}

const modelOf = (result: Result, quantity: string) => {
  const m = result.models.find((x) => x.quantity === quantity);
  return m ? `${m.model} (${m.validity})` : "";
};

/** Every number the screen shows, one per row. */
export function resultRows(result: Result): Row[] {
  const rows: Row[] = [];
  const modes = modelOf(result, "modes");
  const add = (quantity: string, axis: string, value: Row["value"], unit: string, model = modes) => rows.push({ quantity, axis, value, unit, model });
  add("stable", "", result.stable ? "true" : "false", "");
  for (const m of result.modes) add("trap frequency", m.name, shownFrequency(result, m), "Hz");
  for (const m of result.modes) add("stiffness", m.name, m.stiffness, "N/m");
  for (const m of result.modes) add("depth along axis", m.name, m.depth, "J");
  // the line the depth was found along: an axis, or "between z and x" (#121)
  const along = result.depth.along ?? "";
  add("depth", along, result.depth.J, "J");
  add("depth", along, result.depth.K, "K");
  add("depth", along, result.depth.kT, "k_BT");
  if (result.depth.lower_bound !== undefined) add("depth is a lower bound", along, result.depth.lower_bound ? "true" : "false", "");
  (result.equilibrium ?? [null, null, null]).forEach((c, i) => add("equilibrium position", "xyz"[i], c, "m"));
  add("mass", "", result.particle.mass, "kg", "");
  if (result.optical) {
    const optical = modelOf(result, "optical");
    add("scattered power", "", result.optical.P_sca, "W", optical);
    // the beams' own split of the scattered power at the equilibrium (#80)
    const split = result.optical.P_sca_multipoles;
    if (split) for (const [key, value] of Object.entries(split)) add("scattered power by multipole", key, value, "W", optical);
    add("absorbed power", "", result.optical.P_abs, "W", optical);
  }
  if (result.paul) {
    for (const axis of ["x", "y", "z"] as const) add("Mathieu a", axis, result.paul.a[axis], "");
    for (const axis of ["x", "y", "z"] as const) add("Mathieu q", axis, result.paul.q[axis], "");
    (result.paul.micromotion ?? [null, null, null]).forEach((a, i) => add("micromotion amplitude", "xyz"[i], a, "m"));
  }
  for (const lens of result.lenses ?? []) {
    const m = modelOf(result, "lens");
    lens.focus_shift.forEach((c, i) => add(`focus shift by lens ${lens.field + 1}`, "xyz"[i], c, "m", m));
    add(`clipping loss of lens ${lens.field + 1}`, "", lens.clipping_loss, "", m);
    add(`wavefront error behind lens ${lens.field + 1}`, "", lens.rms_waves, "waves rms", m);
    add(`trap axis tilt by lens ${lens.field + 1}`, "", lens.trap_axis_tilt_mrad, "mrad");
  }
  for (const mirror of result.mirrors ?? []) {
    const m = modelOf(result, "mirror");
    add(`reflected by mirror ${mirror.field + 1}`, "", mirror.reflected, "", m);
    add(`rim angle of mirror ${mirror.field + 1}`, "", mirror.rim_angle_deg, "deg", m);
    add(`hole angle of mirror ${mirror.field + 1}`, "", mirror.hole_angle_deg, "deg", m);
  }
  if (result.rates) {
    add("gas damping", "", result.rates.gas_damping, "1/s", modelOf(result, "gas_damping"));
    const recoil = modelOf(result, "recoil_heating");
    for (const m of result.rates.modes) add("reheating", m.name, m.reheating, "phonons/s", recoil);
    for (const m of result.rates.modes) add("recoil heating", m.name, m.recoil_heating, "phonons/s", recoil);
    for (const m of result.rates.modes) add("recoil heating by scattered photons", m.name, m.recoil_scattered, "phonons/s", recoil);
    for (const m of result.rates.modes) add("recoil heating by beam photons", m.name, m.recoil_incident, "phonons/s", recoil);
    for (const m of result.rates.modes) add("recoil heating cross term", m.name, m.recoil_cross, "phonons/s", recoil);
    for (const m of result.rates.modes) add("recoil exceeds gas heating below", m.name, m.crossover_pressure, "Pa", recoil);
  }
  if (result.liquid) {
    // in a liquid (#144): Stokes drag and the overdamped motion
    const model = modelOf(result, "liquid");
    const l = result.liquid;
    add("viscosity", "", l.viscosity, "Pa s", model);
    add("Stokes drag", "", l.drag, "kg/s", model);
    add("damping rate", "", l.damping, "1/s", model);
    for (const m of l.modes) add("stiffness", m.name, m.stiffness_pN_per_nm, "pN/nm", model);
    for (const m of l.modes) add("corner frequency", m.name, m.corner_frequency, "Hz", model);
    for (const m of l.modes) add("position variance", m.name, m.variance, "m²", model);
    for (const m of l.modes) add("position rms", m.name, m.rms, "m", model);
    for (const m of l.modes) add("quality factor", m.name, m.quality, "", model);
  }
  if (result.light) {
    // where the particle sits in the light (#139)
    const model = "intensity at the equilibrium over its peak on the three lab planes";
    add("intensity at the particle", "", result.light.intensity, "W/m²", model);
    add("light at the particle over its peak", "", result.light.fraction, "", model);
    add("dark trap (below 10 % of the peak)", "", result.light.dark ? "true" : "false", "", model);
  }
  if (result.recoil_ratio) {
    // Γ/Ω three ways (#139): the dipole formula with two P_sca conventions, and levtrap's own
    const model = "ω P_sca / (5 m c² Ω²)";
    for (const m of result.recoil_ratio.modes) add("recoil Γ/Ω by the dipole formula with P_sca as in arXiv:2607.09896", m.name, m.paper, "", model);
    for (const m of result.recoil_ratio.modes) add("recoil Γ/Ω by the dipole formula with the physical P_sca", m.name, m.physical, "", model);
    for (const m of result.recoil_ratio.modes) add("recoil Γ/Ω by levtrap", m.name, m.levtrap, "", modelOf(result, "recoil_heating"));
  }
  const dyn = result.dynamics;
  if (dyn) {
    // the motion with the curl of the force and the gas damping (#101); "stable" is the static verdict
    const model = "linear stability: full stiffness matrix with the gas damping";
    add("spirals out at this pressure", "", dyn.unstable ? "true" : "false", "", model);
    result.modes.forEach((m, i) => add("growth rate", m.name, dyn.growth_rate[i] ?? null, "1/s", model));
    add("damping needed", "", dyn.damping_needed, "1/s", model);
    add("spirals out below", "", dyn.pressure_threshold, "Pa", model);
    for (const b of ["xy", "xz", "yz"] as const) add("curl of the stiffness", b, dyn.curl[b], "N/m", model);
  }
  if (result.cavity) {
    // the cavity driven by coherent scattering (#120)
    const c = result.cavity;
    const model = modelOf(result, "cavity");
    add("cavity linewidth κ/2π", "", c.linewidth, "Hz", model);
    add("cavity finesse", "", c.finesse, "", model);
    add("cavity detuning Δ/2π", "", c.detuning, "Hz", model);
    add("cavity photons", "", c.photons, "", model);
    for (const m of c.modes) add("cavity coupling g/2π", m.name, m.coupling, "Hz", model);
    for (const m of c.modes) add("cavity cooling rate", m.name, m.cooling_rate, "1/s", model);
    for (const m of c.modes) add("occupation with the cavity", m.name, m.occupation, "", model);
    for (const m of c.modes) add("occupation the cavity alone reaches", m.name, m.occupation_min, "", model);
    for (const m of c.modes) add("frequency with the cavity's spring", m.name, m.frequency, "Hz", model);
  }
  if (result.pattern) patternRows(result.pattern, add, modelOf(result, "pattern") || "mie (ok)");
  return rows;
}

/**
 * The Radiation tab's numbers (#75): what a lens of each NA collects, in each
 * direction and forward + backward together, and what lenses of the trapping
 * lens's NA collect.
 */
function patternRows(p: Pattern, add: (quantity: string, axis: string, value: Row["value"], unit: string, model?: string) => void, model: string) {
  add("scattered power (pattern)", "", p.P_sca, "W", model);
  for (const d of LENS_DIRECTIONS) {
    const light = collectedAgainstNA(p, d.value);
    if (light) p.NA.forEach((na, i) => add(`light collected by ${d.name} at NA ${na}`, "", light[i], "", model));
    for (const ax of ["x", "y", "z"] as const) {
      const info = informationAgainstNA(p, d.value, ax);
      if (info) p.NA.forEach((na, i) => add(`position information collected by ${d.name} at NA ${na}`, ax, info[i], "", model));
    }
  }
  for (const d of LENS_DIRECTIONS) {
    const at = atTrapNA(p, d.value);
    if (!at) continue;
    const name = `${d.name} at the trapping lens's NA ${p.trap_NA}`;
    add(`light collected by ${name}`, "", at.collection, "", model);
    for (const ax of ["x", "y", "z"] as const) add(`position information collected by ${name}`, ax, at.information[ax], "", model);
  }
}

/** The main answer with the pattern computed apart for the same setup, if there is one (#75). */
export function withPattern(result: Result | null, pattern: Pattern | null | undefined): Result | null {
  if (!result || !pattern || result.pattern) return result;
  return { ...result, pattern };
}

/** The rows, after a first line that says where they came from (pandas: read_csv(path, comment="#")). */
export function resultsCsv(result: Result, from: Provenance, setup?: Setup): string {
  // the outputs, then every input of the setup (#143): one file holds the whole computation
  const rows = [...resultRows(result), ...(setup ? inputRows(setup) : [])];
  return `${csvHeadLine(from)}\n${csvText(
    ["quantity", "axis", "value", "unit", "model"],
    rows.map((r) => [r.quantity, r.axis, r.value, r.unit, r.model]),
  )}`;
}

/**
 * Every input of a setup, one row each (#143): the quantity is "input" and
 * the axis the key's path ("trap.fields[0].power"), the value as the setup
 * file holds it (SI units).
 */
export function inputRows(setup: Setup): Row[] {
  const rows: Row[] = [];
  const walk = (x: unknown, path: string) => {
    if (x === undefined) return;
    if (x === null || typeof x !== "object") {
      rows.push({ quantity: "input", axis: path, value: typeof x === "boolean" ? String(x) : (x as number | string | null), unit: "", model: "" });
      return;
    }
    if (Array.isArray(x)) x.forEach((v, i) => walk(v, `${path}[${i}]`));
    else for (const [k, v] of Object.entries(x)) walk(v, path ? `${path}.${k}` : k);
  };
  walk(setup, "");
  return rows;
}

/**
 * The setup and its whole Result, as the engine returned it, with the build
 * that computed it in `engine` and the time in `computed` (ISO 8601). A
 * recorded result keeps the version it was recorded with and says
 * `recorded: true`; it has no time. `levtrap` is the page that exported it.
 */
export function resultsJson(setup: Setup, result: Result, from: Provenance): string {
  const stamped = { ...result, engine: from.engine, ...(from.recorded ? { recorded: true } : { computed: from.computed }) };
  return `${JSON.stringify({ format: "levtrap result", levtrap: PAGE_BUILD.version || null, setup, result: stamped }, null, 2)}\n`;
}
