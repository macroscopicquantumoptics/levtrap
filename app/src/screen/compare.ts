/**
 * Compare with a pinned setup (#120): how each number on screen changed from
 * the pinned setup's. A quantity that scales (a frequency, a depth, a
 * temperature, a power, a stiffness) reads as a ratio, "×1.46"; one that can
 * be zero or change sign (a position, a shift, a share in %) as a
 * difference, "+12.0 nm"; a verdict as unchanged, or what it was. A number
 * that reads the same at the three figures shown is "same".
 */
import type { Result } from "../engine/types.ts";
import { formatNumber, formatSI } from "../lib/format.ts";
import { shownFrequency } from "./answer.ts";

/** "ratio": now / pinned, "×1.46". "delta": now − pinned, "+12.0 nm". */
export type Way = "ratio" | "delta";

/** A number in a form that compares: its values (one, or one per axis), and how. */
export interface Quantity {
  values: (number | null | undefined)[];
  way: Way;
  /** formats one value (and a difference) as shown */
  format(v: number): string;
}

export interface Change {
  /** "×1.46", "+12.0 nm", "same", "was 155 kHz" */
  text: string;
  /** reads the same as the pinned one */
  same: boolean;
  /** which way it moved, for an arrow and a colour (#201); absent when it has no single direction */
  direction?: "up" | "down";
}

const SAME: Change = { text: "same", same: true };
const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** How one value changed from the pinned one. */
export function changeOf(now: number | null | undefined, then: number | null | undefined, way: Way, format: (v: number) => string): Change {
  const a = finite(now);
  const b = finite(then);
  if (!a && !b) return SAME;
  if (!b) return { text: "was —", same: false };
  if (!a) return { text: `was ${format(then)}`, same: false };
  if (format(now) === format(then)) return SAME;
  const direction = now > then ? "up" : "down";
  if (way === "ratio" && then !== 0 && now / then > 0) return { text: `×${formatNumber(now / then, 3)}`, same: false, direction };
  const d = now - then;
  return { text: `${d > 0 ? "+" : "−"}${format(Math.abs(d))}`, same: false, direction };
}

/** How a quantity changed, per value ("×1.46 · ×1.21 · same"); "same" when every value is. */
export function changesOf(now: Quantity, then: Quantity): Change {
  if (now.values.length !== then.values.length) return { text: `was ${then.values.map((v) => (finite(v) ? then.format(v) : "—")).join(" · ")}`, same: false };
  const each = now.values.map((v, i) => changeOf(v, then.values[i], now.way, now.format));
  if (each.every((c) => c.same)) return SAME;
  return { text: each.map((c) => c.text).join(" · "), same: false };
}

/** What a row of numbers needs to be compared: a Quantity, or else its value as shown. */
export interface Comparable {
  id: string;
  value: string;
  quantity?: Quantity;
}

/**
 * Each row's change from the pinned rows, by id. A row with no Quantity
 * compares as shown ("was held above 65.4 mbar"); a row the pinned setup has
 * not got is "new".
 */
export function rowChanges(now: Comparable[], then: Comparable[]): Map<string, Change> {
  const before = new Map(then.map((r) => [r.id, r]));
  const out = new Map<string, Change>();
  for (const row of now) {
    const old = before.get(row.id);
    if (!old) out.set(row.id, { text: "new", same: false });
    else if (row.quantity && old.quantity) out.set(row.id, changesOf(row.quantity, old.quantity));
    else out.set(row.id, row.value === old.value ? SAME : { text: `was ${old.value}`, same: false });
  }
  return out;
}

// --- the headline numbers -------------------------------------------------------------

const hz = (v: number) => formatSI(v, "Hz");
const kT = (v: number) => formatNumber(v, 3);

/** A frequency as the strip shows it, by the mode's place; null when there is none. */
export function frequencyAt(result: Result | null, index: number): number | null {
  const mode = result?.modes[index];
  return result && mode ? shownFrequency(result, mode) : null;
}

/** The depth as the strip shows it, in k_BT; null when there is no stable trap. */
export const depthOf = (result: Result | null) => (result && result.stable ? result.depth.kT : null);

export interface Headline {
  /** per mode, in the strip's order */
  frequencies: Change[];
  depth: Change;
  /** the pinned values as the strip would show them; subscripts written k_{B}T (lib/notation.ts) */
  pinned: { frequencies: string[]; depth: string };
}

/**
 * The strip's four numbers against the pinned setup's. Frequencies compare
 * by the mode's place when both have the same modes (x, y, z for most traps);
 * otherwise there is no like to compare with, and they read as what they were.
 */
export function headlineChanges(now: Result | null, then: Result | null): Headline | null {
  if (!now || !then) return null;
  const sameModes = now.modes.length === then.modes.length && now.modes.every((m, i) => m.name === then.modes[i].name);
  const frequencies = now.modes.map((_, i) => {
    const pinned = sameModes ? frequencyAt(then, i) : null;
    return sameModes ? changeOf(frequencyAt(now, i), pinned, "ratio", hz) : { text: "was —", same: false };
  });
  return {
    frequencies,
    depth: changeOf(depthOf(now), depthOf(then), "ratio", kT),
    pinned: {
      frequencies: now.modes.map((_, i) => (sameModes ? formatSI(frequencyAt(then, i), "Hz") : "—")),
      depth: depthOf(then) == null ? "—" : `${kT(depthOf(then)!)} k_{B}T`,
    },
  };
}

/** The verdict in two or three words, for "was …". */
export function verdictWord(result: Result | null): string {
  if (!result) return "no result";
  if (!result.stable) return "no stable trap";
  if (result.dynamics?.unstable) return "spirals out";
  return "stable trap";
}

/** The verdict against the pinned one: unchanged, or what it was. */
export function verdictChange(now: Result | null, then: Result | null): Change {
  const a = verdictWord(now);
  const b = verdictWord(then);
  return a === b ? { text: "verdict unchanged", same: true } : { text: `verdict changed: was ${b}`, same: false };
}
