/**
 * The "How sure?" model (#159) against `levtrap.spread`: the same inputs at
 * the same ends for every preset, and the same table from the same results.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { BeamField, Result, Setup } from "../../engine/types.ts";
import { withField } from "../model.ts";
import { PRESETS } from "../presets.ts";
import { RECORDED } from "../recorded.ts";
import { hasLensModel, LENS_NOTE, spreadInputs, spreadRange, spreadTable, spreadWords, type SpreadInput } from "./spread.ts";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));
const python = process.env.PYTHON ?? "python3";

function runPython(code: string, data: unknown): unknown {
  const run = spawnSync(python, ["-c", code], { input: JSON.stringify(data), encoding: "utf8", cwd: repo, env: { ...process.env, PYTHONPATH: `${repo}src` }, maxBuffer: 64 << 20 });
  assert.equal(run.status, 0, run.stderr ?? String(run.error));
  return JSON.parse(run.stdout);
}

const same = (a: number, b: number) => Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b), 1e-300);

test("the inputs and their ends are levtrap.spread's, on every preset", () => {
  const setups = PRESETS.map((p) => p.setup);
  const got = runPython(
    [
      "import json, sys",
      "from levtrap.spread import inputs",
      "out = [[dict(id=i['id'], label=i['label'], value=i['value'], low=i['low'], high=i['high'], words=list(i['words']), note=i.get('note'),",
      "             setups=[e['particle'] for e in i['setups']]) for i in inputs(s)] for s in json.load(sys.stdin)]",
      "print(json.dumps(out))",
    ].join("\n"),
    setups,
  ) as { id: string; label: string; value: number | null; low: number; high: number; words: string[]; note: string | null; setups: unknown[] }[][];
  PRESETS.forEach((p, i) => {
    const ours = spreadInputs(p.setup);
    assert.deepEqual(ours.map((x) => x.id), got[i].map((x) => x.id), p.id);
    ours.forEach((x, j) => {
      const py = got[i][j];
      assert.equal(x.label, py.label, `${p.id} ${x.id}`);
      assert.deepEqual(x.words, py.words, `${p.id} ${x.id}`);
      assert.equal(x.note ?? null, py.note, `${p.id} ${x.id}`);
      for (const k of ["value", "low", "high"] as const) {
        const [a, b] = [x[k], py[k]];
        assert.ok(a === null || b === null ? a === b : same(a, b), `${p.id} ${x.id}.${k}: ${a} vs ${b}`);
      }
    });
  });
});

/** A result like `base` with every frequency times `f` and the verdict `stable`. */
function scaled(base: Result, f: number, stable = base.stable): Result {
  return {
    ...base,
    stable,
    modes: base.modes.map((m) => ({ ...m, frequency: m.frequency == null ? null : m.frequency * f })),
    depth: base.depth && { ...base.depth, kT: base.depth.kT * f * f },
  };
}

test("the table is levtrap.spread's from the same results", () => {
  const base = RECORDED["ws2-bottle"]!;
  const setup = PRESETS.find((p) => p.id === "ws2-bottle")!.setup;
  const inputs = spreadInputs(setup);
  // radius loses the trap at both ends; the rest move the numbers by their own factors
  const ends = inputs.map((inp, i): [Result | null, Result | null] =>
    inp.id === "radius" ? [scaled(base, 1, false), null] : [scaled(base, 1 - 0.01 * (i + 1)), scaled(base, 1 + 0.02 * (i + 1))],
  );
  const ours = spreadTable(base, inputs, ends);
  const theirs = runPython(
    [
      "import json, sys",
      "from levtrap.spread import spread",
      "d = json.load(sys.stdin)",
      "queue = [r for pair in d['ends'] for r in pair]",
      "def fake(setup):",
      "    r = queue.pop(0)",
      "    return r if r is not None else {'stable': False, 'modes': []}",
      "t = spread(d['setup'], True, base=d['base'], solve_fn=fake)",
      "t.pop('note'); t.pop('solves')",
      "t['inputs'] = [{k: v for k, v in i.items()} for i in t['inputs']]",
      "print(json.dumps(t))",
    ].join("\n"),
    { setup, base, ends },
  ) as { outputs: Record<string, { by: { input: string }[]; low: number; high: number }>; flips: unknown[] };
  assert.deepEqual(ours.flips, theirs.flips);
  assert.deepEqual(Object.keys(ours.outputs).sort(), Object.keys(theirs.outputs).sort());
  for (const [key, row] of Object.entries(ours.outputs)) {
    const py = theirs.outputs[key];
    assert.deepEqual(row.by.map((b) => b.input), py.by.map((b) => b.input), key);
    assert.ok(same(row.low, py.low) && same(row.high, py.high), key);
  }
  assert.equal(ours.outputs.f_x.by[0].input, "radius");
  assert.deepEqual(ours.flips.map((f) => f.sentence), ["With a 5 % smaller sphere the particle is not held.", "With a 5 % larger sphere the particle is not held."]);
  const khz = (v: number) => `${Math.round(v / 1e3)} kHz`;
  assert.match(spreadWords(ours, "f_x", khz)!, /^\d+–\d+ kHz from radius and /);
  // the unit once when both ends share it, both units when they differ (#215)
  assert.match(spreadRange(ours, "f_x", khz)!.range, /^\d+–\d+ kHz$/);
  const mid = (ours.outputs.f_x.low + ours.outputs.f_x.high) / 2;
  assert.match(spreadRange(ours, "f_x", (v) => (v < mid ? `${Math.round(v)} Hz` : khz(v)))!.range, /^\d+ Hz–\d+ kHz$/);
});

