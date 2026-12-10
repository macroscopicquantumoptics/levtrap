/**
 * A setup as text, and back: the setup file (plain JSON, the engine's own
 * format: `levtrap.solve` reads it as it is) and the share link (the same
 * JSON, lz-compressed into the URL's fragment, so nothing reaches a server).
 * Both are checked on the way in by the engine's rules (engine/validate.ts).
 */
import LZString from "lz-string";
import type { Result, Setup } from "../../engine/types.ts";
import { SetupError, validateSetup } from "../../engine/validate.ts";
import { PAGE_BUILD } from "../../lib/version.ts";

export type Opened = { ok: true; setup: Setup } | { ok: false; reason: string };

/** Significant digits a number keeps when a setup is written out (#81). */
export const SIGNIFICANT_DIGITS = 12;

/**
 * A number as written in a setup file or link, without float noise (#81):
 * unit conversion leaves 129.8 mW as 0.12980000000000003 W. The number is
 * rounded to 12 significant digits when that moves it by no more than float
 * noise (a few units in the last place), so 0.1298 is written; a number that
 * really has more digits (π as a beam phase) is kept as it is, so saving and
 * opening, or sharing and loading, gives back the identical setup. Integers
 * (counts, indices, seeds) are kept exactly.
 */
export function roundNumber(x: number): number {
  if (!Number.isFinite(x) || Number.isInteger(x)) return x;
  const r = Number(x.toPrecision(SIGNIFICANT_DIGITS));
  return Math.abs(r - x) <= NOISE_ULPS * Number.EPSILON * Math.abs(x) ? r : x;
}

/** How far (in units of the last place, relative) a rounding may move a number and still count as removing noise. */
const NOISE_ULPS = 8;

function rounding(_key: string, value: unknown): unknown {
  return typeof value === "number" ? roundNumber(value) : value;
}

/**
 * The setup file's text: the setup as it is (numbers rounded, #81), indented,
 * with the build that wrote it as `made_with` (#161; the engine ignores it).
 */
export function setupFileText(setup: Setup, made: string = PAGE_BUILD.version): string {
  const rest: Record<string, unknown> = { ...setup };
  delete rest.made_with;
  return `${JSON.stringify(made ? { made_with: `levtrap ${made}`, ...rest } : rest, rounding, 2)}\n`;
}

/** A setup from text: JSON, and a valid setup. The setup is kept as written (not normalised). */
export function readSetupText(text: string): Opened {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: "it is not JSON" };
  }
  try {
    validateSetup(raw);
  } catch (e) {
    if (e instanceof SetupError) return { ok: false, reason: e.path ? `${e.path} ${e.detail}` : e.detail };
    return { ok: false, reason: "it is not a setup" };
  }
  return { ok: true, setup: raw as Setup };
}

/** The fragment that carries a setup: `#setup=…`, then `&made=…&check=…` (#161). */
export const LINK_KEY = "setup";

/**
 * What a link remembers of the page that made it (#161): the build, and the
 * headline numbers it showed, so a later build can say when its numbers differ.
 */
export interface LinkStamp {
  /** the build string ("0.1.0+619f226"); "" when the page had none */
  made: string;
  /** headline(result) when the link was made; null without a result */
  check: Headline | null;
}

/** The numbers a link checks: the verdict, each mode's frequency [Hz] and the depth [k_BT]. */
export interface Headline {
  stable: boolean;
  /** mode name -> Hz, 4 significant digits */
  frequencies: [string, number][];
  /** k_BT, 4 significant digits; null without one */
  depth: number | null;
}

const sig4 = (x: number) => Number(x.toPrecision(4));

export function headline(result: Result): Headline {
  return {
    stable: result.stable,
    frequencies: result.modes.filter((m) => m.frequency != null).map((m) => [m.name, sig4(m.frequency!)]),
    depth: result.stable && result.depth?.kT != null ? sig4(result.depth.kT) : null,
  };
}

