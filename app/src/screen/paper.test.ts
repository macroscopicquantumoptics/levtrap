import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeamField, Result, Setup } from "../engine/types.ts";
import { RECORDED } from "./recorded.ts";
import type { Solve } from "./mytrap.ts";
import { formProblem, lensModels, reproduce, TEBBENJOHANNS_FORM, type PaperForm } from "./paper.ts";

const base = RECORDED.tweezer!;
const beam = (s: Setup) => s.trap.fields[0] as BeamField;

/**
 * A stand-in engine with the shape of Tebbenjohanns et al.'s trap (#270): at 1.2 W the Gaussian of the NA gives
 * 244.7, 299.4, 96.5 kHz; a filled objective scales x and y by 0.68 and 0.62 and z by 0.52 (levtrap's numbers at
 * filling 0.7, softer at the axis); f ∝ √P.
 */
const GAUSSIAN = { x: 244.7e3, y: 299.4e3, z: 96.5e3 };
function fakeEngine(): { solve: Solve; powers: number[] } {
  const powers: number[] = [];
  const solve: Solve = async (s) => {
    const b = beam(s);
    powers.push(b.power);
    const filled = (b.focus as { filling?: number }).filling;
    const k = filled == null ? { x: 1, y: 1, z: 1 } : { x: 0.68 * (filled / 0.7) ** 0.2, y: 0.62 * (filled / 0.7) ** 0.2, z: 0.52 * (filled / 0.7) ** 0.2 };
    const scale = Math.sqrt(b.power / 1.2);
    return { ...base, stable: true, modes: base.modes.map((m) => ({ ...m, frequency: GAUSSIAN[m.name as "x" | "y" | "z"] * k[m.name as "x" | "y" | "z"] * scale })) } as Result;
  };
  return { solve, powers };
}

test("a lens not stated is three models: the Gaussian of the NA first, then the objective filled 0.7 and 1.0 (#272, #273)", () => {
  assert.deepEqual(lensModels(TEBBENJOHANNS_FORM).map((m) => m.filling), [null, 0.7, 1.0]);
  assert.deepEqual(lensModels({ ...TEBBENJOHANNS_FORM, lensStated: true }).map((m) => [m.label, m.filling]), [["the Gaussian of the NA", null]]);
  const filled = { ...TEBBENJOHANNS_FORM, lensStated: true, table: { ...TEBBENJOHANNS_FORM.table, filling: 0.9 } };
  assert.deepEqual(lensModels(filled).map((m) => m.filling), [0.9]);
});

test("a power not stated needs the frequency it is calibrated on", () => {
  assert.equal(formProblem(TEBBENJOHANNS_FORM), null);
  const without: PaperForm = { ...TEBBENJOHANNS_FORM, measured: { ...TEBBENJOHANNS_FORM.measured, x: null } };
  assert.match(formProblem(without)!, /give the measured f_x/);
  assert.equal(formProblem({ ...without, powerStated: true }), null);
});

test("Tebbenjohanns et al. calibrated on f_x: ratios first, f_x marked calibrated, f_y and f_z within 5 % with the default lens (#272)", async () => {
  const { solve } = fakeEngine();
  const r = await reproduce(TEBBENJOHANNS_FORM, solve);
  assert.deepEqual(r.rows.map((x) => x.quantity), ["f_y / f_x", "f_y / f_z", "f_x / f_z", "f_x", "f_y", "f_z"]);
  assert.ok(r.rows.slice(0, 3).every((x) => x.ratio && !x.calibrated));
  const by = Object.fromEntries(r.rows.map((x) => [x.quantity, x]));
  assert.equal(by.f_x.calibrated, true);
  assert.ok(Math.abs(by.f_x.levtrap! / 202e3 - 1) < 1e-4);
  assert.ok(Math.abs(by.f_y.difference!) < 0.05 && Math.abs(by.f_z.difference!) < 0.05, JSON.stringify([by.f_y, by.f_z]));
  // the paper's ratio is the measured one; the range spans the three lens models and holds levtrap's value
  assert.ok(Math.abs(by["f_y / f_z"].paper! - 249 / 77.6) < 1e-9);
  const [lo, hi] = by["f_y / f_z"].range!;
  assert.ok(lo <= by["f_y / f_z"].levtrap! && by["f_y / f_z"].levtrap! <= hi && hi > lo);
  // three calibrations, each its own power; the setup kept is the first model's, at its calibrated power
  assert.equal(r.powers.length, 3);
  assert.ok(Math.abs(r.powers[0] - 1.2 * (202 / 244.7) ** 2) < 1e-3, String(r.powers[0]));
  assert.equal(beam(r.setup).power, r.powers[0]);
  assert.deepEqual(beam(r.setup).focus, { kind: "lens", NA: 0.75 });
  assert.match(r.notes.join(" "), /calibrated on the measured f_x, so f_x is not a prediction/);
});

test("a stated power and lens: one solve, no range, nothing calibrated", async () => {
  const { solve, powers } = fakeEngine();
  const r = await reproduce({ ...TEBBENJOHANNS_FORM, powerStated: true, lensStated: true }, solve);
  assert.deepEqual(powers, [1.2]);
  assert.ok(r.rows.every((x) => x.range === null && !x.calibrated));
  assert.ok(Math.abs(r.rows.find((x) => x.quantity === "f_z")!.levtrap! - 96.5e3) < 1);
});
