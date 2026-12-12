/**
 * Things to try (#113): each preset has two or three, each changes its
 * preset, and each line says what the engine really shows after the change.
 * The last test runs the engine (python3 with numpy and scipy, as in CI) for
 * every try, one process per core, and checks its line against the numbers.
 * A dark-trap solve takes half a minute on a busy machine, so the test has
 * twenty minutes.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { test } from "node:test";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import type { PaulField, Result, Setup, SolveResponse } from "../engine/types.ts";
import { restsSentence, verdict, type Verdict } from "./answer.ts";
import { secondaryNumbers } from "./explain.ts";
import { NOT_PLAIN } from "./plainWords.ts";
import { canonical } from "./model.ts";
import { PRESETS, presetForSetup } from "./presets.ts";
import { RECORDED } from "./recorded.ts";
import { initialState, reduce } from "./store.ts";
import { TRIES } from "./tries.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const CODE = "import sys\nsys.path.insert(0, 'src')\nfrom levtrap.solve import solve_json\nprint(solve_json(sys.stdin.read(), '[]'))";

function solve(setup: Setup): Promise<Result> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.PYTHON ?? "python3", ["-c", CODE], { cwd: repo });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    // a failed python (an import error, a crash) rejects with its traceback, not an uncaught parse error
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`the engine exited with ${code}: ${err}`));
      let response: SolveResponse;
      try {
        response = JSON.parse(out) as SolveResponse;
      } catch (e) {
        return reject(new Error(`the engine's output is not JSON (${e}): ${out.slice(0, 200)} ${err}`));
      }
      if (response.ok) resolve(response.result);
      else reject(new Error(response.error));
    });
    child.stdin.end(JSON.stringify(setup));
  });
}

test("every preset has two or three things to try, each with a label and a line", () => {
  for (const preset of PRESETS) {
    const tries = TRIES[preset.id];
    assert.ok(tries.length >= 2 && tries.length <= 3, `${preset.id}: ${tries.length} things to try`);
    assert.equal(new Set(tries.map((t) => t.id)).size, tries.length, `${preset.id}: unique ids`);
    for (const t of tries) {
      assert.match(t.label, /^[A-Z][^.]*[^.]$/u, `${preset.id}/${t.id}: a label, not a sentence`);
      assert.match(t.look, /^[A-Z].*\.$/u, `${preset.id}/${t.id}: a line`);
      assert.ok(t.look.length <= 200, `${preset.id}/${t.id}: short`);
      // plain words; "Mathieu q under More" only names the row to look at
      assert.doesNotMatch(t.look.replace(/\(Mathieu q under More\)/u, ""), NOT_PLAIN, `${preset.id}/${t.id}: plain words`);
      assert.doesNotMatch(t.label, NOT_PLAIN, `${preset.id}/${t.id}: plain words`);
    }
  }
});

test("a try changes its preset, without touching the preset itself", () => {
  for (const preset of PRESETS) {
    const before = canonical(preset.setup);
    for (const t of TRIES[preset.id]) {
      const after = t.apply(preset.setup);
      assert.notEqual(canonical(after), before, `${preset.id}/${t.id} changes the setup`);
      assert.equal(presetForSetup(after), undefined, `${preset.id}/${t.id} is not another preset`);
    }
    assert.equal(canonical(preset.setup), before, `${preset.id}: unchanged`);
  }
});

test("a try is one undo step after its preset: Undo goes back to the preset", () => {
  const preset = PRESETS[0];
  const t = TRIES[preset.id][0];
  // as the screen does it: open the preset, then make the change as one edit
  let state = reduce(reduce(initialState(PRESETS[2]), { type: "load", preset }), { type: "edit", setup: t.apply(preset.setup), select: null });
  assert.equal(state.past.length, 1);
  state = reduce(state, { type: "undo" });
  assert.equal(canonical(state.setup), canonical(preset.setup));
  state = reduce(state, { type: "redo" });
  assert.equal(canonical(state.setup), canonical(t.apply(preset.setup)));
});

const RATIO = (a: number | null | undefined, b: number | null | undefined) => (a ?? NaN) / (b ?? NaN);
const near = (value: number, target: number, rel: number, what: string) => assert.ok(Math.abs(value - target) <= rel * Math.abs(target), `${what}: ${value}, expected about ${target}`);
const freqs = (r: Result) => r.modes.map((m) => m.frequency ?? NaN);
const paulOf = (setup: Setup) => setup.trap.fields.find((f): f is PaulField => f.kind === "paul")!;
const more = (r: Result, setup: Setup, id: string) => secondaryNumbers(r, setup).find((row) => row.id === id)?.value;

type Check = (before: Result, after: Result, v: Verdict, setup: Setup) => void;

/** What each line promises, checked against the engine's numbers. */
const CHECKS: Record<string, Check> = {
  "tweezer/power": (b, a) => {
    freqs(a).forEach((f, i) => near(f / freqs(b)[i], Math.SQRT2, 0.02, "frequency ratio"));
    near(a.depth.kT / b.depth.kT, 2, 0.02, "depth ratio");
  },
  "tweezer/radius": (b, a, _v, setup) => {
    near(a.equilibrium![2], 1.1e-6, 0.05, "rests past the focus");
    near(b.equilibrium![2], 0.2e-6, 0.1, "the preset rests 0.2 µm past it");
    freqs(a).forEach((f, i) => near(f / freqs(b)[i], 0.5, 0.1, "swings about half as fast"));
    assert.match(restsSentence(a, setup) ?? "", /1\.12 µm downstream of the focus/);
  },
  "tweezer/pressure": (b, a) => {
    freqs(a).forEach((f, i) => near(f, freqs(b)[i], 1e-3, "frequency"));
    near(a.depth.kT, b.depth.kT, 1e-3, "depth");
    near(RATIO(a.rates?.gas_damping, b.rates?.gas_damping), 1e6, 0.05, "gas damping a million times");
  },
  "counter/radius": (b, a, _v, setup) => {
    assert.ok(Math.hypot(...a.equilibrium!) < 1e-9, "at the focus");
    assert.match(restsSentence(a, setup) ?? "", /rests at the focus/);
    near(a.depth.kT / b.depth.kT, 27, 0.05, "depth ratio");
  },
  "counter/second": (_b, a, _v, setup) => {
    near(a.equilibrium![2], 72e-9, 0.03, "rests past the focus");
    assert.match(restsSentence(a, setup) ?? "", /71\.8 nm downstream of the focus/);
  },
  "paul-linear/voltage": (b, a) => {
    [0, 1].forEach((i) => assert.ok(freqs(a)[i] / freqs(b)[i] > 2, "f_x and f_y more than double"));
    near(a.equilibrium![1] / b.equilibrium![1], 0.25, 0.03, "a quarter as far below");
  },
  "paul-linear/frequency": (b, a, v) => {
    near(a.paul!.q.y / b.paul!.q.y, 4, 1e-3, "q four times");
    assert.match(v.text, /^No stable trap/);
    assert.match([v.text, ...v.more].join(" "), /q = 1\.27/);
  },
  "paul-linear/gravity": (_b, a, v, setup) => {
    assert.ok(Math.hypot(...a.equilibrium!) < 1e-12, "at the centre");
    assert.equal(more(a, setup, "micromotion"), "0.00 m");
    assert.equal(v.tone, "ok");
  },
  "paul-ring/voltage": (b, a) => {
    // a little more than double: 2.03 along x and y, 2.11 along z (q_z = 0.5, past the pseudopotential)
    freqs(a).forEach((f, i) => assert.ok(f / freqs(b)[i] > 2 && f / freqs(b)[i] < 2.14, `frequency ratio ${f / freqs(b)[i]}`));
    near(a.depth.kT / b.depth.kT, 4, 0.03, "depth ratio");
  },
  "paul-ring/frequency": (_b, a, v) => {
    near(a.paul!.q.z, 1.0, 0.005, "q along z");
    assert.match(v.text, /^No stable trap along z/);
  },
  "paul-ring/radius": (b, a, _v, setup) => {
    near(a.particle.mass / b.particle.mass, 8, 1e-3, "8 times heavier");
    near(-a.equilibrium![1], 127e-6, 0.01, "sags below the centre");
    near(-a.equilibrium![1] / paulOf(setup).r0, 1 / 8, 0.03, "an eighth of the way to the ring");
    assert.match(restsSentence(a, setup) ?? "", /rests 127 µm below the trap centre/);
    near(freqs(a)[0], 44, 0.02, "swings at about 44 Hz");
    near(freqs(b)[0], 354, 0.01, "the preset swings at 354 Hz");
  },
};

