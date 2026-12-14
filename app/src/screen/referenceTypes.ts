import type { Setup } from "../engine/types.ts";

/** The trap types of docs/validation/references.json. */
export type Slot = "single_beam_tweezer" | "counter_propagating_or_standing_wave" | "linear_paul" | "ring_paul" | "hybrid_paul_optical" | "parabolic_mirror" | "dark_trap" | "liquid_tweezer";

/** One literature setup (C3): checked against the paper ("verified", with its setup) or still to check ("wanted"). */
export interface Reference {
  id: string;
  slot: Slot;
  status: "verified" | "wanted";
  authors: string;
  title: string;
  journal: string;
  doi: string | null;
  setup?: Setup;
  schema_gaps?: string[];
  /** a verified entry levtrap disagrees with beyond its tolerance: the issue tracking it (C4) */
  disagrees?: number | null;
  /**
   * With `disagrees`: what levtrap does match, and on which unstated parameter, as a phrase
   * after the citation (#111). tests/test_literature.py holds it.
   */
  check?: string | null;
  /**
   * A verified entry that compares frequency ratios only (where the power was measured is not stated):
   * it checks the trap type's focus but sets no preset, whose absolute numbers it cannot vouch for (#270).
   */
  ratios_only?: boolean;
}

/**
 * What a preset card says of a paper levtrap disagrees with (C4): the check
 * that does hold, when the entry has one (#111), or the disagreement itself.
 */
export function disagreementNote(r: Reference): string {
  return r.check ? `${shortCitation(r)}: ${r.check} (issue #${r.disagrees})` : `levtrap disagrees with ${shortCitation(r)} (issue #${r.disagrees})`;
}

/** "Jain et al., Phys. Rev. Lett. 116, 243601 (2016)" */
export function shortCitation(r: Reference): string {
  // "J. Vovrosh et al. (full author list to be read from the paper)": the note in brackets is not a name
  const authors = r.authors.replace(/\s*\([^)]*\)/g, "").split(/,\s*/);
  const etal = authors[0].endsWith(" et al.");
  const first = authors[0].replace(/ et al\.$/, "").split(" ").pop();
  return `${first}${etal || authors.length > 2 ? " et al." : authors.length === 2 ? ` and ${authors[1].split(" ").pop()}` : ""}, ${r.journal}`;
}

/** A theory or simulation paper levtrap is compared with (#151), as references.json's `theory` gives it. */
export interface TheoryCheck {
  id: string;
  issue: number;
  /** the citation as the table shows it */
  cite: string;
  compares: string;
  tolerance: string;
  /** "examples/validation/run.py <id>" or a test file */
  script: string;
  status: "pass" | "partly" | "fail" | "not read";
  why: string;
}
