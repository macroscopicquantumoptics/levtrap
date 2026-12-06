import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { RECORDED } from "../recorded.ts";
import type { Result } from "../../engine/types.ts";
import { axisPoints, axisSentence, edgeQ, edgesAt, insideFirstRegion, mapRange, Q_MAX, regionEdges, samePoint, type AxisPoint } from "./stability.ts";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));
const close = (got: number, want: number, tol: number, what: string) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got} vs ${want}`);

test("the first region ends at q = 0.908 on the q axis (b_1(q) = 0)", () => {
  // q = 0.9080463, the root of the characteristic value b_1 (the engine's own test_paul.py checks it there)
  close(edgeQ(0)!, 0.9080463, 2e-5, "q at a = 0");
  assert.equal(insideFirstRegion(0, 0.9), true);
  assert.equal(insideFirstRegion(0, 0.92), false);
});

test("below the lower edge a_0(q) is outside too: a negative DC voltage pushes a trap out", () => {
  // a_0(0.5) = -0.12177, b_1(0.5) = 0.47065 (the engine's mathieu_a(0, 0.5), mathieu_b(1, 0.5))
  assert.equal(insideFirstRegion(-0.1, 0.5), true);
  assert.equal(insideFirstRegion(-0.13, 0.5), false);
  assert.equal(insideFirstRegion(0.48, 0.5), false);
  // at q = 1 the region runs from -0.455 to -0.110: a = 0 is above it, a = -0.5 below
  assert.equal(insideFirstRegion(-0.3, 1), true);
  assert.equal(insideFirstRegion(-0.5, 1), false);
  const [x] = axisPoints(paulResult({ x: -0.5, y: -0.5, z: 1 }, { x: -1, y: 1, z: 0 }))!;
  assert.equal(axisSentence([x], 1.2), "x: q = 1, a = −0.5, outside the region: no stable motion along x.");
});

test("the edges at q = 0, at q = 1, and their series at small q", () => {
  // q = 0: the harmonic oscillator, stable for 0 < a < 1
  assert.deepEqual(edgesAt(0), { a0: 0, b1: 1 });
  // q = 1: a_0 = -0.45513860, b_1 = -0.11024882, as SciPy's mathieu_a and mathieu_b give them
  close(edgesAt(1)!.a0, -0.4551386, 1e-7, "a_0(1)");
  close(edgesAt(1)!.b1, -0.11024882, 1e-7, "b_1(1)");
  // small q: a_0 = -q²/2 + 7q⁴/128 - 29q⁶/2304, b_1 = 1 - q - q²/8 + q³/64 - q⁴/1536 (DLMF 28.6.1, 28.6.4)
  const q = 0.1;
  close(edgesAt(q)!.a0, -(q ** 2) / 2 + (7 * q ** 4) / 128 - (29 * q ** 6) / 2304, 1e-8, "a_0(0.1)");
  close(edgesAt(q)!.b1, 1 - q - q ** 2 / 8 + q ** 3 / 64 - q ** 4 / 1536, 1e-8, "b_1(0.1)");
  // the sign of q does not matter
  assert.deepEqual(edgesAt(-0.5), edgesAt(0.5));
  assert.equal(edgesAt(Q_MAX + 0.1), null);
});

test("between grid points the edges agree with the engine's characteristic values", () => {
  const qs = [0.005, 0.123, 0.4567, 0.9, 1.333, 2.718];
  const code = `
