import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeamField, Result } from "../engine/types.ts";
import { formatSI } from "../lib/format.ts";
import { changeDirection, changeOf, changesOf, headlineChanges, rowChanges, setupChanges, verdictChange, verdictWord } from "./compare.ts";
import { withField } from "./model.ts";
import { secondaryNumbers } from "./explain.ts";
import { PRESETS } from "./presets.ts";
import { RECORDED } from "./recorded.ts";

const hz = (v: number) => formatSI(v, "Hz");
const m = (v: number) => formatSI(v, "m");
const tweezer = RECORDED.tweezer!;
const counter = RECORDED.counter!;

test("a frequency changes by a ratio, a position by a difference (#120)", () => {
  assert.deepEqual(changeOf(331e3, 227e3, "ratio", hz), { text: "×1.46", same: false });
  assert.deepEqual(changeOf(113.5e3, 227e3, "ratio", hz), { text: "×0.500", same: false });
  assert.deepEqual(changeOf(228e-9, 216e-9, "delta", m), { text: "+12.0 nm", same: false });
  assert.deepEqual(changeOf(-5e-9, 7e-9, "delta", m), { text: "−12.0 nm", same: false });
});

test("a number that reads the same at three figures is the same", () => {
  assert.deepEqual(changeOf(227.2e3, 227.4e3, "ratio", hz), { text: "same", same: true });
  assert.deepEqual(changeOf(null, null, "ratio", hz), { text: "same", same: true });
});

test("a ratio that cannot be taken falls back to a difference, or says what it was", () => {
  // from zero, or through zero: a ratio means nothing
  assert.deepEqual(changeOf(3e-9, 0, "ratio", m), { text: "+3.00 nm", same: false });
  assert.deepEqual(changeOf(-0.2, 0.3, "ratio", (v) => v.toFixed(2)), { text: "−0.50", same: false });
  // one side has no value (no trap along that axis)
  assert.deepEqual(changeOf(null, 227e3, "ratio", hz), { text: "was 227 kHz", same: false });
  assert.deepEqual(changeOf(227e3, null, "ratio", hz), { text: "was —", same: false });
});

test("per-axis values change one by one, and are the same only all together", () => {
  const q = (values: number[]) => ({ values, way: "ratio" as const, format: hz });
  assert.deepEqual(changesOf(q([2, 3, 4]), q([1, 3, 2])), { text: "×2.00 · same · ×2.00", same: false });
  assert.deepEqual(changesOf(q([2, 3]), q([2, 3])), { text: "same", same: true });
  assert.deepEqual(changesOf(q([2, 3]), q([2, 3, 4])), { text: "was 2.00 Hz · 3.00 Hz · 4.00 Hz", same: false });
});

test("the strip's numbers against a pinned one: one beam against two", () => {
  const head = headlineChanges(counter, tweezer)!;
  assert.equal(head.frequencies.length, 3);
  for (const [i, c] of head.frequencies.entries()) {
    const ratio = counter.modes[i].frequency! / tweezer.modes[i].frequency!;
    assert.equal(c.same, false);
    assert.match(c.text, /^×\d/);
    assert.ok(Math.abs(Number(c.text.slice(1)) / ratio - 1) < 5e-3, `${c.text} for ${ratio}`);
  }
  assert.match(head.depth.text, /^×/);
  assert.deepEqual(head.pinned.frequencies, ["227 kHz", "285 kHz", "96.8 kHz"]);
  assert.equal(head.pinned.depth, "386 k_{B}T");
  // the same result: nothing changed
  const same = headlineChanges(tweezer, tweezer)!;
  assert.ok(same.frequencies.every((c) => c.same) && same.depth.same);
  assert.equal(headlineChanges(null, tweezer), null);
});

