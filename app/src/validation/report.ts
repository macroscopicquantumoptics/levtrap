/**
 * The validation report (src/levtrap/validation.py, `python3 -m levtrap.validation`):
 * report.json is generated next to this file with docs/validation/README.md, from
 * the same data, so the site's page and the README say the same.
 * tests/test_literature.py checks that the JSON renders to the README.
 */
import data from "./report.json" with { type: "json" };

export interface Check {
  title: string;
  /** markdown: `code` and [label](link), links relative to docs/validation/ */
  text: string;
}

export interface CheckGroup {
  id: string;
  title: string;
  intro: string;
  checks: Check[];
}

export interface Paper {
  id: string;
  citation: string;
  url: string | null;
  /** compared with levtrap: a verified entry of docs/validation/references.json */
  tested: boolean;
  /** every compared quantity within its tolerance; null when not tested */
  agrees: boolean | null;
  issue: number | null;
  status: string;
  /** how an experimentalist would compare it (#281); null when not tested */
  classification: "agrees" | "agrees after calibrating the unstated power" | "differs" | null;
  /** "f_x": the frequency the unstated power was calibrated on, or null */
  calibrated_on: string | null;
  /** the misses in a phrase, with the issue, when it differs */
  reason: string | null;
  /** what the paper leaves out, when the power is calibrated */
  unstated: string | null;
  /** the power calibrated on one frequency, the others predicted (#281); null without a replication */
  replication: Replicated[] | null;
  /** what has been found about its difference (#282); null when none is recorded */
  cause: Cause | null;
}

/** What has been found about a difference with levtrap (#282): references.json's ``cause``. */
export interface Cause {
  outcome: "a" | "b" | "c" | "c-part" | "paper" | "open";
  text: string;
  /** the notes under docs/validation/diagnostics/ that hold the predictions and runs */
  diagnostics: string[];
}

/** One measured frequency of a replication (#281). */
export interface Replicated {
  quantity: string;
  unit: string;
  paper: number;
  levtrap: number;
  ratio: number;
  tolerance: number;
  /** the frequency the power was calibrated on */
  calibrated: boolean;
  agrees: boolean;
}

export interface Comparison {
  reference: string;
  issue: number | null;
  quantity: string;
  unit: string;
  paper: number;
  levtrap: number;
  ratio: number;
  /** relative, 0.1 for ±10 % */
  tolerance: number;
  agrees: boolean;
  model: string;
}

/** A theory or simulation paper (#151) and where levtrap stands against it. */
export interface TheoryRow {
  id: string;
  paper: string;
  url: string | null;
  issue: number;
  compares: string;
  tolerance: string;
  /** the command(s) that run the comparison, joined by " and ", and the first one's file */
  script: string;
  script_path: string;
  /** each command and its file: a test of printed numbers, run.py for digitised curves, or both */
  scripts: { script: string; path: string }[];
  status: "agrees" | "partly agrees" | "disagrees" | "not read";
  /** the digitised curves' own result, where the entry also checks printed numbers */
  digitised: "agrees" | "disagrees" | null;
  why: string;
  /** what has been found about its difference (#282); null when none is recorded */
  cause: Cause | null;
}

export interface MieRow {
  radius: number;
  ka: number;
  stable: boolean;
  x: number | null;
  y: number | null;
  z: number | null;
}

export interface PaulRow {
  q_r: number;
  q_z: number;
  pseudo: number | null;
  exact: number | null;
  ratio: number | null;
  model: string;
}

export interface Report {
  groups: CheckGroup[];
  references_intro: string;
  /** how an experiment whose power is not stated is compared (#281) */
  replication_intro: string;
  differences_intro: string;
  causes_intro: string;
  /** what each Cause outcome means, as the page says it */
  cause_outcomes: Record<Cause["outcome"], string>;
  /** one pattern across the tweezer experiments (#270), also in the Checks panel */
  axial_pattern: string;
  papers: Paper[];
  comparisons: Comparison[];
  theory_intro: string;
  theory: TheoryRow[];
  mie_vs_dipole_intro: string;
  mie_vs_dipole: MieRow[];
  pseudo_vs_exact_intro: string;
  pseudo_vs_exact: PaulRow[];
}