// the dark traps: the preset spirals out at its pressure (#101); each change shows a way out, or a way to lose the trap
for (const id of ["ws2-bottle", "ws2-counter-bottle"]) {
  CHECKS[`${id}/pressure`] = (b, a, v) => {
    assert.ok(b.dynamics?.unstable, "the preset spirals out");
    assert.equal(a.dynamics?.unstable, false, "the gas holds it");
    assert.equal(v.tone, "ok");
    // two beams: the verdict says the particle sits in the dark (#139)
    assert.match(v.text, /^Stable dark trap: /);
    freqs(a).forEach((f, i) => near(f, freqs(b)[i], 1e-3, "frequency"));
    near(a.depth.kT, b.depth.kT, 1e-3, "depth");
  };
  CHECKS[`${id}/phase`] = (_b, a, v) => {
    assert.equal(a.stable, false);
    assert.match(v.text, id === "ws2-bottle" ? /^No stable trap along z: the force along the beam never pulls/ : /^No stable trap along x and y: the force there pushes the particle away/);
  };
}
// with the authors' beam (#108) linear light no longer makes a clean trap: the sphere size does
CHECKS["ws2-bottle/radius"] = (b, a, v) => {
  assert.ok(b.dynamics?.unstable && a.dynamics?.unstable, "it still spirals out");
  assert.match(v.text, /^The light holds the particle, but at this pressure it spirals out\./);
  near(freqs(a)[0], 20.8e3, 0.01, "f_x");
  near(freqs(a)[1], 20.8e3, 0.01, "f_y");
  near(freqs(a)[2], 18.6e3, 0.01, "f_z");
  assert.ok(freqs(a)[0] > freqs(b)[0], "stiffer across the beam");
  near(a.equilibrium![2], 118e-9, 0.01, "z_eq");
};
CHECKS["ws2-counter-bottle/radius"] = (b, a, v) => {
  assert.ok(b.dynamics?.unstable && a.dynamics?.unstable, "it still spirals out");
  assert.match(v.text, /^The light holds the particle, but at this pressure it spirals out\./);
  near(freqs(a)[0], 30.1e3, 0.01, "f_x");
  near(freqs(a)[2], 47.9e3, 0.01, "f_z");
  assert.ok(Math.hypot(...a.equilibrium!) < 1e-9, "at the focus");
};

