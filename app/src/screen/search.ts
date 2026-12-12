/**
 * The search box (#141; ⌘K / Ctrl K): every input, output, plot and action
 * by name or by a synonym, and where it is. No React here; Search.tsx draws
 * the box and Screen.tsx goes there: it opens the part, the tab or the second
 * row, and the control is highlighted as a tour step highlights one (#134).
 */
import type { Result, Setup } from "../engine/types.ts";
import type { TabId } from "./Dock.tsx";
import { secondaryNumbers } from "./explain.ts";
import { partsOf, type PartId, type PartKind } from "./model.ts";

export type EntryKind = "part" | "input" | "output" | "plot" | "action";
export type Action = "presets" | "open" | "save" | "share" | "python" | "csv" | "json" | "png" | "mytrap" | "tour" | "report" | "learn" | "checks";

/** Where an entry is: what to open, and the control to highlight. */
export interface Go {
  part?: PartId;
  tab?: TabId;
  /** the second row of numbers ("More") */
  more?: boolean;
  action?: Action;
}

export interface Entry {
  id: string;
  title: string;
  kind: EntryKind;
  /** a line under the title: where it is */
  where: string;
  /** names it is also known by, misspellings included */
  words: string[];
  go: Go;
  /** CSS selectors of the control, tried in order */
  target: string[];
}

const id = (testId: string) => `[data-testid="${testId}"]`;

/** Each part's inputs: the field's id after the part's prefix, its label, and other names for it. */
const INPUTS: Record<PartKind, [string, string, string[]][]> = {
  particle: [
    ["radius", "Radius", ["size", "diameter", "particle size", "sphere size", "radious", "raduis"]],
    ["material", "Material", ["silica", "glass", "sio2", "polystyrene", "index", "refractive index"]],
    ["density", "Density", ["mass density"]],
    ["mass", "Mass", ["weight"]],
    ["n", "Refractive index n", ["index", "refractive index"]],
    ["k", "Absorption k", ["extinction coefficient", "absorption", "imaginary index"]],
    ["charge", "Charge", ["electrons", "elementary charges", "net charge"]],
  ],
  environment: [
    ["medium", "Medium", ["liquid", "water", "gas or liquid", "vacuum"]],
    ["pressure", "Pressure", ["vacuum", "mbar", "gas pressure", "pressur"]],
    ["gas", "Gas", ["nitrogen", "helium", "air"]],
    ["temperature", "Temperature", ["kelvin", "heat bath", "temprature"]],
    ["medium_index", "Medium index", ["refractive index of the medium", "immersion"]],
    ["viscosity", "Viscosity", ["liquid viscosity", "drag"]],
  ],
  beam: [
    ["wavelength", "Wavelength", ["lambda", "colour", "color", "laser wavelength", "wavelenght"]],
    ["power", "Power", ["laser power", "intensity", "watts", "powr"]],
    ["polarisation", "Polarisation", ["polarization", "linear", "circular"]],
    ["mode", "Beam mode", ["lg", "laguerre", "hermite", "donut", "doughnut", "vortex", "bottle beam"]],
    ["direction", "Direction", ["beam axis"]],
    ["phase", "Phase", ["relative phase"]],
  ],
  lens: [
    ["NA", "NA", ["numerical aperture", "focusing", "objective", "lens strength"]],
    ["waist", "Waist", ["beam waist", "focus size", "spot size", "w0"]],
    ["filling", "Filling", ["overfilling", "pupil", "back aperture"]],
    ["kind", "Lens type", ["asphere", "mirror", "parabolic mirror", "real lens"]],
  ],
  paul: [
    ["rf_voltage", "RF voltage", ["radio frequency voltage", "drive"]],
    ["rf_frequency", "RF frequency", ["drive frequency", "radio frequency"]],
    ["dc_voltage", "DC voltage", ["static voltage"]],
    ["endcap_voltage", "End-cap voltage", ["endcap", "axial voltage"]],
    ["geometry", "Paul trap geometry", ["linear", "ring"]],
  ],
  cavity: [
    ["detuning", "Detuning", ["laser detuning", "delta"]],
    ["finesse", "Finesse", ["cavity finesse", "mirror reflectivity"]],
    ["length", "Cavity length", ["length"]],
    ["linewidth", "Linewidth", ["kappa", "cavity linewidth"]],
  ],
  gravity: [["g", "Gravity", ["g", "weight", "gravitational acceleration"]]],
};