import json, sys
sys.path.insert(0, "src")
from levtrap._numeric import mathieu_a, mathieu_b
print(json.dumps([[mathieu_a(0, q), mathieu_b(1, q)] for q in json.loads(sys.argv[1])]))
`;
  const engine = JSON.parse(execFileSync(process.env.PYTHON ?? "python3", ["-c", code, JSON.stringify(qs)], { cwd: repo, encoding: "utf8" })) as [number, number][];
  qs.forEach((q, i) => {
    // linear between steps of 0.01: within (0.01)²/8 of the curvature, a few 1e-5
    close(edgesAt(q)!.a0, engine[i][0], 5e-5, `a_0(${q})`);
    close(edgesAt(q)!.b1, engine[i][1], 5e-5, `b_1(${q})`);
  });
});

test("the edge at another a: a trap with a DC offset leaves the region sooner", () => {
  assert.ok(edgeQ(0.1)! < edgeQ(0)!);
  assert.ok(edgeQ(-0.1)! > edgeQ(0)!);
  // b_1 at the q found is the a asked for
  close(edgesAt(edgeQ(0.2)!)!.b1, 0.2, 1e-5, "b_1(edge(0.2))");
  // a ≥ 1 is outside at any q
  assert.equal(edgeQ(1), null);
});

test("the linear Paul trap at 5 kHz: x and y at q = 0.32, inside, the edge at 0.908; z held by the end caps", () => {
  const points = axisPoints(RECORDED["paul-linear"]!)!;
  assert.deepEqual(
    points.map((p) => p.axis),
    ["x", "y", "z"],
  );
  const [x, y, z] = points;
  close(Math.abs(x.q), 0.32, 0.005, "|q_x|");
  assert.equal(Math.abs(y.q), Math.abs(x.q));
  assert.equal(x.inside, true);
  close(x.edge!, 0.908, 0.001, "edge");
  // no RF along the rods: q_z = 0, and the end caps' static well, 0 < a_z < 1
  assert.equal(z.q, 0);
  assert.ok(z.a > 0 && z.a < 1);
  assert.equal(z.inside, true);
  assert.equal(mapRange(points), 1);
  assert.equal(axisPoints(RECORDED.tweezer!), null);
});

test("the map widens for a trap beyond the first region, up to Q_MAX", () => {
  const at = (q: number) => [{ axis: "x" as const, a: 0, q, inside: insideFirstRegion(0, q), edge: edgeQ(0) }];
  assert.equal(mapRange(at(1.6)), 1.9);
  assert.equal(mapRange(at(50)), Q_MAX);
  const { lower, upper } = regionEdges(1);
  assert.equal(lower.length, 101);
  assert.deepEqual(upper[0], [0, 1]);
  assert.deepEqual(lower.at(-1)![0], 1);
});

test("axes at one point share a sentence: the linear trap's x and y, not z", () => {
  const groups = samePoint(axisPoints(RECORDED["paul-linear"]!)!);
  assert.deepEqual(
    groups.map((g) => g.map((p) => p.axis)),
    [["x", "y"], ["z"]],
  );
  // q of opposite sign is one point of the map (it plots |q|)
  const p = (axis: "x" | "y" | "z", a: number, q: number) => ({ axis, a, q, inside: null, edge: null });
  assert.equal(samePoint([p("x", 0.01, 0.3), p("y", 0.01, -0.3), p("z", -0.02, 0.6)]).length, 2);
  assert.equal(samePoint([p("x", 0.01, 0.3), p("y", 0.02, 0.3)]).length, 2);
});

/** A result with only a Paul block, as axisPoints reads it. */
type Axes<T> = Record<AxisPoint["axis"], T>;
function paulResult(a: Axes<number>, q: Axes<number>, light?: { a_effective: Partial<Axes<number>>; with_light: Partial<Axes<number | null>> }): Result {
  const none = { x: null, y: null, z: null };
  return {
    paul: {
      a,
      q,
      stable: true,
      secular: { pseudopotential: none, exact: none, ...(light ? { with_light: light.with_light } : {}) },
      ...(light ? { a_effective: light.a_effective } : {}),
      micromotion: null,
    },
  } as unknown as Result;
}

test("an axis with no RF is held by its static well for any a > 0, also above the region's a = 1", () => {
  // x'' + a x = 0: no parametric drive; the engine calls it stable (test_paul.py), and so does the sentence
  const points = axisPoints(paulResult({ x: -0.6, y: -0.6, z: 1.2 }, { x: -1.25, y: 1.25, z: 0 }))!;
  const z = points[2];
  assert.equal(z.inside, false);
  assert.equal(axisSentence([z], 1.5), "z: q = 0, a = 1.2: no RF along z; the static well holds it.");
  const pushed = axisPoints(paulResult({ x: 0.01, y: 0.01, z: -0.02 }, { x: 0.3, y: 0.3, z: 0 }))![2];
  assert.match(axisSentence([pushed], 1), /pushes the particle out: no stable motion along z\.$/);
});

test("with light the sentence follows the engine's verdict, not the RF's own point on the map", () => {
  // the linear trap of test_hybrid.py (its LINEAR) at 1000 V with the tweezer's beam and gravity: the RF's own
  // (a, q) is outside the first region, but the light's static force makes the trap stable
  const code = `