/** "1~x:2.275e5,y:2.08e5,z:6.1e4~386.3": short and readable in the address. */
function encodeHeadline(h: Headline): string {
  return [h.stable ? "1" : "0", h.frequencies.map(([n, f]) => `${n}:${f}`).join(","), h.depth ?? ""].join("~");
}

function decodeHeadline(text: string): Headline | null {
  const [stable, freqs, depth] = text.split("~");
  if (stable !== "0" && stable !== "1" || freqs === undefined) return null;
  const frequencies: [string, number][] = [];
  for (const part of freqs ? freqs.split(",") : []) {
    const [name, v] = part.split(":");
    const f = Number(v);
    if (!name || !Number.isFinite(f)) return null;
    frequencies.push([name, f]);
  }
  const d = depth ? Number(depth) : null;
  return { stable: stable === "1", frequencies, depth: d !== null && Number.isFinite(d) ? d : null };
}

/** A path into a setup: keys and list indices. */
type Path = (string | number)[];

/** Every leaf of a JSON value with its path (objects and lists walked, null kept as a leaf). */
function leaves(x: unknown, path: Path = [], out: [Path, unknown][] = []): [Path, unknown][] {
  if (x !== null && typeof x === "object") {
    if (Array.isArray(x)) x.forEach((v, i) => leaves(v, [...path, i], out));
    else for (const [k, v] of Object.entries(x)) leaves(v, [...path, k], out);
  } else if (x !== undefined) out.push([path, x]);
  return out;
}

const pathKey = (p: Path) => JSON.stringify(p);

function setAt(target: Record<string, unknown>, path: Path, value: unknown): void {
  let at: Record<string | number, unknown> = target;
  path.forEach((key, i) => {
    if (i === path.length - 1) {
      at[key] = value;
      return;
    }
    if (at[key] === null || typeof at[key] !== "object") at[key] = typeof path[i + 1] === "number" ? [] : {};
    at = at[key] as Record<string | number, unknown>;
  });
}

/**
 * What the engine's rules fill in for a setup (#161): every default it does
 * not write itself, as [path, value]. A link carries them, so a later build
 * whose defaults differ still computes the setup the link was made with.
 */
export function filledDefaults(setup: Setup): [Path, unknown][] {
  let full: Setup;
  try {
    full = validateSetup(setup);
  } catch {
    return [];
  }
  const written = new Set(leaves(setup).map(([p]) => pathKey(p)));
  return leaves(full).filter(([p]) => !written.has(pathKey(p)) && !isWithin(setup, p));
}

/** Whether a path leads into a value the setup writes as a whole (a list or a leaf), so its parts are not defaults. */
function isWithin(setup: unknown, path: Path): boolean {
  let at: unknown = setup;
  for (const key of path) {
    if (at === null || typeof at !== "object") return true;
    at = (at as Record<string | number, unknown>)[key];
    if (at === undefined) return false;
  }
  return false;
}

/**
 * The setup a link holds, with the defaults it was made with (#161): those
 * this build would fill in differently are written in; the rest are left to
 * the rules, so with unchanged defaults the setup comes back as written.
 */
function withLinkDefaults(setup: Setup, filled: [Path, unknown][]): Setup {
  const today = new Map(filledDefaults(setup).map(([p, v]) => [pathKey(p), v]));
  const out = structuredClone(setup) as unknown as Record<string, unknown>;
  for (const [p, v] of filled) {
    if (!today.has(pathKey(p)) || today.get(pathKey(p)) !== v) setAt(out, p, v);
  }
  return out as unknown as Setup;
}

/** The link's payload: the setup as written, and the defaults it was made with. */
function linkPayload(setup: Setup): string {
  const rounded = JSON.parse(JSON.stringify(setup, rounding)) as Setup;
  const filled = filledDefaults(rounded);
  return JSON.stringify(filled.length ? { setup: rounded, defaults: filled } : rounded, rounding);
}

