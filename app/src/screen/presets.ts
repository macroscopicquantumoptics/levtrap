/**
 * Presets: named setups to start from, one per trap type. A preset the
 * engine computes carries its recorded Result (recorded.ts), so numbers are
 * on screen before the engine has loaded. A preset the engine cannot compute
 * yet (`pending`) is drawn and editable, and the strip says what is missing.
 *
 * Each preset stands for a trap type (a `slot` of docs/validation/
 * references.json, C3). When a paper's setup for that type has been checked
 * against the paper ("verified"), the preset is that setup and cites it;
 * until then it keeps example values, says so, and names the paper it is
 * waiting for. The first preset of a trap type is the paper's setup; a later
 * one (a variation, such as the WS₂ bottle beam from both sides) keeps its
 * own values and names the paper. The picker's card shows a badge
 * (presetBadge); Help → Validation the rest (presetDetails, #119).
 */
import { DEFAULT_SETUP } from "../engine/setup.ts";
import type { Setup } from "../engine/types.ts";
import { addField, canonical, newBeam, newGravity, newPaulTrap } from "./model.ts";
import { disagreementNote, shortCitation, type Reference, type Slot, type TheoryCheck } from "./referenceTypes.ts";
import { REFERENCES, THEORY } from "./references.ts";

export type PresetId = "tweezer" | "counter" | "paul-linear" | "paul-ring" | "ws2-bottle" | "ws2-counter-bottle" | "water-bead";

export interface Preset {
  id: PresetId;
  name: string;
  /** one line: what is trapped, and how */
  /** one plain line, at most about ten words (#266) */
  blurb: string;
  /** where the values come from */
  source: string;
  /** the trap type, as references.json names it */
  slot: Slot;
  /** shown as an illustration only: not validated against any paper */
  illustrative?: boolean;
  /** the paper the values are from (verified), or the papers they will come from (wanted) */
  references: Reference[];
  /** a variation of a verified paper's setup (a later preset of its trap type): the paper, whose numbers this preset's are not */
  after?: Reference;
  /** the issue that makes the engine compute this trap type, while it cannot */
  pending?: number;
  /**
   * What the computation of this trap type is checked against in the tests
   * apart from a paper, in one sentence that says how the check differs from
   * the preset (docs/validation/README.md): OTT v1's own benchmark (another
   * sphere), or OTT run on the same beams. Gives the card its badge, unless a
   * paper levtrap disagrees with says otherwise (presetBadge).
   */
  ott?: string;
  /**
   * The theory and simulation checks (references.json's `theory`, #151) that run levtrap on this trap type's own
   * physics: one that agrees in full makes the trap type checked, as OTT does (#264). The Mie test cases hold
   * for every optical trap alike, so they are in the Checks panel but make no trap type checked on their own.
   */
  theory?: string[];
  setup: Setup;
}

/** The card's badge (#119): one short phrase, the details in Help → Validation (presetDetails). */
export interface PresetBadge {
  text: string;
  /**
   * "checked": against OTT or a paper; "differs": a paper on this trap type
   * gives other numbers (C4: an issue tracks it); "pending": the paper
   * comparison is still to come
   */
  tone: "checked" | "differs" | "pending";
  /** the badge's hover text, a sentence */
  title: string;
}

const SEE_HELP = "Help → Validation has the details.";

/** How the badge names a theory check: a few words, the full citation is in the Checks panel. */
const THEORY_NAME: Record<string, string> = {
  mie_published: "the published Mie test cases",
  analytic_limits: "the analytic limits",
  maia_neto_mazolli: "Maia Neto and Nussenzveig",
  lepeshov2023: "Lepeshov et al.",
  maurer2022: "Maurer et al.",
  gonzalez_ballestero2019: "Gonzalez-Ballestero et al.",
};

/** "Jain et al. 2016": the first author and the year, as a one-line hover text names a paper. */
export function authorYear(r: Reference): string {
  const year = r.journal.match(/\((\d{4})\)\s*$/)?.[1];
  const name = shortCitation(r).split(",")[0];
  return year ? `${name} ${year}` : name;
}

