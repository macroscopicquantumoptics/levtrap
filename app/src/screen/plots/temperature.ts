/**
 * The Temperature tab (#160): the particle's steady temperature against the
 * pressure, from the engine's `thermal.curve`, with the material's limit and
 * where the curve crosses it. No physics here: levtrap.thermal computes it.
 */
import type { ThermalBlock } from "../../engine/types.ts";
import { formatNumber, formatSI } from "../../lib/format.ts";
import { pressureText } from "../model.ts";

export interface TemperatureCurve {
  /** [pressure Pa, temperature K], by pressure */
  points: [number, number][];
  /** the set pressure, Pa */
  now: number;
  /** the material's limit across the plot, when its source gives one */
  limit: { temperature: number; what: string; points: [number, number][]; below: number | null } | null;
  /** one sentence under the title: how hot now, and below which pressure the limit is passed */
  sentence: string;
  /** under NEGLIGIBLE_RISE above the gas at every pressure shown: said in words, with no plot (#218) */
  negligible: boolean;
}

/** K: a particle that never warms by this much, at any pressure shown, is not noticeably heated (#218) */
export const NEGLIGIBLE_RISE = 1;

/** A rise in kelvin as the rest of the app writes small numbers: "5.59 µK", "0.24 K" is "238 mK", "12.3 K". */
export function riseText(rise: number): string {
  return rise < 1 ? formatSI(rise, "K", 3) : `${formatNumber(rise, 3, true)} K`;
}

/** The strip's badge (#160): shown once the particle is a few kelvin above the gas; its tone by the limit. */
export const HOT_RISE = 5;

export function temperatureTone(th: ThermalBlock): "danger" | "warn" | "plain" {
  if (th.limit?.exceeds) return "danger";
  if (th.limit && th.temperature >= 0.8 * th.limit.temperature) return "warn";
  return "plain";
}

export function temperatureCurve(th: ThermalBlock, pressure: number): TemperatureCurve {
  const points = [...th.curve].sort((a, b) => a.pressure - b.pressure).map((c) => [c.pressure, c.temperature] as [number, number]);
  const ends = [points[0][0], points[points.length - 1][0]];
  const lim = th.limit;
  const limit = lim ? { temperature: lim.temperature, what: lim.what, points: ends.map((p) => [p, lim.temperature] as [number, number]), below: lim.below_pressure } : null;
  const now = `At ${pressureText(pressure)} it is at least ${formatNumber(th.temperature, 4, true)} K, ${riseText(th.rise)} above the gas.`;
  const past = lim
    ? lim.below_pressure != null
      ? ` It ${lim.what} (${formatNumber(lim.temperature, 4, true)} K) below about ${pressureText(lim.below_pressure)}.`
      : ` It stays below where it ${lim.what} (${formatNumber(lim.temperature, 4, true)} K) at every pressure shown.`
    : "";
  const bound = th.k_over_10 != null ? ` The material's k is only an upper bound: with a tenth of it, at least ${formatNumber(th.k_over_10, 4, true)} K.` : "";
  const hottest = Math.max(th.rise, ...points.map(([, t]) => t - th.gas_temperature));
  const negligible = hottest < NEGLIGIBLE_RISE && !lim?.exceeds && th.k_over_10 == null;
  return { points, now: pressure, limit, sentence: now + past + bound, negligible };
}
