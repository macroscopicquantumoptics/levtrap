/**
 * validateSetup must accept and refuse exactly what levtrap.setup.parse does,
 * with the same key path and message, and normalise to the same setup.
 * Needs python3 with levtrap importable (as in CI).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { DEFAULT_SETUP } from "./setup.ts";
import { KA_MAX, KA_TESTED, MAX_FIELDS, SetupError, sizeParameter, sizeWarnings, validateSetup } from "./validate.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const fixture = JSON.parse(readFileSync(`${repo}tests/fixtures/setup_v1.json`, "utf8"));

type Case = [string, unknown];
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a JSON fixture edited freely
const edit = (f: (s: Record<string, any>) => void) => {
  const s = structuredClone(fixture);
  f(s);
  return s;
};
const beam = fixture.trap.fields[0];
const cavity = { kind: "cavity", driven_by: "tw", length: 1e-2, waist: 4e-5, finesse: 7e4, detuning: -3e5 };
const paul = { kind: "paul", geometry: "linear", rf_voltage: 300, rf_frequency: 5e3, r0: 1e-3, z0: 2e-3 };

const CASES: Case[] = [
  ["fixture", fixture],
  ["default", DEFAULT_SETUP],
  ["defaults filled", { particle: { radius: 1e-7, n: 1.45, density: 2200 }, trap: { fields: [{ kind: "beam", wavelength: 1e-6, power: 0.1, focus: { NA: 0.5 } }] } }],
  ["two coherent beams", edit((s) => s.trap.fields.push({ ...beam, id: "b2", coherent_with: "beam1", direction: [0, 0, -1] }))],
  ["hybrid", edit((s) => { s.particle.charge = 30; s.trap.fields.push(paul, { kind: "gravity" }); })],
  ["ring trap", edit((s) => { s.particle.charge = -5; s.trap.fields = [{ ...paul, geometry: "ring", geometry_factors: { radial: 0.8 } }]; })],
  ["jones", edit((s) => (s.trap.fields[0].polarisation = [[1, 0], [0, 1]]))],
  ["unknown keys kept", edit((s) => { s.particle.shape = "rod"; s.trap.fields[0].note = "x"; })],
  ["not an object", [1, 2]],
  ["bad json", "{nope"],
  ["version too new", edit((s) => (s.version = 2))],
  ["version not int", edit((s) => (s.version = 1.5))],
  ["no particle", edit((s) => delete s.particle)],
  ["radius negative", edit((s) => (s.particle.radius = -1))],
  ["radius string", edit((s) => (s.particle.radius = "1e-7"))],
  ["radius bool", edit((s) => (s.particle.radius = true))],
  ["unknown material", edit((s) => (s.particle.material = "gold"))],
  ["custom without n", edit((s) => { s.particle.material = null; s.particle.density = 2000; })],
  ["k negative", edit((s) => (s.particle.k = -0.1))],
  ["n, k table", edit((s) => { s.particle.material = null; s.particle.n = null; s.particle.k = null; s.particle.density = 2200; s.particle.nk = [[1e-6, 1.46, 0], [1.1e-6, 1.44, 2e-6]]; s.particle.nk_source = "measured"; })],
  ["n, k table over a material", edit((s) => (s.particle.nk = [[1e-6, 1.46, 0]]))],
  ["n, k table empty", edit((s) => (s.particle.nk = []))],
  ["n, k row short", edit((s) => (s.particle.nk = [[1e-6, 1.46]]))],
  ["n, k wavelengths not increasing", edit((s) => (s.particle.nk = [[1e-6, 1.46, 0], [1e-6, 1.5, 0]]))],
  ["n, k wavelength in nm", edit((s) => (s.particle.nk = [[1064, 1.46, 0]]))],
  ["n, k negative k", edit((s) => (s.particle.nk = [[1e-6, 1.46, -1]]))],
  ["n, k table without density", edit((s) => { s.particle.material = null; s.particle.n = null; s.particle.density = null; s.particle.nk = [[1e-6, 1.46, 0]]; })],
  ["n, k source not text", edit((s) => { s.particle.nk = [[1e-6, 1.46, 0]]; s.particle.nk_source = 3; })],
  ["pressure negative", edit((s) => (s.environment.pressure = -1))],
  ["gas", edit((s) => (s.environment.gas = "Ar"))],
  ["medium below 1", edit((s) => (s.environment.medium_index = 0.9))],
  ["no fields", edit((s) => (s.trap.fields = []))],
  ["unknown kind", edit((s) => (s.trap.fields[0].kind = "laser"))],
  ["two focus keys", edit((s) => (s.trap.fields[0].focus = { NA: 0.5, waist: 1e-6 }))],
  ["angle above 90", edit((s) => (s.trap.fields[0].focus = { angle_deg: 120 }))],
  ["NA above medium", edit((s) => (s.trap.fields[0].focus = { NA: 1.2 }))],
  ["objective filled", edit((s) => (s.trap.fields[0].focus = { NA: 0.9, filling: 0.7 }))],
  ["filling without NA", edit((s) => (s.trap.fields[0].focus = { waist: 1e-6, filling: 1 }))],
  ["filling zero", edit((s) => (s.trap.fields[0].focus = { NA: 0.9, filling: 0 }))],
  ["filling too large", edit((s) => (s.trap.fields[0].focus = { NA: 0.9, filling: 11 }))],
  ["aberrated objective", edit((s) => (s.trap.fields[0].focus = { NA: 0.9, filling: 1.25, aberration: { spherical: 0.09, coma_y: -0.02 } }))],
  ["aberration without filling", edit((s) => (s.trap.fields[0].focus = { NA: 0.9, aberration: { spherical: 0.05 } }))],
  ["aberration with the sine mapping only", edit((s) => (s.trap.fields[0].focus = { NA: 0.9, mapping: "sine", aberration: { spherical: 0.05 } }))],
  ["unknown aberration term", edit((s) => (s.trap.fields[0].focus = { NA: 0.9, filling: 1, aberration: { trefoil: 0.1 } }))],
  ["aberration too large", edit((s) => (s.trap.fields[0].focus = { NA: 0.9, filling: 1, aberration: { coma_x: -1.5 } }))],
  ["aberration not an object", edit((s) => (s.trap.fields[0].focus = { NA: 0.9, filling: 1, aberration: [0.1] }))],
  ["sine mapping", edit((s) => (s.trap.fields[0].focus = { NA: 0.8, mapping: "sine" }))],
  ["unknown mapping", edit((s) => (s.trap.fields[0].focus = { NA: 0.8, mapping: "cosine" }))],
  ["filled objective by OTT's mapping", edit((s) => (s.trap.fields[0].focus = { NA: 0.9, filling: 0.7, mapping: "ott" }))],
  ["sine waist below the limit", edit((s) => (s.trap.fields[0].focus = { waist: 3e-7, mapping: "sine" }))],
  ["OTT waist below that limit", edit((s) => (s.trap.fields[0].focus = { waist: 3e-7 }))],
  ["mode indices", edit((s) => (s.trap.fields[0].mode = { type: "hg", indices: [1, -1] }))],
  ["mode not ints", edit((s) => (s.trap.fields[0].mode = { type: "lg", indices: [0.5, 1] }))],
  ["polarisation", edit((s) => (s.trap.fields[0].polarisation = "z"))],
  ["zero direction", edit((s) => (s.trap.fields[0].direction = [0, 0, 0]))],
  ["short position", edit((s) => (s.trap.fields[0].position = [0, 0]))],
  ["coherent with nobody", edit((s) => (s.trap.fields[0].coherent_with = "nobody"))],
  ["coherent other wavelength", edit((s) => s.trap.fields.push({ ...beam, id: "b2", coherent_with: "beam1", wavelength: 1.55e-6 }))],
  ["id twice", edit((s) => s.trap.fields.push({ ...beam }))],
  ["paul neutral", edit((s) => s.trap.fields.push(paul))],
  ["paul no r0", edit((s) => { s.particle.charge = 3; s.trap.fields.push({ ...paul, r0: undefined }); })],
  ["paul geometry factor", edit((s) => { s.particle.charge = 3; s.trap.fields.push({ ...paul, geometry_factors: { axial: 0 } }); })],
  ["paul rods", edit((s) => { s.particle.charge = 3; s.trap.fields.push({ ...paul, rod_radius: 2.5e-4 }); })],
  ["paul rods zero", edit((s) => { s.particle.charge = 3; s.trap.fields.push({ ...paul, rod_radius: 0 }); })],
  ["paul rods too large", edit((s) => { s.particle.charge = 3; s.trap.fields.push({ ...paul, rod_radius: 2.5e-3 }); })],
  ["paul rods on a ring", edit((s) => { s.particle.charge = 3; s.trap.fields.push({ ...paul, geometry: "ring", rod_radius: 2.5e-4 }); })],
  ["paul rods null", edit((s) => { s.particle.charge = 3; s.trap.fields.push({ ...paul, rod_radius: null }); })],
  ["paul along y", edit((s) => { s.particle.charge = 3; s.trap.fields.push({ ...paul, axis: "y" }); })],
  ["paul axis unknown", edit((s) => { s.particle.charge = 3; s.trap.fields.push({ ...paul, axis: "w" }); })],
  ["paul axis not a string", edit((s) => { s.particle.charge = 3; s.trap.fields.push({ ...paul, axis: 1 }); })],
  ["gravity short", edit((s) => s.trap.fields.push({ kind: "gravity", g: [0, -9.81] }))],
  ["asphere", edit((s) => (s.trap.fields[0].focus = { kind: "asphere", beam_diameter: 2.5e-3, tilt_deg: [0.1, -0.2], decentre: [1e-4, 0] }))],
  ["asphere defaults", edit((s) => (s.trap.fields[0].focus = { kind: "asphere", beam_diameter: 2e-3 }))],
  ["asphere with NA", edit((s) => (s.trap.fields[0].focus = { kind: "asphere", beam_diameter: 2e-3, NA: 0.5 }))],
  ["asphere no diameter", edit((s) => (s.trap.fields[0].focus = { kind: "asphere" }))],
  ["asphere unknown lens", edit((s) => (s.trap.fields[0].focus = { kind: "asphere", lens: "AC254", beam_diameter: 2e-3 }))],
  ["asphere tilt too far", edit((s) => (s.trap.fields[0].focus = { kind: "asphere", beam_diameter: 2e-3, tilt_deg: [0, -25] }))],
  ["asphere tilt short", edit((s) => (s.trap.fields[0].focus = { kind: "asphere", beam_diameter: 2e-3, tilt_deg: [1] }))],
  ["asphere decentre", edit((s) => (s.trap.fields[0].focus = { kind: "asphere", beam_diameter: 2e-3, decentre: [0, 0.01] }))],
  ["mirror", edit((s) => (s.trap.fields[0].focus = { kind: "parabolic_mirror", focal_length: 3e-3, rim_radius: 9e-3, hole_radius: 5e-4, beam_diameter: 1e-2 }))],
  ["mirror defaults", edit((s) => (s.trap.fields[0].focus = { kind: "parabolic_mirror", focal_length: 3e-3, rim_radius: 9e-3, beam_diameter: 1e-2 }))],
  ["mirror with waist", edit((s) => (s.trap.fields[0].focus = { kind: "parabolic_mirror", focal_length: 3e-3, rim_radius: 9e-3, beam_diameter: 1e-2, waist: 1e-6 }))],
  ["mirror hole past rim", edit((s) => (s.trap.fields[0].focus = { kind: "parabolic_mirror", focal_length: 3e-3, rim_radius: 9e-3, hole_radius: 9e-3, beam_diameter: 1e-2 }))],
  ["mirror no rim", edit((s) => (s.trap.fields[0].focus = { kind: "parabolic_mirror", focal_length: 3e-3, beam_diameter: 1e-2 }))],
  ["mirror too long", edit((s) => (s.trap.fields[0].focus = { kind: "parabolic_mirror", focal_length: 0.5, rim_radius: 9e-3, beam_diameter: 1e-2 }))],
  ["focus kind", edit((s) => (s.trap.fields[0].focus = { kind: "mirror", NA: 0.5 }))],
  // the particle's size next to the light, and the number of fields (#122)
  ["large sphere warns", edit((s) => (s.particle.radius = 3e-6))],
  ["large sphere in water", edit((s) => { s.particle.radius = 2.5e-6; s.environment.medium_index = 1.33; })],
  ["water as a liquid", edit((s) => { (s.environment as Record<string, unknown>).liquid = "water"; })],
  ["water at a given viscosity", edit((s) => { Object.assign(s.environment, { liquid: "water", viscosity: 2e-3 }); })],
  ["other liquid without viscosity", edit((s) => { Object.assign(s.environment, { liquid: "other", medium_index: 1.4 }); })],
  ["unknown liquid", edit((s) => { Object.assign(s.environment, { liquid: "oil" }); })],
  ["viscosity without a liquid", edit((s) => { Object.assign(s.environment, { viscosity: 1e-3 }); })],
  ["liquid at index 1", edit((s) => { Object.assign(s.environment, { liquid: "water", medium_index: 1 }); })],
  ["glycerol as a liquid", edit((s) => { (s.environment as Record<string, unknown>).liquid = "glycerol"; })],
  ["other liquid with a density", edit((s) => { Object.assign(s.environment, { liquid: "other", viscosity: 5e-3, medium_index: 1.4, liquid_density: 1100 }); })],
  ["liquid density without a liquid", edit((s) => { Object.assign(s.environment, { liquid_density: 1000 }); })],
  ["negative liquid density", edit((s) => { Object.assign(s.environment, { liquid: "water", liquid_density: -1 }); })],
  ["no liquid, said so", edit((s) => { Object.assign(s.environment, { liquid: null, viscosity: null }); })],
  ["10 um sphere refused", edit((s) => (s.particle.radius = 10e-6))],
  ["1 mm sphere refused", edit((s) => (s.particle.radius = 1e-3))],
  ["large sphere, ka at the shorter of two wavelengths", edit((s) => { s.particle.radius = 4e-6; s.trap.fields.push({ ...beam, id: "b2", wavelength: 3e-6 }); })],
  ["large sphere in a Paul trap alone", edit((s) => { s.particle.radius = 50e-6; s.particle.charge = 1e4; s.trap.fields = [paul]; })],
  // a cavity driven by coherent scattering (#120)
  ["cavity", edit((s) => { s.trap.fields[0].id = "tw"; s.trap.fields.push(cavity); })],
  ["cavity by linewidth", edit((s) => { s.trap.fields[0].id = "tw"; s.trap.fields.push({ ...cavity, finesse: undefined, linewidth: 2e5, phase: 0, direction: [0, 1, 0] }); })],
  ["cavity both widths", edit((s) => { s.trap.fields[0].id = "tw"; s.trap.fields.push({ ...cavity, linewidth: 2e5 }); })],
  ["cavity no width", edit((s) => { s.trap.fields[0].id = "tw"; s.trap.fields.push({ ...cavity, finesse: null }); })],
  ["cavity no beam", edit((s) => s.trap.fields.push(cavity))],
  ["cavity driven by gravity", edit((s) => s.trap.fields.push({ kind: "gravity", id: "tw" }, cavity))],
  ["cavity wide waist", edit((s) => { s.trap.fields[0].id = "tw"; s.trap.fields.push({ ...cavity, waist: 0.02 }); })],
  ["cavity no detuning", edit((s) => { s.trap.fields[0].id = "tw"; s.trap.fields.push({ ...cavity, detuning: undefined }); })],
  ["cavity finesse below 1", edit((s) => { s.trap.fields[0].id = "tw"; s.trap.fields.push({ ...cavity, finesse: 0.5 }); })],
  ["twelve fields", edit((s) => { s.trap.fields = Array.from({ length: 12 }, () => ({ kind: "gravity" })); })],
  ["thirteen fields", edit((s) => { s.trap.fields = Array.from({ length: 13 }, () => ({ kind: "gravity" })); })],
];

const CODE = `
import json, sys
sys.path.insert(0, 'src')
from levtrap.setup import parse, size_warnings, SetupError
out = []
for case in json.load(sys.stdin):
    try:
        s = parse(case)
        out.append(dict(ok=True, setup=s, warnings=size_warnings(s)))
    except SetupError as e:
        out.append(dict(ok=False, path=e.path, message=e.message))
print(json.dumps(out))
`;

function inTs(input: unknown) {
  try {
    const setup = validateSetup(input);
    return { ok: true, setup, warnings: sizeWarnings(setup) };
  } catch (e) {
    assert.ok(e instanceof SetupError, String(e));
    return { ok: false, path: e.path, message: e.detail };
  }
}

test("validateSetup agrees with levtrap.setup.parse", () => {
  const py = JSON.parse(
    execFileSync(process.env.PYTHON ?? "python3", ["-c", CODE], { cwd: repo, input: JSON.stringify(CASES.map((c) => c[1])), encoding: "utf8" }),
  );
  CASES.forEach(([name, input], i) => {
    const ts = inTs(input);
    const want = py[i];
    if (name === "bad json") {
      // the JSON parsers word their messages differently; the path and the start agree
      assert.equal(ts.ok, false, name);
      assert.equal(want.ok, false, name);
      assert.equal(ts.path, want.path, name);
      assert.match(ts.message!, /^not valid JSON/, name);
      return;
    }
    // undefined values (a deleted key in JS) are absent in Python's copy
    assert.deepEqual(JSON.parse(JSON.stringify(ts)), want, name);
  });
});

test("the shared fixture is valid and normalises to itself", () => {
  const once = validateSetup(fixture);
  assert.deepEqual(validateSetup(once), once);
});

test("a particle large next to the light warns, and one far larger is refused (#122)", () => {
  const at = (radius: number) => edit((s) => (s.particle.radius = radius));
  // 1064 nm in vacuum: ka = 2π a / λ
  assert.deepEqual(sizeWarnings(validateSetup(at(1e-6))), []);
  assert.equal(sizeParameter(validateSetup(at(1e-6))).toFixed(3), ((2 * Math.PI * 1e-6) / 1.064e-6).toFixed(3));
  const [warning] = sizeWarnings(validateSetup(at(3e-6)));
  assert.match(warning, /^particle\.radius: .*ka about 18\b.*checked up to ka = 12/);
  assert.throws(() => validateSetup(at(10e-6)), (e: SetupError) => e.path === "particle.radius" && /ka is about 59\b.*at most 40/.test(e.detail));
  assert.throws(() => validateSetup(at(1e-3)), /ka is about 5905\b/);
  assert.throws(
    () => validateSetup(edit((s) => (s.trap.fields = Array.from({ length: MAX_FIELDS + 1 }, () => ({ kind: "gravity" }))))),
    /trap\.fields: has 13 fields; levtrap takes at most 12/,
  );
  assert.ok(KA_TESTED < KA_MAX);
});
