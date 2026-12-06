/**
 * "Copy as Python" for a sweep (#120): every input's Python sets what its
 * `set` sets, every output's Python reads what its `read` reads, and the
 * script runs against the engine (levtrap installed as in CI) and writes the
 * numbers the app shows.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { BeamField, Pattern, Result, Setup } from "../../engine/types.ts";
import { ASPHERE_SETUP } from "../asphere.fixture.ts";
import { MIRROR_SETUP } from "../mirror.fixture.ts";
import { withField, withParticle } from "../model.ts";
import { PRESETS } from "../presets.ts";
import { RECORDED } from "../recorded.ts";
import { allPowerKnob } from "../plots/design.ts";
import { defaultRange, informationOutput, OUTPUTS, sweepParams, type InfoChoice, type SweepOutput, type SweepParam } from "../plots/sweep.ts";
import type { Build } from "../../lib/version.ts";
import { sweepPythonScript, sweptUnit } from "./sweepPython.ts";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));
const python = process.env.PYTHON ?? "python3";
const env = { ...process.env, PYTHONPATH: `${repo}src` };
const preset = (id: string) => PRESETS.find((p) => p.id === id)!.setup;

/** Run Python with `data` as JSON on stdin; its stdout parsed as JSON. */
function runPython(code: string, data: unknown): unknown {
  // the code from a file: as an argument it can pass the system's limit on one
  const dir = mkdtempSync(join(tmpdir(), "levtrap-sweep-"));
  try {
    writeFileSync(join(dir, "check.py"), code);
    const run = spawnSync(python, [join(dir, "check.py")], { input: JSON.stringify(data), encoding: "utf8", cwd: repo, env, maxBuffer: 64 << 20 });
    assert.equal(run.status, 0, run.stderr ?? String(run.error));
    return JSON.parse(run.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const fn = (name: string, args: string, body: string[]) => [`def ${name}(${args}):`, ...body.map((l) => `    ${l}`)].join("\n");

/** Every setup the tests know: the presets, a real lens, a mirror, a coherent pair, a custom particle in two colours. */
const SETUPS: [string, Setup][] = [
  ...PRESETS.map((p) => [p.id, p.setup] as [string, Setup]),
  ["asphere", ASPHERE_SETUP],
  ["mirror", MIRROR_SETUP],
  ["coherent counter", withField<BeamField>(preset("counter"), 1, { coherent_with: "beam1" })],
  ["custom, two colours", withParticle(withField<BeamField>(preset("counter"), 1, { wavelength: 1.55e-6 }), { material: null, n: 1.45, k: 0, density: 2200 })],
];

test("each sweep input's Python sets the setup as the page does", { timeout: 60_000 }, () => {
  const cases: { what: string; param: SweepParam; setup: Setup; v: number }[] = [];
  for (const [id, setup] of SETUPS) {
    // and Design's power of all beams together, which it offers with two beams or more
    const params = [...sweepParams(setup), ...(setup.trap.fields.filter((f) => f.kind === "beam").length > 1 ? [allPowerKnob()] : [])];
    for (const param of params) {
      const [a, b] = defaultRange(param, setup);
      // a value inside the default range, not one of its ends; a charge rounds half up
      const v = param.id === "particle-charge" ? 30.5 : a + 0.37 * (b - a);
      cases.push({ what: `${id}: ${param.id}`, param, setup, v });
    }
  }
  const code = [
    "import copy, json, math, sys",
    ...cases.map((c, i) => fn(`f${i}`, "setup, v", ["s = copy.deepcopy(setup)", ...c.param.python, "return s"])),
    "data = json.load(sys.stdin)",
    `print(json.dumps([globals()[f"f{i}"](d["setup"], d["v"]) for i, d in enumerate(data)]))`,
  ].join("\n");
  const got = runPython(
    code,
    cases.map((c) => ({ setup: c.setup, v: c.v })),
  ) as Setup[];
  cases.forEach((c, i) => {
    const want = JSON.parse(JSON.stringify(c.param.set(c.setup, c.v)));
    assert.deepEqual(got[i], want, c.what);
    // and it changed something, so the comparison means something
    assert.notDeepEqual(want, JSON.parse(JSON.stringify(c.setup)), c.what);
  });
  // every kind of input is covered
  const ids = new Set(cases.map((c) => c.param.id.replace(/^(beam|lens|paul|pair)[\d-]+/, "$1-")));
  for (const id of ["beam-power", "beam-wavelength", "beam-phase", "lens-NA", "lens-tilt_x", "lens-beam_diameter", "lens-hole_radius", "paul-rf_voltage", "paul-rf_frequency", "pair-split", "particle-n", "particle-density", "particle-charge", "environment-pressure"]) {
    assert.ok(ids.has(id), id);
  }
});

/** A pattern block cut down to what the information output reads, as in sweep.test.ts. */
const cones = (scale: number) => ({ x: [0.1, 0.2, 0.3].map((v) => v * scale), y: [0.05, 0.1, 0.15].map((v) => v * scale), z: [0.2, 0.3, 0.4].map((v) => v * scale) });
const pattern = {
  NA: [0.4, 0.8, 1],
  information_efficiency: { forward: cones(1), backward: cones(2), side_x: cones(0.5), side_y: cones(0.25) },
  trap_NA: 0.8,
  at_trap_NA: {
    forward: { collection: 0.3, information: { x: 0.2, y: 0.1, z: 0.3 } },
    backward: { collection: 0.2, information: { x: 0.4, y: 0.2, z: 0.6 } },
  },
} as unknown as Pattern;

test("each sweep output's Python reads a result as the page does", { timeout: 60_000 }, () => {
  const choices: InfoChoice[] = (["backward", "forward", "both", "side_x"] as const).flatMap((direction) =>
    [null, 0.8, 0.55].flatMap((NA) => (["all", "z"] as const).map((axis) => ({ direction, axis, NA }))),
  );
  const outputs: SweepOutput[] = [...OUTPUTS, ...choices.map(informationOutput)];
  const cases: { what: string; output: SweepOutput; result: Result; setup: Setup }[] = [];
  for (const p of PRESETS) {
    const recorded = RECORDED[p.id];
    if (!recorded) continue;
    for (const result of [recorded, { ...recorded, pattern }, { ...recorded, stable: false }]) {
      for (const output of outputs) cases.push({ what: `${p.id} ${output.id} ${JSON.stringify(output.python.at(-1))}`, output, result, setup: p.setup });
    }
  }
  const code = [
    "import json, math, sys",
    ...cases.map((c, i) => fn(`r${i}`, "result, s", c.output.python)),
    "data = json.load(sys.stdin)",
    `print(json.dumps([globals()[f"r{i}"](d["result"], d["setup"]) for i, d in enumerate(data)]))`,
  ].join("\n");
  const got = runPython(
    code,
    cases.map((c) => ({ result: c.result, setup: c.setup })),
  ) as [string, number | null][][];
  cases.forEach((c, i) => {
    const want = c.output.read(c.result, c.setup);
    assert.equal(got[i].length, want.length, c.what);
    want.forEach(({ name, value }, j) => {
      const [gotName, gotValue] = got[i][j];
      assert.equal(gotName, name, c.what);
      if (value === null) assert.equal(gotValue, null, c.what);
      else assert.ok(gotValue !== null && Math.abs(gotValue - value) <= 1e-12 * Math.abs(value), `${c.what}: ${gotValue} vs ${value}`);
    });
  });
});

/** Run a sweep's script in a fresh folder; the CSV it writes, as its head line, header and rows, and what it printed. */
function runScript(script: string): { head: string; header: string[]; rows: string[][]; stdout: string } {
  const dir = mkdtempSync(join(tmpdir(), "levtrap-sweep-"));
  try {
    const run = spawnSync(python, ["-"], { input: script, encoding: "utf8", cwd: dir, env });
    assert.equal(run.status, 0, run.stderr);
    const [head, header, ...rows] = readFileSync(join(dir, "levtrap-sweep.csv"), "utf8").trim().split(/\r?\n/);
    return { head, header: header.split(","), rows: rows.map((r) => r.split(",")), stdout: run.stdout };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The package version in pyproject.toml, which levtrap.__version__ gives. */
const pkgVersion = /^version\s*=\s*"([^"]+)"/m.exec(readFileSync(join(repo, "pyproject.toml"), "utf8"))![1];
const BUILD: Build = { version: `${pkgVersion}+c48e3c4`, commit: "c48e3c4" + "0".repeat(33) };

/**
 * Python to put before a script: levtrap.solve.solve replaced by a stand-in
 * that records the `start` it is given and answers at once, stable with its
 * equilibrium at (v, 0, 0) for the swept power v and "jumped" above 0.35 W.
 */
const FAKE_SOLVE = `
import json as _json, levtrap.solve as _solve
_starts = []
def _fake(s, want=None, start=None):
    _starts.append(start)
    v = s["trap"]["fields"][0]["power"]
    return {"stable": True, "equilibrium": [v, 0.0, 0.0], "depth": {"kT": v}, "followed": {"start": start, "jumped": v > 0.35} if start is not None else None}
_solve.solve = _fake
import atexit
atexit.register(lambda: print("STARTS", _json.dumps(_starts)))
`;

const param = (setup: Setup, id: string) => sweepParams(setup).find((p) => p.id === id)!;
const output = (id: string) => OUTPUTS.find((o) => o.id === id)!;

test("the sweep script runs: the tweezer's power, its frequencies at the preset's power as recorded", { timeout: 300_000 }, () => {
  const setup = preset("tweezer");
  const power = param(setup, "beam0-power");
  const script = sweepPythonScript({ setup, name: "Optical tweezer", param: power, from: 0.2, to: 0.4, count: 2, log: false, follow: true, output: output("frequencies") }, BUILD);
  const { head, header, rows } = runScript(script);
  // the build, as the page's own CSVs name it (# levtrap 0.1.0+c48e3c4, …)
  assert.match(head, new RegExp(`^# levtrap ${pkgVersion.replaceAll(".", "\\.")}\\+c48e3c4, computed \\d{4}-\\d\\d-\\d\\dT`));
  assert.deepEqual(header, ["Beam · power [W]", "stable", "jumped", "Trap frequencies along x [Hz]", "Trap frequencies along y [Hz]", "Trap frequencies along z [Hz]"]);
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((r) => Number(r[0])),
    [0.2, 0.4],
  );
  const recorded = RECORDED.tweezer!;
  assert.equal(rows[0][1], recorded.stable ? "True" : "False");
  for (const m of recorded.modes) {
    const got = Number(rows[0][header.indexOf(`Trap frequencies along ${m.name} [Hz]`)]);
    // the recording keeps seven significant figures
    assert.ok(Math.abs(got - m.frequency!) <= 1e-6 * m.frequency!, `f_${m.name}: ${got} vs ${m.frequency}`);
  }
  // twice the power, √2 the frequencies (a trap of light alone; the equilibrium stays)
  const fz = (r: string[]) => Number(r[header.indexOf("Trap frequencies along z [Hz]")]);
  assert.ok(Math.abs(fz(rows[1]) / fz(rows[0]) - Math.SQRT2) < 1e-3, String(fz(rows[1]) / fz(rows[0])));
});

test("the sweep script runs: the linear Paul trap's RF voltage in log, its depth as recorded", { timeout: 120_000 }, () => {
  const setup = preset("paul-linear");
  const rf = param(setup, "paul0-rf_voltage");
  const v0 = rf.get(setup);
  const script = sweepPythonScript({ setup, name: "Linear Paul trap", param: rf, from: v0, to: 10 * v0, count: 3, log: true, follow: false, output: output("depth") });
  assert.match(script, /np\.geomspace\(300, 3000, 3\)/);
  const { header, rows } = runScript(script);
  assert.deepEqual(header, ["Paul trap · RF voltage [V]", "stable", "Depth (k_BT) [1]"]);
  // evenly in log: ×√10 a step
  [v0, Math.sqrt(10) * v0, 10 * v0].forEach((v, i) => assert.ok(Math.abs(Number(rows[i][0]) - v) <= 1e-9 * v, `${rows[i][0]} vs ${v}`));
  const recorded = RECORDED["paul-linear"]!;
  assert.equal(rows[0][1], "True");
  assert.ok(Math.abs(Number(rows[0][2]) - recorded.depth.kT) <= 1e-6 * recorded.depth.kT, `${rows[0][2]} vs ${recorded.depth.kT}`);
  // at ten times the voltage q is ten times 0.32: beyond the first stability region
  assert.equal(rows[2][1], "False");
  assert.equal(rows[2][2], "");
});

test("the sweep script runs: the tweezer sphere's refractive index, its scattered power", { timeout: 300_000 }, () => {
  const setup = preset("tweezer");
  const n = param(setup, "particle-n");
  const script = sweepPythonScript({ setup, name: "Optical tweezer", param: n, from: n.get(setup), to: 2, count: 2, log: false, follow: true, output: output("scattered") });
  const { header, rows } = runScript(script);
  assert.deepEqual(header, ["Particle · refractive index [1]", "stable", "jumped", "Scattered power [W]"]);
  const recorded = RECORDED.tweezer!;
  assert.ok(Math.abs(Number(rows[0][3]) - recorded.optical!.P_sca) <= 1e-6 * recorded.optical!.P_sca, `${rows[0][3]} vs ${recorded.optical!.P_sca}`);
  // a higher index scatters more
  assert.ok(Number(rows[1][3]) > Number(rows[0][3]));
});

test("the sweep script follows one trap: each value starts from the last stable equilibrium, and says where it jumped", { timeout: 60_000 }, () => {
  const setup = preset("tweezer");
  const power = param(setup, "beam0-power");
  const sweep = { setup, name: "Optical tweezer", param: power, from: 0.1, to: 0.4, count: 4, log: false, output: output("depth") };
  const followed = runScript(FAKE_SOLVE + sweepPythonScript({ ...sweep, follow: true }, BUILD));
  const starts = JSON.parse(/^STARTS (.*)$/m.exec(followed.stdout)![1]) as (number[] | null)[];
  // the first from scratch, then each from the one before
  assert.deepEqual(starts, [null, [0.1, 0, 0], [0.2, 0, 0], [0.30000000000000004, 0, 0]]);
  assert.deepEqual(followed.header, ["Beam · power [W]", "stable", "jumped", "Depth (k_BT) [1]"]);
  assert.deepEqual(
    followed.rows.map((r) => r[2]),
    ["False", "False", "False", "True"],
  );
  // not following: every value from scratch, and no "jumped" column
  const fresh = runScript(FAKE_SOLVE + sweepPythonScript({ ...sweep, follow: false }, BUILD));
  assert.deepEqual(JSON.parse(/^STARTS (.*)$/m.exec(fresh.stdout)![1]), [null, null, null, null]);
  assert.deepEqual(fresh.header, ["Beam · power [W]", "stable", "Depth (k_BT) [1]"]);
});

test("a value the engine cannot compute yet is a gap in the script's CSV, as on the screen", { timeout: 120_000 }, () => {
  // two colours need a material: solve raises UnsupportedSetup (a NotImplementedError, not a ValueError)
  const setup = withParticle(preset("counter"), { material: null, n: 1.45, k: 0, density: 2200 });
  const wavelength = param(setup, "beam1-wavelength");
  const { header, rows, stdout } = runScript(sweepPythonScript({ setup, name: "Counter", param: wavelength, from: 532e-9, to: 800e-9, count: 2, log: false, follow: false, output: output("depth") }, BUILD));
  // no value computed, so no column of the quantity either; each value a row with nothing but its input
  assert.deepEqual(header, ["Beam 2 · wavelength [m]", "stable"]);
  assert.deepEqual(
    rows.map((r) => r.slice(1)),
    [[""], [""]],
  );
  assert.match(stdout, /5\.32e-07: .*material/);
});

test("the CSV names what is installed when it is not the page's version", { timeout: 60_000 }, () => {
  const setup = preset("tweezer");
  const script = sweepPythonScript({ setup, name: "Optical tweezer", param: param(setup, "beam0-power"), from: 0.1, to: 0.2, count: 2, log: false, follow: false, output: output("depth") }, { version: "9.9.9+abcdef0", commit: "abcdef0" });
  const { head } = runScript(FAKE_SOLVE + script);
  assert.match(head, new RegExp(`^# levtrap ${pkgVersion.replaceAll(".", "\\.")} \\(the page runs 9\\.9\\.9\\+abcdef0\\), computed `));
});

test("the swept input's unit in the CSV is SI", () => {
  const units = Object.fromEntries(sweepParams(preset("tweezer")).map((p) => [p.id, sweptUnit(p)]));
  assert.deepEqual(units, {
    "beam0-power": "W",
    "beam0-wavelength": "m",
    "lens0-NA": "1",
    "particle-radius": "m",
    "particle-n": "1",
    "particle-density": "kg/m³",
    "environment-pressure": "Pa",
    "environment-temperature": "K",
  });
});