export function linkFragment(setup: Setup, stamp?: LinkStamp): string {
  const body = `#${LINK_KEY}=${LZString.compressToEncodedURIComponent(linkPayload(setup))}`;
  if (!stamp) return body;
  const made = stamp.made ? `&made=${encodeURIComponent(stamp.made)}` : "";
  const check = stamp.check ? `&check=${encodeURIComponent(encodeHeadline(stamp.check))}` : "";
  return body + made + check;
}

/** A link to this page that opens with `setup`. */
export function shareUrl(setup: Setup, href: string, stamp?: LinkStamp): string {
  const url = new URL(href);
  url.hash = "";
  url.searchParams.delete("preset");
  return `${url.toString().replace(/#$/, "")}${linkFragment(setup, stamp)}`;
}

/** The setup in a URL fragment, with the link's stamp when it has one; null when the fragment carries none. */
export function readLinkFragment(hash: string): (Opened & { stamp?: LinkStamp }) | null {
  const m = new RegExp(`^#?${LINK_KEY}=([^&]+)(.*)$`).exec(hash);
  if (!m) return null;
  const text = LZString.decompressFromEncodedURIComponent(m[1]);
  if (!text) return { ok: false, reason: "the link is cut short or damaged" };
  const opened = readLinkPayload(text);
  const extra = new URLSearchParams(m[2].replace(/^&/, ""));
  const made = extra.get("made");
  const check = extra.get("check");
  if (!opened.ok || (made === null && check === null)) return opened;
  return { ...opened, stamp: { made: made ?? "", check: check ? decodeHeadline(check) : null } };
}

/** A link's payload: a setup (links from before #161), or the setup with the defaults it was made with. */
function readLinkPayload(text: string): Opened {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: "it is not JSON" };
  }
  const p = raw as { setup?: unknown; defaults?: unknown };
  if (p && typeof p === "object" && "setup" in p && Array.isArray(p.defaults)) {
    const opened = readSetupText(JSON.stringify(p.setup));
    if (!opened.ok) return opened;
    const back = withLinkDefaults(opened.setup, p.defaults as [Path, unknown][]);
    return readSetupText(JSON.stringify(back));
  }
  return readSetupText(text);
}

/** A change of a headline number, in words: "f_x is 231 kHz instead of 227 kHz". */
export interface HeadlineChange {
  what: string;
  then: string;
  now: string;
}

/**
 * How this build's result differs from the numbers the link was made with,
 * beyond the 4 digits the link keeps (#161). Empty when they agree.
 */
export function headlineChanges(then: Headline, result: Result): HeadlineChange[] {
  const now = headline(result);
  const out: HeadlineChange[] = [];
  const moved = (a: number, b: number) => Math.abs(a - b) > 1e-3 * Math.max(Math.abs(a), Math.abs(b));
  if (then.stable !== now.stable) {
    out.push({ what: "the verdict", then: then.stable ? "held" : "not held", now: now.stable ? "held" : "not held" });
  }
  const nowFreq = new Map(now.frequencies);
  for (const [name, f] of then.frequencies) {
    const g = nowFreq.get(name);
    if (g === undefined) out.push({ what: `f_${name}`, then: hz(f), now: "none" });
    else if (moved(f, g)) out.push({ what: `f_${name}`, then: hz(f), now: hz(g) });
  }
  if (then.depth !== null && now.depth !== null && moved(then.depth, now.depth)) {
    out.push({ what: "the depth", then: `${then.depth} kT`, now: `${now.depth} kT` });
  }
  return out;
}

const hz = (f: number) => (f >= 1e6 ? `${Number((f / 1e6).toPrecision(4))} MHz` : f >= 1e3 ? `${Number((f / 1e3).toPrecision(4))} kHz` : `${Number(f.toPrecision(4))} Hz`);

/** The notice for a link opened on another build whose numbers moved (#161). */
export function linkChangeText(stamp: LinkStamp, changes: HeadlineChange[]): string {
  const list = changes.map((c) => `${c.what} is ${c.now} instead of ${c.then}`).join("; ");
  const made = stamp.made ? `made with levtrap ${stamp.made}` : "made with an earlier build";
  return `This link was ${made}. With this version ${list}. See the changelog for what changed.`;
}
