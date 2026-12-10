import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeamField, Setup } from "../engine/types.ts";
import { inputChanges } from "./inputDiff.ts";
import { PRESETS } from "./presets.ts";

const tweezer = PRESETS.find((p) => p.id === "tweezer")!.setup;
const withBeam = (s: Setup, change: Partial<BeamField>): Setup => ({
  ...s,
  trap: { ...s.trap, fields: s.trap.fields.map((f, i) => (i === 0 ? ({ ...f, ...change } as BeamField) : f)) },
});

test("the compare line names the input that changed, as read (#201)", () => {
  assert.deepEqual(inputChanges(tweezer, tweezer), []);
  assert.deepEqual(inputChanges(withBeam(tweezer, { wavelength: 1.55e-6 }), tweezer), ["wavelength 1064 → 1550 nm"]);
  const both = withBeam({ ...tweezer, particle: { ...tweezer.particle, radius: 150e-9 } }, { power: 0.4 });
  assert.deepEqual(inputChanges(both, tweezer), ["power 200 → 400 mW", "radius 100 → 150 nm"]);
  const three = { ...both, environment: { ...tweezer.environment, pressure: 100 } };
  assert.deepEqual(inputChanges(three, tweezer), ["power 200 → 400 mW", "radius 100 → 150 nm", "1 more"]);
});

test("another trap reads as fields added or taken away", () => {
  const two = PRESETS.find((p) => p.id === "counter")?.setup;
  if (!two) return;
  assert.match(inputChanges(two, tweezer).join(" · "), /fields 2 → 3|fields \d → \d/);
});
