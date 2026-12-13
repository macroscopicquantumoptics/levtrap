/**
 * "How levtrap is checked" (#224): the papers levtrap is compared with, each with its numbers beside levtrap's,
 * from the validation report (src/validation/report.json, the data behind the /validation page). A paper
 * levtrap disagrees with is shown, with the explanation: nothing is left out.
 */
import { formatNumber, formatSI } from "../lib/format.ts";
import { REPORT, type Comparison, type Paper } from "../validation/report.ts";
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

/** How many papers are compared, and how many agree or differ. */
export function checksSummary(papers: CheckedPaper[] = checkedPapers()): { papers: number; agree: number; differ: number } {
  const agree = papers.filter((p) => p.agrees).length;
  return { papers: papers.length, agree, differ: papers.length - agree };
}
