import assert from "node:assert/strict";
import { test } from "node:test";
import { presetById } from "./presets.ts";
import { initialState, reduce } from "./store.ts";

const tweezer = presetById("tweezer")!;
const bottle = presetById("ws2-bottle")!;

test("loading a preset clears the history; with keep, the setup on screen is one undo step", () => {
  const edited = reduce(initialState(tweezer), { type: "edit", setup: { ...tweezer.setup, particle: { ...tweezer.setup.particle, radius: 1e-7 } } });
  assert.deepEqual(reduce(edited, { type: "load", preset: bottle }).past, []);
  const kept = reduce(edited, { type: "load", preset: bottle, keep: true });
  assert.equal(kept.setup, bottle.setup);
  assert.equal(kept.past.length, 2);
  assert.equal(reduce(kept, { type: "undo" }).setup, edited.setup);
  // loading the preset already on screen adds no step
  assert.equal(reduce(initialState(bottle), { type: "load", preset: bottle, keep: true }).past.length, 0);
});