test("a partial table: the inputs solved so far", () => {
  const base = RECORDED.tweezer!;
  const inputs: SpreadInput[] = spreadInputs(PRESETS.find((p) => p.id === "tweezer")!.setup);
  const t = spreadTable(base, inputs, [[scaled(base, 0.99), scaled(base, 1.01)]]);
  assert.equal(t.done, 1);
  assert.deepEqual(t.outputs.f_x.by.map((b) => b.input), ["radius"]);
  assert.equal(t.flips.length, 0);
  assert.equal(spreadWords(spreadTable(base, inputs, []), "f_x", String), null);
});

/** Tebbenjohanns et al. 2021 (#270): NA 0.75, its filling not stated. */
const TEBBENJOHANNS: Setup = {
  version: 1,
  particle: { radius: 5.3e-8, n: 1.45, k: 0, density: 2200 },
  environment: { pressure: 3e-7, temperature: 44, gas: "air", medium_index: 1 },
  trap: { fields: [{ kind: "beam", id: "beam1", wavelength: 1.55e-6, power: 1.2, focus: { kind: "lens", NA: 0.75 }, mode: { type: "lg", indices: [0, 0] }, polarisation: "x" }] },
} as Setup;

test("the lens model (#273): asked for, it is levtrap.spread's {lens: True}, ends and words", () => {
  assert.ok(hasLensModel(TEBBENJOHANNS));
  assert.ok(!spreadInputs(TEBBENJOHANNS).some((i) => i.id.startsWith("lens:")));
  const ours = spreadInputs(TEBBENJOHANNS, { lens: true });
  const got = runPython(
    [
      "import json, sys",
      "from levtrap.spread import inputs, LENS_NOTE",
      "s = json.load(sys.stdin)",
      "spec = dict(radius=True, density=True, n=True, power=True, filling=True, lens=True)",
      "out = [dict(id=i['id'], label=i['label'], value=i['value'], low=i['low'], high=i['high'], words=list(i['words']), note=i.get('note'),",
      "            focus=[e['trap']['fields'][0]['focus'] for e in i['setups']]) for i in inputs(s, spec)]",
      "print(json.dumps(dict(inputs=out, note=LENS_NOTE)))",
    ].join("\n"),
    TEBBENJOHANNS,
  ) as { inputs: { id: string; label: string; value: number | null; low: number; high: number; words: string[]; note: string | null; focus: unknown[] }[]; note: string };
  assert.equal(LENS_NOTE, got.note);
  assert.deepEqual(ours.map((i) => i.id), got.inputs.map((i) => i.id));
  const lens = ours.find((i) => i.id === "lens:beam1")!;
  const py = got.inputs.find((i) => i.id === "lens:beam1")!;
  assert.deepEqual([lens.label, lens.value, lens.low, lens.high, lens.note], [py.label, py.value, py.low, py.high, py.note]);
  assert.deepEqual(lens.words, py.words);
  const focus = (s: Setup) => (s.trap.fields[0] as { focus: unknown }).focus;
  assert.deepEqual(lens.setups.map(focus), py.focus);
  // a filled objective varies its filling instead; a setup without a beam has no lens to bracket
  const filled = withField<BeamField>(TEBBENJOHANNS, 0, { focus: { kind: "lens", NA: 0.75, filling: 0.9 } as BeamField["focus"] });
  assert.ok(!hasLensModel(filled));
  assert.ok(!spreadInputs(filled, { lens: true }).some((i) => i.id.startsWith("lens:")));
});

test("the ratios are followed, labelled, and do not move with a uniform scale of the frequencies (#273)", () => {
  const base = RECORDED.tweezer!;
  const inputs = spreadInputs(PRESETS.find((p) => p.id === "tweezer")!.setup);
  const t = spreadTable(base, inputs, inputs.map(() => [scaled(base, 0.9), scaled(base, 1.1)]));
  for (const key of ["f_y/f_x", "f_y/f_z", "f_x/f_z"]) {
    assert.equal(t.outputs[key].label, `Ratio ${key}`);
    assert.equal(t.outputs[key].unit, "");
    assert.deepEqual(t.outputs[key].by, [], key);
  }
});