export const REPORT: Report = data as Report;

/** The check groups the page lists with the theory papers that partly agree, after the exact checks (#281). */
export const PARTLY_GROUPS = ["papers"];

/** Like Python's `f"{v:.{digits}g}"`, as the README prints it; a dash for none. */
export function g(v: number | null | undefined, digits = 3): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (v === 0) return "0";
  const exp = Math.floor(Math.log10(Math.abs(Number(v.toPrecision(digits)))));
  if (exp < -4 || exp >= digits) {
    const [m, e] = v.toExponential(digits - 1).split("e");
    const mant = m.includes(".") ? m.replace(/0+$/, "").replace(/\.$/, "") : m;
    const n = Number(e);
    return `${mant}e${n < 0 ? "-" : "+"}${String(Math.abs(n)).padStart(2, "0")}`;
  }
  const s = v.toFixed(Math.max(0, digits - 1 - exp));
  return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
}

/** A paper's standing in a word, for its badge. */
export function paperTone(p: Paper): "agrees" | "partly" | "disagrees" | "untested" {
  if (!p.tested) return "untested";
  if (p.agrees) return "agrees";
  return p.status.startsWith("agrees") ? "partly" : "disagrees";
}

/** A theory paper's standing, for its badge: "not read" is a paper not yet compared. */
export function theoryTone(t: TheoryRow): "agrees" | "partly" | "disagrees" | "untested" {
  return t.status === "not read" ? "untested" : t.status === "partly agrees" ? "partly" : t.status;
}

export interface Piece {
  kind: "text" | "code" | "link" | "em";
  text: string;
  href?: string;
}

/**
 * A check's markdown in pieces: plain text, `code`, and [label](link). A link
 * relative to docs/validation/ becomes its file on GitHub's main branch.
 */
export function pieces(markdown: string, repo: string): Piece[] {
  const out: Piece[] = [];
  const re = /\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*([^*]+)\*/g;
  let at = 0;
  for (let m = re.exec(markdown); m; m = re.exec(markdown)) {
    if (m.index > at) out.push({ kind: "text", text: markdown.slice(at, m.index) });
    if (m[4] !== undefined) out.push({ kind: "em", text: m[4] });
    else if (m[3] !== undefined) out.push({ kind: "code", text: m[3] });
    else out.push({ kind: "link", text: m[1].replace(/^`|`$/g, ""), href: resolve(m[2], repo) });
    at = re.lastIndex;
  }
  if (at < markdown.length) out.push({ kind: "text", text: markdown.slice(at) });
  return out;
}

/**
 * Plain text with its subscripts marked: "k_BT", "Q_ext", "z_eq", "Ω_z" as a
 * symbol and its subscript (the README keeps the underscore).
 */
export function subscripts(text: string): { base: string; sub?: string }[] {
  const out: { base: string; sub?: string }[] = [];
  const re = /([A-Za-zΩΓβ])_(BT|[A-Za-z0-9]+)/g;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const symbol = m[2] === "BT" ? { base: m[1], sub: "B" } : { base: m[1], sub: m[2] };
    out.push({ base: text.slice(at, m.index) + symbol.base, sub: symbol.sub });
    if (m[2] === "BT") out.push({ base: "T" });
    at = re.lastIndex;
  }
  if (at < text.length) out.push({ base: text.slice(at) });
  return out;
}

function resolve(link: string, repo: string): string {
  if (/^[a-z]+:/.test(link)) return link;
  const url = new URL(link, "https://x/docs/validation/");
  return `${repo}/blob/main${url.pathname}`;
}
