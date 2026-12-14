import assert from "node:assert/strict";
import { test } from "node:test";
import type { ThermalBlock } from "../../engine/types.ts";
import { NEGLIGIBLE_RISE, riseText, temperatureCurve, temperatureTone } from "./temperature.ts";

const block = (over: Partial<ThermalBlock> = {}): ThermalBlock => ({
  P_abs: 1e-9,
  temperature: 400,
  rise: 100,
  gas_temperature: 300,
  bound: "lower",
  accommodation: 1,
  emissivity: 1,
  conductance: { gas: 1e-9, free_molecular: 1e-9, continuum: 1, radiation: 1e-12 },
  curve: [
    { pressure: 1e5, temperature: 300 },
    { pressure: 1e-7, temperature: 1800 },
    { pressure: 1e-2, temperature: 400 },
  ],
  ...over,
});

test("the curve is sorted by pressure, the limit drawn across it, and the sentence says where it is passed (#160)", () => {
  const c = temperatureCurve(block({ limit: { temperature: 1500, what: "melts", source: "x", exceeds: false, below_pressure: 1e-5 } }), 1e-2);
  assert.deepEqual(c.points.map((p) => p[0]), [1e-7, 1e-2, 1e5]);
  assert.deepEqual(c.limit!.points, [[1e-7, 1500], [1e5, 1500]]);
  assert.match(c.sentence, /at least 400 K, 100 K above the gas\. It melts \(1500 K\) below about/);
});

test("no limit recorded: no line; an upper-bound k says what a tenth of it gives", () => {
  const c = temperatureCurve(block({ k_over_10: 312 }), 1e-2);
  assert.equal(c.limit, null);
  assert.match(c.sentence, /with a tenth of it, at least 312 K/);
});

test("the strip's badge: red past the limit, amber within a fifth of it", () => {
  const lim = (exceeds: boolean) => ({ temperature: 1000, what: "melts", source: "x", exceeds, below_pressure: null });
  assert.equal(temperatureTone(block({ temperature: 1200, limit: lim(true) })), "danger");
  assert.equal(temperatureTone(block({ temperature: 850, limit: lim(false) })), "warn");
  assert.equal(temperatureTone(block({ temperature: 400, limit: lim(false) })), "plain");
  assert.equal(temperatureTone(block()), "plain");
});

test("a particle that barely absorbs is not noticeably heated: said in words, small rises in µK or mK (#218)", () => {
  const flat = block({ temperature: 300.0000056, rise: 5.59e-6, curve: [{ pressure: 1e-7, temperature: 300.00001 }, { pressure: 1e5, temperature: 300 }] });
  const c = temperatureCurve(flat, 1e-2);
  assert.equal(c.negligible, true);
  assert.match(c.sentence, /5\.59 µK above the gas/);
  // a curve that passes NEGLIGIBLE_RISE anywhere is plotted
  assert.equal(temperatureCurve(block(), 1e-2).negligible, false);
  assert.equal(temperatureCurve(block({ rise: 0.2, curve: [{ pressure: 1e-7, temperature: 300 + NEGLIGIBLE_RISE }, { pressure: 1e5, temperature: 300 }] }), 1e-2).negligible, false);
  // an upper-bound k could be ten times more: plotted, with its sentence
  assert.equal(temperatureCurve(block({ rise: 1e-3, curve: [{ pressure: 1e5, temperature: 300 }], k_over_10: 300 }), 1e-2).negligible, false);
  assert.equal(riseText(0.238), "238 mK");
  assert.equal(riseText(12.34), "12.3 K");
});