import copy, json, sys
sys.path.insert(0, "src")
from levtrap.setup import DEFAULT_SETUP
from levtrap.solve import solve
# test_hybrid.py's setup(), written out here: the app job installs levtrap but not pytest
s = copy.deepcopy(DEFAULT_SETUP)
s["particle"]["charge"] = 30
s["trap"]["fields"] = [copy.deepcopy(DEFAULT_SETUP["trap"]["fields"][0]),
    {"kind": "paul", "geometry": "linear", "rf_voltage": 1000, "rf_frequency": 5e3, "endcap_voltage": 5,
     "r0": 1e-3, "z0": 2e-3, "geometry_factors": {"radial": 1.0, "axial": 0.3}},
    {"kind": "gravity"}]
r = solve(s)
print(json.dumps({"stable": r["stable"], "paul": r["paul"]}))
`;
  const result = JSON.parse(execFileSync(process.env.PYTHON ?? "python3", ["-c", code], { cwd: repo, encoding: "utf8" })) as Result;
  assert.equal(result.stable, true);
  const points = axisPoints(result)!;
  const [x, y, z] = points;
  assert.equal(x.inside, false);
  assert.deepEqual([x.light?.stable, y.light?.stable, z.light?.stable], [true, true, true]);
  close(x.light!.a, 8281, 1, "full a along x");
  const groups = samePoint(points);
  assert.deepEqual(
    groups.map((g) => g.map((p) => p.axis)),
    [["x", "y"], ["z"]],
  );
  const text = groups.map((g) => axisSentence(g, mapRange(points))).join(" ");
  assert.equal(
    text,
    "x and y: q = 1.06, a = −7.93e−4 from the RF alone; with the light's static force the full a is 8280 along x and 13000 along y, where the first region does not apply. By the full Floquet criterion the motion is stable along x and y. " +
      "z: q = 0, a = 0.00159 from the RF alone; with the light's static force the full a is 1500 along z, where the first region does not apply. By the full Floquet criterion the motion is stable along z.",
  );
  assert.doesNotMatch(text, /no stable motion|outside the region/);
});

test("with light, a parametric resonance along an axis is said as one, and turned axes are not judged by the region", () => {
  const result = paulResult({ x: 0, y: 0, z: 0 }, { x: -1.2, y: 1.2, z: 0 }, { a_effective: { x: 4, y: 4.2 }, with_light: { x: null, y: 1e5 } });
  const [x, y, z] = axisPoints(result)!;
  assert.equal(axisSentence([x], 1.4), "x: q = 1.2, a = 0 from the RF alone; with the light's static force the full a is 4 along x, where the first region does not apply. By the full Floquet criterion the RF drives a parametric resonance: no stable motion along x.");
  assert.match(axisSentence([y], 1.4), /the motion is stable along y\.$/);
  assert.equal(z.light, null);
  assert.match(axisSentence([z], 1.4), /^z: q = 0, a = 0 from the RF alone; .* by the pseudopotential\.$/);
  // a stable and a resonant axis at one RF point get a sentence each
  assert.equal(samePoint([x, y]).length, 2);
});
