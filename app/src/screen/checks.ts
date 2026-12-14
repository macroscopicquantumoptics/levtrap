/**
 * "How levtrap is checked" (#224): the papers levtrap is compared with, each with its numbers beside levtrap's,
 * from the validation report (src/validation/report.json, the data behind the /validation page). A paper
 * levtrap disagrees with is shown, with the explanation: nothing is left out.
 */
import { formatNumber, formatSI } from "../lib/format.ts";
import { REPORT, type Comparison, type Paper, type TheoryRow } from "../validation/report.ts";
import { PRESETS, type Preset } from "./presets.ts";
import { REFERENCES } from "./references.ts";
import { disagreementNote } from "./referenceTypes.ts";

export interface CheckRow {
  /** as plain text with `_` subscripts: "f_x", "f_x / f_y" */
  quantity: string;
  /** the paper's value and levtrap's, in the units the strip shows */
  paper: string;
  levtrap: string;
  agrees: boolean;
}

/** One entry of the paper's setups: Jain et al. compared two spheres. */
export interface CheckSphere {
  /** "r = 49.8 nm" when the paper has more than one sphere, else null */
  label: string | null;
  rows: CheckRow[];
}

export interface CheckedPaper {
  /** the first entry's id */
  id: string;
  /** every entry of the report that is this paper */
  ids: string[];
  citation: string;
  url: string | null;
  /** every compared number within its tolerance */
  agrees: boolean;
  spheres: CheckSphere[];
  /** why levtrap differs, as the preset card says it (disagreementNote); null when it agrees */
  note: string | null;
  /** the preset that carries this paper's setup, or null: "no preset yet" */
  preset: Preset | null;
}

const AXES = ["x", "y", "z"];

/** "frequency.x" -> "f_x", "frequency.z/frequency.x" -> "f_z / f_x", "depth.kT" -> "Trap depth". */
export function quantityLabel(q: string): string {
  const f = (s: string) => (s.startsWith("frequency.") && AXES.includes(s.slice(10)) ? `f_${s.slice(10)}` : s);
  if (q === "depth.kT") return "Trap depth";
  if (q === "equilibrium.z") return "Equilibrium, z";
  if (q === "reheating.y") return "Reheating rate, y";
  return q.split("/").map(f).join(" / ");
}

/**
 * A compared number as the strip shows the same quantity: a frequency like f_x (formatSI, 3 figures), a depth
 * like the depth (formatNumber, 3 figures, in k_BT), a position and a rate in SI units, a ratio as a plain number.
 */
export function formatCompared(unit: string, value: number): string {
  if (unit === "Hz") return formatSI(value, "Hz");
  if (unit === "k_BT") return `${formatNumber(value, 3)} k_BT`;
  if (unit === "m") return formatSI(value, "m");
  if (unit === "1/s") return `${formatNumber(value, 3)} s⁻¹`;
  return formatNumber(value, 3);
}

const row = (c: Comparison): CheckRow => ({ quantity: quantityLabel(c.quantity), paper: formatCompared(c.unit, c.paper), levtrap: formatCompared(c.unit, c.levtrap), agrees: c.agrees });

/** The compared papers: the two Jain et al. spheres are one paper with two spheres. */
export function checkedPapers(report = REPORT, presets: Preset[] = PRESETS): CheckedPaper[] {
  const groups = new Map<string, Paper[]>();
  for (const p of report.papers) {
    if (!p.tested) continue;
    groups.set(p.citation, [...(groups.get(p.citation) ?? []), p]);
  }
  return [...groups.values()].map((entries) => {
    const ids = entries.map((e) => e.id);
    const spheres: CheckSphere[] = entries.map((e) => {
      const radius = REFERENCES.find((r) => r.id === e.id)?.setup?.particle.radius;
      return { label: entries.length > 1 && radius ? `r = ${formatSI(radius, "m", 3, true)}` : null, rows: report.comparisons.filter((c) => c.reference === e.id).map(row) };
    });
    const disagreeing = REFERENCES.find((r) => ids.includes(r.id) && r.disagrees);
    const preset = presets.find((p) => p.references.some((r) => ids.includes(r.id))) ?? presets.find((p) => p.after && ids.includes(p.after.id)) ?? null;
    return {
      id: ids[0],
      ids,
      citation: entries[0].citation,
      url: entries[0].url,
      agrees: entries.every((e) => e.agrees === true),
      spheres,
      note: disagreeing ? disagreementNote(disagreeing) : null,
      preset,
    };
  });
}

