/**
 * The Paul trap's stability map (#120): the first stability region of the
 * Mathieu equation x'' + (a - 2q cos 2t) x = 0, a_0(|q|) < a < b_1(|q|)
 * (levtrap.fields.paul.in_first_region), and where each axis of the trap
 * sits in it, from the result's Mathieu a and q (solve's `paul` block;
 * conventions in levtrap/fields/paul.py, Leibfried et al., Rev. Mod. Phys.
 * 75, 281 (2003)). The edges are the engine's characteristic values on a
 * grid (mathieu.ts, `npm run record`), read between grid points linearly.
 * Pure; stability.test.ts.
 */
import type { PaulResult, Result } from "../../engine/types.ts";
import { formatNumber } from "../../lib/format.ts";
import { FIRST_REGION } from "./mathieu.ts";

/** Why there is no map for a setup without a Paul trap: the tab greys with it (availability.ts) and says it. */
export const NO_PAUL = "The stability map is for Paul traps: it places the RF's Mathieu a and q. This trap has no Paul trap.";

/** The largest |q| the map has edges for. */
export const Q_MAX = FIRST_REGION.q[FIRST_REGION.q.length - 1];

/** The lower and upper edge of the first region at |q| (linear between grid points); null beyond Q_MAX. */
export function edgesAt(q: number): { a0: number; b1: number } | null {
  const x = Math.abs(q);
  const { q: qs, a0, b1 } = FIRST_REGION;
  if (!(x <= Q_MAX)) return null;
  const step = qs[1] - qs[0];
  const i = Math.min(qs.length - 2, Math.floor(x / step));
  const t = (x - qs[i]) / (qs[i + 1] - qs[i]);
  return { a0: a0[i] + t * (a0[i + 1] - a0[i]), b1: b1[i] + t * (b1[i + 1] - b1[i]) };
}

/** Inside the first region: a_0(|q|) < a < b_1(|q|). Null where the map has no edges (|q| beyond Q_MAX). */
export function insideFirstRegion(a: number, q: number): boolean | null {
  const e = edgesAt(q);
  return e ? e.a0 < a && a < e.b1 : null;
}

/**
 * The |q| at which a trap of this a leaves the first region through its
 * upper edge, b_1(q) = a, as the RF voltage is raised or its frequency
 * lowered (q goes as V / Ω², a as U / Ω²). At a = 0 it is q = 0.908. Null for
 * a ≥ 1, which is outside at any q, or where the edge is beyond Q_MAX.
 */
export function edgeQ(a: number): number | null {
  const { q: qs, b1 } = FIRST_REGION;
  if (!(a < b1[0])) return null;
  for (let i = 1; i < qs.length; i += 1) {
    if (b1[i] <= a) return qs[i - 1] + ((b1[i - 1] - a) / (b1[i - 1] - b1[i])) * (qs[i] - qs[i - 1]);
  }
  return null;
}

export interface AxisPoint {
  axis: "x" | "y" | "z";
  a: number;
  /** signed, as the engine gives it; the map plots |q| */
  q: number;
  /** in the first region; null off the map */
  inside: boolean | null;
  /** the |q| of the region's upper edge at this a, or null */
  edge: number | null;
  /**
   * With light (a hybrid trap): the axis's full Mathieu a, the RF's plus the
   * light's static force (`a_effective`), and whether the engine finds the
   * motion along it stable by the Floquet criterion in any band (its
   * `with_light` frequency is not null). The first region then does not
   * apply. Undefined without light; null with light on an axis the engine
   * does not judge this way (the trap's axes turned away from the electrodes').
   */
  light?: { a: number; stable: boolean } | null;
}