test("no stable trap against a stable one: the depth says what it was, the verdict changed", () => {
  const unstable: Result = { ...tweezer, stable: false, depth: { J: 0, K: 0, kT: 0 } };
  assert.deepEqual(headlineChanges(unstable, tweezer)!.depth, { text: "was 386", same: false });
  assert.deepEqual(verdictChange(unstable, tweezer), { text: "verdict changed: was stable trap", same: false });
  assert.deepEqual(verdictChange(tweezer, unstable), { text: "verdict changed: was no stable trap", same: false });
  assert.deepEqual(verdictChange(tweezer, counter), { text: "verdict unchanged", same: true });
  assert.equal(verdictWord(null), "no result");
  const spiral: Result = { ...tweezer, dynamics: { ...(tweezer.dynamics ?? {}), unstable: true } as Result["dynamics"] };
  assert.equal(verdictWord(spiral), "spirals out");
});

test("a Paul trap against a tweezer: different modes compare as what they were", () => {
  const paul = RECORDED["paul-linear"]!;
  const head = headlineChanges(paul, tweezer)!;
  // both name x, y, z: the frequencies compare by ratio
  assert.ok(head.frequencies.every((c) => /^×|^same$/.test(c.text)));
  const renamed: Result = { ...paul, modes: paul.modes.map((mode, i) => ({ ...mode, name: `m${i}` })) };
  assert.ok(headlineChanges(renamed, tweezer)!.frequencies.every((c) => c.text === "was —"));
});

test("the numbers behind the headline ones compare by id; a row the pinned setup lacks is new", () => {
  const t = PRESETS.find((p) => p.id === "tweezer")!;
  const c = PRESETS.find((p) => p.id === "counter")!;
  const p = PRESETS.find((p) => p.id === "paul-linear")!;
  const now = secondaryNumbers(counter, c.setup);
  const then = secondaryNumbers(tweezer, t.setup);
  const changes = rowChanges(now, then);
  assert.equal(changes.size, now.length);
  // the same sphere: the same mass
  assert.deepEqual(changes.get("mass"), { text: "same", same: true });
  // the counter-propagating beams hold it at the focus: the position moves back by the tweezer's 216 nm
  assert.match(changes.get("position")!.text, /−216 nm$/);
  assert.match(changes.get("stiffness")!.text, /^×/);
  // a Paul trap's rows are new against a tweezer; a row without numbers compares as shown
  const paul = rowChanges(secondaryNumbers(RECORDED["paul-linear"]!, p.setup), then);
  assert.deepEqual(paul.get("mathieu-q"), { text: "new", same: false });
  const shown = rowChanges([{ id: "dynamics", value: "held above 1 mbar" }], [{ id: "dynamics", value: "spirals out below 1 mbar" }]);
  assert.deepEqual(shown.get("dynamics"), { text: "was spirals out below 1 mbar", same: false });
});

test("the compare line names the input that changed (#201)", () => {
  const tweezer = PRESETS.find((p) => p.id === "tweezer")!.setup;
  const counterSetup = PRESETS.find((p) => p.id === "counter")!.setup;
  assert.equal(setupChanges(tweezer, tweezer), null);
  const longer = withField<BeamField>(tweezer, 0, { wavelength: 1.55e-6 });
  assert.equal(setupChanges(tweezer, longer), "1064 nm → 1550 nm");
  const both = withField<BeamField>(longer, 0, { power: 0.4 });
  assert.equal(setupChanges(tweezer, both), "1064 nm → 1550 nm, 200 mW → 400 mW");
  assert.match(setupChanges(tweezer, counterSetup)!, /Beam 2 added/);
});

test("a change has a direction: up, down, or none (#201)", () => {
  assert.equal(changeDirection({ text: "×1.46", same: false }), "up");
  assert.equal(changeDirection({ text: "×0.470", same: false }), "down");
  assert.equal(changeDirection({ text: "+12.0 nm", same: false }), "up");
  assert.equal(changeDirection({ text: "−12.0 nm", same: false }), "down");
  assert.equal(changeDirection({ text: "same", same: true }), null);
  assert.equal(changeDirection({ text: "was 155 kHz", same: false }), null);
});
