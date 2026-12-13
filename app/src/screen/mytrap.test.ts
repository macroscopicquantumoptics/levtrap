import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeamField, Result, Setup } from "../engine/types.ts";
import { RECORDED } from "./recorded.ts";
import { PRESETS } from "./presets.ts";
import { calibratePower, fittedPowers, typedPowerSetup, calibrationNote, DEFAULT_TABLE, objectiveRange, setupFromTable, withObjective, type Solve } from "./mytrap.ts";
import { withField, withParticle } from "./model.ts";

const tweezer = PRESETS.find((p) => p.id === "tweezer")!.setup;
const base = RECORDED.tweezer!;
const power = (s: Setup) => (s.trap.fields[0] as BeamField).power;

/** A stand-in engine: the tweezer's frequencies times (P / P₀)^exponent, and an objective's filling and aberration lower them. */
function fakeEngine(exponent = 0.5): { solve: Solve; calls: number[] } {
  const calls: number[] = [];
  const p0 = power(tweezer);
  const solve: Solve = async (s) => {
    calls.push(power(s));
    const focus = (s.trap.fields[0] as BeamField).focus;
    const optics = focus.kind === "lens" && focus.filling != null ? 0.9 * focus.filling - (focus.aberration?.spherical ?? 0) : 1;
    const scale = (power(s) / p0) ** exponent * optics;
    return { ...base, modes: base.modes.map((m, i) => ({ ...m, frequency: m.frequency! * scale * (focus.kind === "lens" && focus.filling != null && i === 2 ? 1.02 : 1) })) } as Result;
  };
  return { solve, calls };
}

test("a paper's table makes a single-beam setup (#143)", () => {
  const s = setupFromTable({ ...DEFAULT_TABLE, diameter: 143e-9, power: 0.4, filling: 0.8 });
  assert.equal(s.particle.radius, 71.5e-9);
  const beam = s.trap.fields[0] as BeamField;
  assert.equal(beam.power, 0.4);
  assert.deepEqual(beam.focus, { kind: "lens", NA: 0.8, filling: 0.8 });
  assert.equal(s.environment?.liquid, undefined);
  const water = setupFromTable({ ...DEFAULT_TABLE, water: true });
  assert.equal(water.environment?.liquid, "water");
  assert.equal(water.environment?.medium_index, 1.33);
});

test("light alone: one step lands on the measured frequency (f ∝ √P)", async () => {
  const { solve, calls } = fakeEngine();
  const fx = base.modes[0].frequency!;
  const c = await calibratePower(tweezer, "x", fx * 0.8, solve);
  assert.ok(c.converged);
  assert.equal(c.steps, 2, "one step, then the check");
  assert.ok(Math.abs(c.factor - 0.64) < 1e-9);
  assert.equal(calls.length, 2);
  assert.ok(Math.abs(power(c.setup) - 0.64 * power(tweezer)) < 1e-12);
  assert.match(calibrationNote("x", fx * 0.8, c), /^The power is fitted, not measured: 128 mW \(0\.640 times the power typed\) gives f_x = 182\.0 kHz/);
});

test("a frequency that follows the power faster (a cavity's spring) converges by secant steps", async () => {
  const { solve } = fakeEngine(0.9);
  const fx = base.modes[0].frequency!;
  const c = await calibratePower(tweezer, "x", fx * 0.6, solve);
  assert.ok(c.converged && c.steps <= 6, `${c.steps} steps`);
  assert.ok(Math.abs(c.factor - 0.6 ** (1 / 0.9)) < 1e-3);
});

test("calibration refuses a frequency that is not positive, and a lost trap", async () => {
  const { solve } = fakeEngine();
  await assert.rejects(calibratePower(tweezer, "x", 0, solve), /positive/);
  const lost: Solve = async () => ({ ...base, stable: false });
  await assert.rejects(calibratePower(tweezer, "x", 1e5, lost), /No stable trap/);
});

test("the range over a real objective: a 3 × 3 grid of objectives, each frequency and each ratio low to high", async () => {
  const { solve, calls } = fakeEngine();
  const r = await objectiveRange(tweezer, solve);
  assert.equal(calls.length, 10, "the ideal lens and nine objectives");
  assert.deepEqual(
    r.corners.map((c) => [c.filling, c.spherical]),
    [0.7, 0.85, 1].flatMap((f) => [0, 0.05, 0.1].map((a) => [f, a])),
  );
  const fx = base.modes[0].frequency!;
  assert.ok(Math.abs(r.range.x![0] - fx * (0.63 - 0.1)) < 1e-6 * fx);
  assert.ok(Math.abs(r.range.x![1] - fx * 0.9) < 1e-6 * fx);
  // z/x moves by the 2 % the stand-in adds along z in an objective
  const zx = base.modes[2].frequency! / fx;
  assert.ok(Math.abs(r.range["z/x"]![0] - zx * 1.02) < 1e-9);
  assert.equal(r.ideal.x, fx);
});

test("an objective replaces the ideal lens's mapping; a lens given by its waist is left alone", () => {
  const s = withObjective({ ...tweezer, trap: { fields: [{ ...(tweezer.trap.fields[0] as BeamField), focus: { kind: "lens", NA: 0.8, mapping: "ott" } }] } }, 0.7, 0.1);
  assert.deepEqual((s.trap.fields[0] as BeamField).focus, { kind: "lens", NA: 0.8, filling: 0.7, aberration: { spherical: 0.1 } });
  const waist = { ...tweezer, trap: { fields: [{ ...(tweezer.trap.fields[0] as BeamField), focus: { kind: "lens" as const, waist: 1e-6 } }] } };
  assert.deepEqual(withObjective(waist, 0.7, 0.1), waist);
});

test("the range keeps the power typed through other edits, while the beams carry the fitted power (#143)", () => {
  const typed = withField<BeamField>(tweezer, 0, { power: 0.2 });
  const fitted = withField<BeamField>(tweezer, 0, { power: 0.05 });
  const cal = fittedPowers(typed, fitted, null);
  assert.deepEqual(cal, { typed: [0.2], fitted: [0.05] });
  // another edit (the radius) keeps the fitted power: the range is at the power typed
  const bigger = withParticle(fitted, { radius: 2e-7 });
  const back = typedPowerSetup(bigger, cal)!;
  assert.equal((back.trap.fields[0] as BeamField).power, 0.2);
  assert.equal(back.particle.radius, 2e-7);
  // the power changed by hand: no longer a fitted setup
  assert.equal(typedPowerSetup(withField<BeamField>(fitted, 0, { power: 0.1 }), cal), null);
  assert.equal(typedPowerSetup(fitted, null), null);
  // fitted again from the fitted setup: the power typed stays the first one
  const again = fittedPowers(bigger, withField<BeamField>(bigger, 0, { power: 0.04 }), cal);
  assert.deepEqual(again, { typed: [0.2], fitted: [0.04] });
});