/** The theory checks of a preset's trap type that agree in full (#264). */
export function agreeingTheory(p: Preset, theory: readonly TheoryCheck[] = THEORY): TheoryCheck[] {
  return theory.filter((t) => p.theory?.includes(t.id) && t.status === "pass");
}

const COUNT = ["no", "one", "two", "three", "four", "five"];

export function presetBadge(p: Preset): PresetBadge {
  // buildPresets uses a verified paper levtrap agrees with: the preset is that paper's setup
  const agreed = p.references.find((r) => r.status === "verified" && !r.disagrees);
  if (agreed) return { text: "from a checked paper", tone: "checked", title: `The setup of ${shortCitation(agreed)}, whose numbers levtrap reproduces.` };
  // each paper levtrap disagrees with, once (Jain et al. compared two spheres)
  const differing = p.references.filter((r) => r.disagrees).filter((r, i, all) => all.findIndex((o) => o.journal === r.journal) === i);
  const theory = agreeingTheory(p);
  // OTT or a theory check that agrees outweighs an experiment that differs (#264): the trap type is checked, and the
  // hover text names the experiments that differ; it is Differs only when nothing agrees
  if (p.ott || theory.length) {
    const against = [p.ott ? "OTT" : null, ...theory.map((t) => THEORY_NAME[t.id] ?? t.cite)].filter(Boolean).join(" and ");
    const text = p.ott ? "checked against OTT" : "checked against theory";
    if (!differing.length) return { text, tone: "checked", title: p.ott ?? `levtrap agrees with ${against} on this trap type; its numbers are not compared with an experiment's yet. ${SEE_HELP}` };
    const n = differing.length;
    // each experiment once, by author and year (#268 review): the issues are in the Checks panel
    const names = differing.map(authorYear);
    const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
    const count = COUNT[n] ?? String(n);
    return { text, tone: "checked", title: `Checked against ${against}. ${count[0].toUpperCase() + count.slice(1)} experiment${n === 1 ? " differs" : "s differ"}: ${list} (see Checks).` };
  }
  if (differing.length) {
    return { text: "differs from a paper", tone: "differs", title: `levtrap's numbers for this trap type differ from a paper's; an issue tracks it. ${SEE_HELP}` };
  }
  if (p.after) {
    return {
      text: "after a checked paper",
      tone: "pending",
      title: `A variation of the setup of ${shortCitation(p.after)}, whose numbers levtrap reproduces; this trap's own numbers are not compared with a paper. ${SEE_HELP}`,
    };
  }
  return { text: "paper comparison pending", tone: "pending", title: `levtrap's numbers for this trap type are still to be compared with a paper's. ${SEE_HELP}` };
}

/**
 * What Help → Validation says of a preset (#119), in order: the badge's
 * check, where the values come from, and each paper still to compare or that
 * levtrap disagrees with (with its issue). The card shows only the badge.
 */
export function presetDetails(p: Preset): { check: string | null; source: string; papers: { reference: Reference; note: string }[] } {
  return {
    check: p.ott ?? null,
    source: `${p.source}.`,
    // one line per paper: a paper can give several entries (Jain et al.: two particles), the first says it
    papers: p.references
      .filter((r) => r.status === "wanted" || r.disagrees)
      .filter((r, i, all) => all.findIndex((o) => (o.doi ?? o.title) === (r.doi ?? r.title)) === i)
      .map((r) => ({ reference: r, note: r.disagrees ? disagreementNote(r) : `To be checked against ${shortCitation(r)}` }))
      .concat(p.after ? [{ reference: p.after, note: `A variation of the setup of ${shortCitation(p.after)}; its own numbers are not compared with the paper` }] : []),
  };
}

const EXAMPLE = "Example values, not from a paper yet";

type Base = Omit<Preset, "references">;

/** The same sphere with 30 elementary charges, for the Paul traps. */
const charged: Setup = {
  ...DEFAULT_SETUP,
  particle: { ...DEFAULT_SETUP.particle, charge: 30 },
  trap: { fields: [] },
};

