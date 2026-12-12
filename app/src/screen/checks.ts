/**
 * "How levtrap is checked", inside the app (#224): the papers levtrap's
 * numbers are compared with, from the validation report (the data behind the
 * /validation page), and the Checked / Differs tag of an unedited preset.
 * No React here; Checks.tsx draws the panel. checks.test.ts.
 */
import { formatNumber, formatSci, formatSI, siParts } from "../lib/format.ts";
import { disagreementNote, type Reference } from "./referenceTypes.ts";
import { presetBadge, type Preset, type PresetId } from "./presets.ts";
import type { Comparison, Paper } from "../validation/report.ts";

export interface CheckRow {
  quantity: string;
  /** in words: "Frequency along x", "f_y / f_x" */
  label: string;
  paper: string;
  levtrap: string;
  agrees: boolean;
}

/** One particle a paper is compared on (Jain et al. compare two spheres). */
export interface CheckedSphere {
  id: string;
  /** "Sphere of radius 50 nm" when a paper has more than one, else null */
  label: string | null;
  rows: CheckRow[];
}

export interface CheckedPaper {
  /** the report's entry ids, one per sphere */
  ids: string[];
  citation: string;
  url: string | null;
  agrees: boolean;
  spheres: CheckedSphere[];
  /** why levtrap differs, when it does (the presets' disagreementNote) */
  notes: string[];
  /** the preset that loads this paper's setup, or null: "no preset yet" */
  preset: PresetId | null;
}

export interface ChecksModel {
  papers: CheckedPaper[];
  agree: number;
  differ: number;
}

const AXIS = /^(frequency|reheating|equilibrium)\.([xyz])$/;

/** A compared quantity in words: "frequency.x" -> "Frequency along x", "frequency.y/frequency.x" -> "f_y / f_x". */
export function quantityLabel(quantity: string): string {
  const ratio = quantity.split("/");
  if (ratio.length === 2 && ratio.every((q) => q.startsWith("frequency."))) return `Frequency ratio ${ratio.map((q) => q.slice(-1)).join(" / ")}`;
  const m = AXIS.exec(quantity);
  if (m) return `${{ frequency: "Frequency", reheating: "Heating", equilibrium: "Position" }[m[1]]} along ${m[2]}`;
  if (quantity === "depth.kT") return "Depth";
  return quantity;
}

/**
 * A value as the screen shows it: a frequency as the strip does (three
 * figures, kHz), the depth in k_BT as the strip's tile, a position and a
 * heating rate as More numbers, a ratio to three figures.
 */
export function labValue(quantity: string, unit: string, v: number): string {
  if (unit === "Hz") {
    const p = siParts(v, "Hz");
    return `${p.value} ${p.unit}`;
  }
  if (quantity === "depth.kT") return `${formatNumber(v, 3)} kBT`;
  if (unit === "m") return formatSI(v, "m");
  if (unit === "1/s") return `${formatSci(v, 3)} phonons/s`;
  return formatNumber(v, 3);
}

/** The preset whose paper this is: the one it is the setup of, else the one that is a variation of it. */
function presetFor(ids: string[], presets: readonly Preset[]): PresetId | null {
  const own = presets.find((p) => p.references.some((r) => ids.includes(r.id)));
  const after = presets.find((p) => p.after && ids.includes(p.after.id));
  return (own ?? after)?.id ?? null;
}

/** The panel's papers: every compared entry, one paper per citation (Jain et al.'s two spheres are one paper). */
export function checksModel(papers: readonly Paper[], comparisons: readonly Comparison[], references: readonly Reference[], presets: readonly Preset[]): ChecksModel {
  const tested = papers.filter((p) => p.tested);
  const byCitation = new Map<string, Paper[]>();
  for (const p of tested) byCitation.set(p.citation, [...(byCitation.get(p.citation) ?? []), p]);
  const out: CheckedPaper[] = [...byCitation.values()].map((entries) => {
    const ids = entries.map((e) => e.id);
    const spheres = entries.map((e) => {
      const ref = references.find((r) => r.id === e.id);
      const radius = ref?.setup?.particle.radius;
      return {
        id: e.id,
        label: entries.length > 1 && radius ? `Sphere of radius ${formatSI(radius, "m", 3, true)}` : null,
        rows: comparisons
          .filter((c) => c.reference === e.id)
          .map((c) => ({ quantity: c.quantity, label: quantityLabel(c.quantity), paper: labValue(c.quantity, c.unit, c.paper), levtrap: labValue(c.quantity, c.unit, c.levtrap), agrees: c.agrees })),
      };
    });
    const notes = [
      ...new Set(
        entries
          .map((e) => references.find((r) => r.id === e.id))
          .filter((r): r is Reference => Boolean(r?.disagrees))
          .map((r) => disagreementNote(r)),
      ),
    ];
    return { ids, citation: entries[0].citation, url: entries[0].url, agrees: entries.every((e) => e.agrees === true), spheres, notes, preset: presetFor(ids, presets) };
  });
  return { papers: out, agree: out.filter((p) => p.agrees).length, differ: out.filter((p) => !p.agrees).length };
}

export interface CheckTag {
  text: "Checked" | "Differs";
  tone: "checked" | "differs";
  /** presetBadge's sentence */
  title: string;
}

/**
 * The tag by the results' title (#224) for an unedited preset whose paper is
 * compared: "Differs" if levtrap disagrees with one of its papers, "Checked"
 * if it agrees. None for another setup, or when no comparison exists.
 */
export function checkTag(preset: Preset | undefined, papers: readonly Paper[]): CheckTag | null {
  if (!preset) return null;
  const compared = preset.references.map((r) => papers.find((p) => p.id === r.id && p.tested)).filter((p): p is Paper => Boolean(p));
  if (!compared.length) return null;
  const title = presetBadge(preset).title;
  return compared.some((p) => p.agrees === false) ? { text: "Differs", tone: "differs", title } : { text: "Checked", tone: "checked", title };
}