/** Other names of the numbers of the second row (explain.ts secondaryNumbers), by id. */
const OUTPUT_WORDS: Record<string, string[]> = {
  position: ["equilibrium", "where it sits", "rest position", "offset"],
  stiffness: ["spring constant", "kappa", "trap strength", "k"],
  mass: ["weight"],
  scattered: ["scattered power", "psca", "scattering"],
  multipoles: ["dipole", "quadrupole", "multipole"],
  absorbed: ["absorbed power", "pabs", "absorption", "heating by absorption"],
  damping: ["gas damping", "friction", "gamma", "linewidth"],
  reheating: ["heating", "heating rate", "phonons"],
  recoil: ["photon recoil", "recoil heating", "shot noise", "measurement backaction", "backaction"],
  "recoil-dipole": ["Γ/Ω", "gamma over omega", "recoil ratio", "gamma/omega", "paper convention"],
  "recoil-dipole-physical": ["Γ/Ω", "gamma over omega", "recoil ratio", "gamma/omega", "physical"],
  crossover: ["recoil-limited pressure", "crossover pressure"],
  // the particle's own temperature from absorbed light: "internal temperature" was looked for and not found
  temperature: ["internal temperature", "particle temperature", "how hot", "bead temperature", "absorption heating", "melting", "overheating"],
  dynamics: ["curl", "spiral", "non-conservative", "stability of motion", "spirals out"],
  drag: ["stokes drag", "viscosity", "liquid damping"],
  spread: ["position variance", "thermal motion", "rms", "fluctuations"],
  undamped: ["trap frequencies in a liquid", "undamped frequency"],
  "mathieu-q": ["q parameter", "mathieu"],
  "mathieu-a": ["a parameter", "mathieu"],
  micromotion: ["rf micromotion", "excess micromotion"],
  occupation: ["phonon number", "cooling", "ground state", "n"],
  cooling: ["cavity cooling", "cooling rate"],
};

const PLOTS: [TabId, string, string[]][] = [
  ["forces", "Forces plot", ["force curve", "force along an axis", "restoring force"]],
  ["potential", "Potential plot", ["potential energy", "trap depth curve", "well", "landscape"]],
  ["sweep", "Sweep", ["radius sweep", "power sweep", "scan", "parameter scan", "vary", "plot against"]],
  ["spread", "How sure? (uncertainty)", ["uncertainty", "error bar", "sensitivity", "how sure", "tolerance", "which input matters"]],
  ["design", "Design plot", ["which radius", "best size", "optimise", "optimize"]],
  ["radiation", "Radiation pattern", ["scattering pattern", "collection efficiency", "detection", "information", "where the light goes"]],
  ["heating", "Heating plot", ["heating against pressure", "gas heating", "recoil heating"]],
  ["temperature", "Particle temperature plot", ["internal temperature", "particle temperature", "melting", "absorption heating", "how hot", "burn"]],
  ["spectrum", "Spectrum", ["psd", "power spectral density", "displacement spectrum", "linewidth"]],
  ["wavefront", "Wavefront", ["aberration", "wavefront error", "zernike"]],
  ["stability", "Stability diagram", ["mathieu diagram", "a q diagram", "stability region"]],
];

const ACTIONS: [Action, string, string, string[], string[]][] = [
  ["presets", "Start from a preset", "File menu", ["examples", "new setup", "trap types", "papers"], [id("open-presets")]],
  ["open", "Open a setup file", "File menu", ["load", "import", "json"], [id("file-menu")]],
  ["save", "Save the setup", "File menu", ["download setup", "export setup", "json"], [id("file-menu")]],
  ["share", "Copy a share link", "File menu", ["share link", "link", "url", "send"], [id("file-menu")]],
  ["python", "Copy as Python", "File menu", ["python", "code", "script", "notebook"], [id("file-menu")]],
  ["csv", "Results as CSV", "File menu", ["download csv", "spreadsheet", "export", "excel", "table"], [id("file-menu")]],
  ["json", "Results as JSON", "File menu", ["download json", "export"], [id("file-menu")]],
  ["png", "The scene as PNG", "File menu", ["picture", "image", "screenshot"], [id("file-menu")]],
  ["mytrap", "My trap", "File menu", ["calibrate", "my setup", "type in", "measured frequency", "fit the power", "real objective"], [id("mytrap")]],
  ["learn", "Learn: guess, then see", "File menu", ["lessons", "teach", "quiz", "predict", "learning mode", "school"], [id("lessons")]],
  ["checks", "How levtrap is checked", "Top bar", ["validation", "papers", "compared", "agree", "differs", "benchmark", "verified", "accuracy"], [id("checks-open")]],
  ["tour", "Tour the screen", "Tutorials", ["help", "tutorial", "guide", "how to"], [id("tutorials")]],
  ["report", "Report a problem", "File menu", ["bug", "issue", "feedback"], [id("file-menu")]],
];

/** Other names for each kind of part. */
const PART_WORDS: Record<PartKind, string[]> = {
  particle: ["sphere", "bead", "nanoparticle"],
  environment: ["gas", "vacuum", "pressure", "medium", "liquid", "water"],
  beam: ["laser", "light"],
  lens: ["objective", "optic", "mirror"],
  paul: ["electrodes", "rods", "ion trap", "rf"],
  gravity: ["weight"],
  cavity: ["mirrors", "resonator"],
};