const BASE: Base[] = [
  {
    id: "tweezer",
    slot: "single_beam_tweezer",
    name: "Optical tweezer",
    blurb: "A glass sphere held at the focus of one laser.",
    source: EXAMPLE,
    // tests/test_examples.py: OTT v1's testExamples.m sphere benchmark
    ott: "levtrap reproduces OTT v1's own test of a sphere in a single focused beam: its equilibrium and its stiffness along and across the beam. That test is not this preset: its sphere is polystyrene, 1.2 µm in radius, in water, in a beam given by its angle rather than through a lens.",
    // the dipole limit of a focused beam's stiffness (tests/test_analytic_limits.py); a filled objective (Maia Neto
    // and Nussenzveig); one focused beam's recoil and detection (Maurer et al.); a tweezer's recoil and gas damping
    // (Gonzalez-Ballestero et al.)
    theory: ["analytic_limits", "maia_neto_mazolli", "maurer2022", "gonzalez_ballestero2019"],
    setup: DEFAULT_SETUP,
  },
  {
    id: "counter",
    slot: "counter_propagating_or_standing_wave",
    name: "Counter-propagating beams",
    blurb: "Two opposing beams hold a sphere where their pushes cancel.",
    source: EXAMPLE,
    // standing waves of two counter-propagating beams (Maurer et al., Figs. 6 and 9)
    theory: ["maurer2022"],
    setup: addField(DEFAULT_SETUP, newBeam(DEFAULT_SETUP, "counter")),
  },
  {
    id: "paul-linear",
    slot: "linear_paul",
    name: "Linear Paul trap",
    blurb: "A charged sphere held by oscillating voltages on four rods.",
    source: EXAMPLE,
    setup: addField(addField(charged, newPaulTrap("linear")), newGravity()),
  },
  {
    id: "paul-ring",
    slot: "ring_paul",
    name: "Ring Paul trap",
    blurb: "A charged sphere held inside an oscillating ring electrode.",
    source: EXAMPLE,
    // the Mathieu stability edges at a != 0, solved on a ring trap (tests/test_analytic_limits.py)
    theory: ["analytic_limits"],
    setup: addField(addField(charged, newPaulTrap("ring")), newGravity()),
  },
  {
    // #52, #108: the authors' beam of arXiv:2607.09896 (their OTT code; examples/paper_2607_09896.py, docs/paper)
    id: "ws2-bottle",
    slot: "dark_trap",
    name: "WS₂ bottle beam (dark trap)",
    blurb: "A sphere held in the dark centre of two beams.",
    // replaced by the verified entry's source (buildPresets); kept for buildPresets without it
    source:
      "After Illetschek et al., arXiv:2607.09896, with the beam from the authors' own code (#108): an LG₀₀ of NA 0.311 minus an LG₁₀ of NA 0.5703, powers 1 : 2.082, 0.8 W in all",
    // tests/test_ott_dark_trap.py
    ott: "levtrap computes a pair of these beams as OTT v1 run in MATLAB does, to 1e-12, and their forces to 1e-10 on a WS₂ sphere of 298 nm radius: the waist-mapped pair levtrap assumed before the authors gave their NAs (#108), not this preset's.",
    setup: {
      version: 1,
      particle: { radius: 3e-7, material: "WS2" },
      environment: DEFAULT_SETUP.environment,
      trap: {
        fields: [
          // the authors' powers 1 : 2.082 (OTT units, before the coherent sum), 0.8 W in all
          { kind: "beam", id: "b1", wavelength: 1.55e-6, power: 0.2596, focus: { kind: "lens", NA: 0.311 }, mode: { type: "lg", indices: [0, 0] }, polarisation: "circular+" },
          {
            kind: "beam",
            id: "b2",
            coherent_with: "b1",
            wavelength: 1.55e-6,
            power: 0.5404,
            focus: { kind: "lens", NA: 0.5703 },
            mode: { type: "lg", indices: [1, 0] },
            polarisation: "circular+",
            phase: Math.PI,
          },
        ],
      },
    },
  },
  {
    // #71, #76, #97, #108: the mirror-symmetric four-beam dark trap of #71 (tests/test_pattern.py FOUR_BEAM, with the old waists)
    id: "ws2-counter-bottle",
    slot: "dark_trap",
    name: "WS₂ counter-propagating bottle beams",
    blurb: "The same dark trap, with beams from both sides.",
    source:
      "Illustrative, not validated: the mirror-symmetric trap of #71, after Illetschek et al., arXiv:2607.09896. Each pair is the WS₂ bottle beam (the authors' NAs and power ratio, #108) at half its power",
    illustrative: true,
    setup: {
      version: 1,
      particle: { radius: 3e-7, material: "WS2" },
      environment: DEFAULT_SETUP.environment,
      trap: {
        fields: [
          // the WS₂ bottle beam along +z, at half its power; all four beams interfere, as #71 set them up
          { kind: "beam", id: "b1", wavelength: 1.55e-6, power: 0.1298, focus: { kind: "lens", NA: 0.311 }, mode: { type: "lg", indices: [0, 0] }, polarisation: "circular+" },
          { kind: "beam", id: "b2", coherent_with: "b1", wavelength: 1.55e-6, power: 0.2702, focus: { kind: "lens", NA: 0.5703 }, mode: { type: "lg", indices: [1, 0] }, polarisation: "circular+", phase: Math.PI },
          // the same pair along −z: turned by 180° about x, so Circular − turns the same way in the lab (#71)
          { kind: "beam", id: "b3", coherent_with: "b1", wavelength: 1.55e-6, power: 0.1298, focus: { kind: "lens", NA: 0.311 }, mode: { type: "lg", indices: [0, 0] }, polarisation: "circular-", direction: [0, 0, -1], position: [0, 0, 0], phase: Math.PI },
          { kind: "beam", id: "b4", coherent_with: "b1", wavelength: 1.55e-6, power: 0.2702, focus: { kind: "lens", NA: 0.5703 }, mode: { type: "lg", indices: [1, 0] }, polarisation: "circular-", direction: [0, 0, -1], position: [0, 0, 0], phase: 0 },
        ],
      },
    },
  },
  {
    // #144: the biophysicist's tweezer, a polystyrene bead in water; read by its stiffness and corner frequency
    id: "water-bead",
    slot: "liquid_tweezer",
    name: "Bead in water",
    blurb: "A plastic bead held by a laser in water.",
    source: EXAMPLE,
    setup: {
      version: 1,
      particle: { radius: 5e-7, material: "Polystyrene" },
      environment: { temperature: 293.15, liquid: "water", medium_index: 1.33 },
      trap: { fields: [{ kind: "beam", id: "beam1", wavelength: 1.064e-6, power: 0.1, focus: { kind: "lens", NA: 1.2 }, mode: { type: "lg", indices: [0, 0] }, polarisation: "x" }] },
    },
  },
];