// in water (#144): the stiffness and the corner frequency
const kappas = (r: Result) => r.liquid!.modes.map((m) => m.stiffness!);
const corners = (r: Result) => r.liquid!.modes.map((m) => m.corner_frequency!);
CHECKS["water-bead/power"] = (b, a) => {
  kappas(a).forEach((k, i) => near(k / kappas(b)[i], 2, 0.02, "stiffness ratio"));
  corners(a).forEach((f, i) => near(f / corners(b)[i], 2, 0.02, "corner frequency ratio"));
};
CHECKS["water-bead/temperature"] = (b, a) => {
  kappas(a).forEach((k, i) => near(k, kappas(b)[i], 1e-3, "stiffness"));
  corners(a).forEach((f, i) => near(f / corners(b)[i], 1.45, 0.02, "corner frequency ratio"));
};

test("every line says what the engine shows after its change", { timeout: 1_200_000 }, async () => {
  const all = PRESETS.flatMap((preset) => TRIES[preset.id].map((t) => ({ preset, t, key: `${preset.id}/${t.id}` })));
  assert.deepEqual(all.map((x) => x.key).filter((k) => !CHECKS[k]), [], "every try has a check");
  // one engine per core: seventeen at once only slow each other down
  const results: Result[] = new Array(all.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < all.length; i = next++) results[i] = await solve(all[i].t.apply(all[i].preset.setup));
  };
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), all.length) }, worker));
  all.forEach(({ preset, t, key }, i) => {
    const setup = t.apply(preset.setup);
    const after = results[i];
    const before = RECORDED[preset.id]!;
    CHECKS[key](before, after, verdict({ result: after, origin: "engine", notice: null }, setup), setup);
    // the engine's Paul field has no edge: a particle that rests past the electrodes would hit them in a real trap
    const paul = setup.trap.fields.find((f): f is PaulField => f.kind === "paul");
    if (paul && after.equilibrium) assert.ok(Math.hypot(...after.equilibrium) < Math.min(paul.r0, paul.z0), `${key}: rests inside the electrodes`);
  });
});