/** Every entry for this setup and its result: the inputs of its parts, the numbers on screen, the plots and the actions. */
export function searchEntries(setup: Setup, result: Result | null): Entry[] {
  const out: Entry[] = [];
  for (const part of partsOf(setup)) {
    const prefix = `${part.kind}${part.index ?? ""}`;
    for (const [field, title, words] of INPUTS[part.kind] ?? []) {
      out.push({
        id: `input:${part.id}:${field}`,
        title,
        kind: "input",
        where: part.name,
        words,
        go: { part: part.id },
        target: [id(`field-${prefix}-${field}`), id("inspector")],
      });
    }
  }
  // each part by its name (#222): with no labels or chips on a desktop, Search is the keyboard's way to a part
  for (const part of partsOf(setup)) {
    out.push({ id: `part:${part.id}`, title: part.name, kind: "part", where: part.summary, words: PART_WORDS[part.kind], go: { part: part.id }, target: [id("inspector")] });
  }
  const names = result?.modes.map((m) => m.name) ?? ["x", "y", "z"];
  if (result?.liquid) {
    for (const n of names)
      // the stiffness heads the strip in a liquid, its corner frequency under it (#220)
      out.push({ id: `output:stiffness-${n}`, title: `Stiffness κ along ${n}`, kind: "output", where: "Results", words: ["kappa", "pN/nm", "corner frequency", "stiffness", "trap strength", "f_c"], go: {}, target: [id(`stiffness-${n}`)] });
  } else {
    for (const n of names)
      out.push({
        id: `output:freq-${n}`,
        title: `Trap frequency along ${n}`,
        kind: "output",
        where: "Results",
        words: ["frequency", "frequencies", "oscillation", "how fast it swings", "stiffness", "trap strength", "omega", "f", "frequncy"],
        go: {},
        target: [id(`freq-${n}`)],
      });
  }
  out.push({ id: "output:depth", title: "Depth", kind: "output", where: "Results", words: ["trap depth", "how firmly", "trap strength", "escape", "barrier", "kbt"], go: {}, target: [id("depth")] });
  out.push({ id: "output:verdict", title: "Verdict", kind: "output", where: "Results", words: ["is it held", "stable", "will it be trapped", "dark", "bright", "dark trap"], go: {}, target: [id("verdict"), id("results")] });
  if (result) {
    for (const row of secondaryNumbers(result, setup)) {
      // the particle's temperature is a row of the strip's table, not under More (#220)
      if (row.id === "temperature") {
        out.push({ id: "output:particle-temperature", title: row.label, kind: "output", where: "Results", words: OUTPUT_WORDS[row.id] ?? [], go: {}, target: [id("particle-temperature")] });
        continue;
      }
      out.push({ id: `output:more-${row.id}`, title: row.label, kind: "output", where: "Results · More", words: OUTPUT_WORDS[row.id] ?? [], go: { more: true }, target: [id(`more-${row.id}`)] });
    }
  }
  for (const [tab, title, words] of PLOTS) out.push({ id: `plot:${tab}`, title, kind: "plot", where: "Plots", words, go: { tab }, target: [id(`tab-${tab}`)] });
  for (const [action, title, where, words, target] of ACTIONS) out.push({ id: `action:${action}`, title, kind: "action", where, words, go: { action }, target });
  return out;
}

/** Lower case, no accents, Greek letters by name, single spaces. */
export function normalise(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/γ/g, "gamma")
    .replace(/ω/g, "omega")
    .replace(/κ/g, "kappa")
    .replace(/λ/g, "lambda")
    .replace(/[^a-z0-9/ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Whether `a` is `b` with at most one letter changed, added, dropped or two swapped. */
function nearly(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const diff = [...a].flatMap((c, i) => (c === b[i] ? [] : [i]));
    return diff.length <= 1 || (diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]]);
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  for (let i = 0; i < l.length; i += 1) if (l.slice(0, i) + l.slice(i + 1) === s) return true;
  return false;
}

/** How well `query` names `entry`: 0 not at all; more is better. */
export function score(entry: Entry, query: string): number {
  const q = normalise(query);
  if (!q) return 0;
  const names = [entry.title, ...entry.words].map(normalise);
  let best = 0;
  for (const [i, name] of names.entries()) {
    const weight = i === 0 ? 1 : 0.8;
    if (name === q) best = Math.max(best, 100 * weight);
    else if (name.startsWith(q)) best = Math.max(best, 80 * weight);
    else if (name.split(" ").some((w) => w.startsWith(q))) best = Math.max(best, 60 * weight);
    else if (name.includes(q)) best = Math.max(best, 40 * weight);
    else if (q.length >= 4 && name.split(" ").some((w) => w.length >= 4 && nearly(w, q))) best = Math.max(best, 30 * weight);
  }
  // every word of a query of several words, anywhere in the names
  if (!best && q.includes(" ")) {
    const all = names.join(" ");
    if (q.split(" ").every((w) => all.includes(w))) best = 20;
  }
  return best;
}

/** The entries `query` names, best first; at most `limit`. */
export function search(entries: readonly Entry[], query: string, limit = 12): Entry[] {
  return entries
    .map((e, i) => ({ e, s: score(e, query), i }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.e);
}

/**
 * What the box lists before anything is typed, as Spotlight does: the five main
 * results (the three trap frequencies or stiffnesses, the depth, the verdict),
 * then the first three plots.
 */
export function suggestions(entries: readonly Entry[]): Entry[] {
  return [...entries.filter((e) => e.kind === "output").slice(0, 5), ...entries.filter((e) => e.kind === "plot").slice(0, 3)];
}