/** Where each axis of a Paul trap sits on the map; null for a result without a Paul trap. */
export function axisPoints(result: Result | null): AxisPoint[] | null {
  const paul: PaulResult | null | undefined = result?.paul;
  if (!paul) return null;
  const effective = paul.a_effective ?? {};
  const hybrid = Object.values(effective).some((a) => a != null);
  return (["x", "y", "z"] as const).map((axis) => {
    const [a, q] = [paul.a[axis], paul.q[axis]];
    const point: AxisPoint = { axis, a, q, inside: insideFirstRegion(a, q), edge: edgeQ(a) };
    if (hybrid) {
      const full = effective[axis];
      point.light = full == null ? null : { a: full, stable: paul.secular.with_light?.[axis] != null };
    }
    return point;
  });
}

/** The q range the map shows: the whole first region up to q = 1, wider for a trap beyond it, at most Q_MAX. */
export function mapRange(points: readonly AxisPoint[]): number {
  const widest = Math.max(0, ...points.map((p) => Math.abs(p.q)));
  return Math.min(Q_MAX, Math.max(1, Math.ceil(widest * 1.15 * 10) / 10));
}

/** The edges up to |q| = `qMax`, as [q, a] points. */
export function regionEdges(qMax: number): { lower: [number, number][]; upper: [number, number][] } {
  const { q: qs, a0, b1 } = FIRST_REGION;
  const keep = qs.flatMap((q, i) => (q <= qMax + 1e-9 ? [i] : []));
  return { lower: keep.map((i) => [qs[i], a0[i]]), upper: keep.map((i) => [qs[i], b1[i]]) };
}

/**
 * The axes that sit at one point of the map, together, in axis order: a
 * linear or ring trap's two radial axes have the same a and |q|, and one
 * sentence says it for both (#120). Grouped as the sentence rounds them, to
 * `digits` significant digits.
 */
export function samePoint(points: readonly AxisPoint[], digits = 3): AxisPoint[][] {
  const light = (p: AxisPoint) => (p.light === undefined ? "" : p.light === null ? "|turned" : `|${p.light.stable}`);
  const key = (p: AxisPoint) => `${Math.abs(p.q).toPrecision(digits)}|${p.a.toPrecision(digits)}${light(p)}`;
  const groups = new Map<string, AxisPoint[]>();
  for (const p of points) groups.set(key(p), [...(groups.get(key(p)) ?? []), p]);
  return [...groups.values()];
}

const n = (x: number) => formatNumber(x, 3, true);

/**
 * Where axes at one point (a group from samePoint) sit, in a sentence: the
 * Stability tab's text under the map. It says what the engine's verdict
 * says: without light, inside or outside the first region (an axis with no
 * RF is held by its static well for any a > 0); with light, the full a and
 * the Floquet verdict, as the first region does not apply then (#120).
 */
export function axisSentence(group: readonly AxisPoint[], qMax: number): string {
  const p = group[0];
  const axes = group.map((g) => g.axis).join(" and ");
  const q = Math.abs(p.q);
  const at = `${axes}: q = ${n(q)}, a = ${n(p.a)}`;
  if (p.light === null) {
    return `${at} from the RF alone; with the light the trap's axes turn away from the electrodes', so the verdict holds ${axes} by the pseudopotential.`;
  }
  if (p.light) {
    const full = group.map((g) => `${n(g.light!.a)} along ${g.axis}`).join(" and ");
    const verdict = p.light.stable
      ? `the motion is stable along ${axes}`
      : `the RF drives a parametric resonance: no stable motion along ${axes}`;
    return `${at} from the RF alone; with the light's static force the full a is ${full}, where the first region does not apply. By the full Floquet criterion ${verdict}.`;
  }
  if (q === 0) return p.a > 0 ? `${at}: no RF along ${axes}; the static well holds it.` : `${at}: no RF along ${axes}, and the static force pushes the particle out: no stable motion along ${axes}.`;
  if (q > qMax) return `${at}, beyond the map: outside the region, no stable motion along ${axes}.`;
  if (!p.inside) return `${at}, outside the region: no stable motion along ${axes}.`;
  if (p.edge === null) return `${at}, inside.`;
  return `${at}, inside; at this a the edge is at q = ${n(p.edge)}, so q is ${Math.round((100 * q) / p.edge)} % of the way there.`;
}