/**
 * The one pattern across the tweezer experiments (#270), in a sentence: the validation page says it in full
 * (report.json's axial_pattern, which tests/test_literature.py holds). checks.test.ts keeps the two in step.
 */
export const AXIAL_LINE =
  "In all three tweezer experiments the axial frequency comes out too stiff against the transverse ones; the likely cause is the lens model: a real asphere's apodization or aberration, or a beam that uses less than the lens's stated NA.";

/** A theory or simulation paper levtrap is compared with (#265), from report.json's `theory` rows. */
export interface TheoryPaper {
  id: string;
  citation: string;
  /** the first link the report gives (Maia Neto and Mazolli give two), or null */
  url: string | null;
  /** what is compared, in a few words */
  compares: string;
  status: "agrees" | "partly agrees" | "differs" | "not read";
  /** where levtrap misses, in one line; null when everything agrees */
  misses: string | null;
  /** what to know even when it agrees, in one line (Gupta et al.: the paper's approximation, #271), or null */
  aside: string | null;
  /** the row on the validation page */
  anchor: string;
}

/**
 * What each theory check compares and where it misses, in a line each: the report's own text is a paragraph
 * (the validation page has it). A row the report adds without a line here fails checks.test.ts.
 */
export const THEORY_LINES: Record<string, { compares: string; misses: string | null; aside?: string }> = {
  mie_published: { compares: "Mie efficiencies and amplitudes against the published test cases (MIEV0, BHMIE)", misses: null },
  analytic_limits: { compares: "the dipole stiffness, the Mathieu stability edges and gas damping in their limits", misses: null },
  maia_neto_mazolli: {
    compares: "the axial force and stiffness of a polystyrene sphere in water, at a filled objective",
    misses: "Maia Neto and Nussenzveig agree throughout; Mazolli et al. 2003 is not read yet (not on arXiv).",
  },
  lepeshov2023: {
    compares: "the dark and bright traps of a silicon sphere: radii, frequencies, depths, recoil and detection",
    misses: "The radii and silica's detection agree; most of Fig. 3's frequencies, depths and recoil rates differ, a figure not on one footing.",
  },
  maurer2022: {
    compares: "recoil localization and detection efficiency against the radius and the lens's NA",
    misses: "47 of 60 printed efficiencies agree; the misses sit at the steep Fabry–Perot extrema and in Fig. 2(b), whose waist breaks the paper's own definition.",
  },
  gonzalez_ballestero2019: {
    compares: "gas damping, recoil and the cavity couplings of a 50 nm sphere in a tweezer and a cavity",
    misses: "Damping and recoil agree; the curves differ because levtrap cannot set up the paper's paraxial elliptical beam.",
  },
  gupta2026_paul: {
    compares: "the secular frequencies of a nanoparticle in the Innsbruck linear Paul trap, from the paper's inputs",
    misses: null,
    aside: "levtrap's exact Floquet solution differs from the paper's approximation by 4 % at q = 0.57.",
  },
  dania2024_h2: {
    compares: "gas damping in H₂ against the paper's own theory (111 against 107 ± 10 Hz/mbar)",
    misses: null,
  },
};

/** The theory and simulation papers, in the report's order. */
export function theoryPapers(report = REPORT): TheoryPaper[] {
  return report.theory.map((t: TheoryRow) => {
    const line = THEORY_LINES[t.id];
    if (!line) throw new Error(`checks.ts: no line for the theory check ${t.id}`);
    const status = t.status === "disagrees" ? "differs" : (t.status as TheoryPaper["status"]);
    return {
      id: t.id,
      citation: t.paper,
      url: t.url ? t.url.split(";")[0].trim() : null,
      compares: line.compares,
      status,
      misses: status === "agrees" ? null : line.misses,
      aside: line.aside ?? null,
      anchor: `theory-${t.id}`,
    };
  });
}

/** How many papers are compared, and how many agree or differ; and the theory papers, how many agree or partly. */
export function checksSummary(
  papers: CheckedPaper[] = checkedPapers(),
  theory: TheoryPaper[] = theoryPapers(),
): { papers: number; agree: number; differ: number; theory: number; theoryAgree: number; theoryPartly: number } {
  const agree = papers.filter((p) => p.agrees).length;
  return {
    papers: papers.length,
    agree,
    differ: papers.length - agree,
    theory: theory.length,
    theoryAgree: theory.filter((t) => t.status === "agrees").length,
    theoryPartly: theory.filter((t) => t.status === "partly agrees").length,
  };
}