/**
 * The presets from the literature: a verified setup the schema can hold
 * replaces the example values of its trap type and is cited; otherwise the
 * example stays, with the papers still to check.
 */
export function buildPresets(references: readonly Reference[]): Preset[] {
  return BASE.map((base) => {
    const forSlot = references.filter((r) => r.slot === base.slot);
    // a paper levtrap disagrees with (C4) is named, not used: the example stays until the disagreement is resolved;
    // one that compares ratios only (no stated power at the focus, #270) checks the focus but sets no numbers
    const paper = forSlot.find((r) => r.status === "verified" && r.setup && !r.schema_gaps?.length && !r.disagrees && !r.ratios_only);
    // only the trap type's first preset is the paper's setup; a later one is a variation of it
    const first = BASE.find((b) => b.slot === base.slot) === base;
    if (paper && first) {
      return { ...base, setup: paper.setup!, source: `${paper.authors.split(",")[0]} et al., ${paper.journal}`, illustrative: false, references: [paper] };
    }
    if (paper) return { ...base, after: paper, references: forSlot.filter((r) => r.status === "wanted" || r.disagrees) };
    return { ...base, references: forSlot.filter((r) => r.status === "wanted" || r.disagrees) };
  });
}

export const PRESETS: Preset[] = buildPresets(REFERENCES);

export const DEFAULT_PRESET = PRESETS[0];

export function presetById(id: string | null | undefined): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}

const BY_SETUP = new Map(PRESETS.map((p) => [canonical(p.setup), p]));

/** The preset whose setup is exactly this one, if any. */
export function presetForSetup(setup: Setup): Preset | undefined {
  return BY_SETUP.get(canonical(setup));
}
