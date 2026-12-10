// Load the levtrap wheel in Pyodide (Node runner), reproduce the OTT
// testExamples.m axial-equilibrium benchmark, and time solve() on two of
// the app's setups and the asphere, and the field volume.
//   node scripts/pyodide_check.mjs dist/levtrap-*.whl [--json timings.json] [--timings-only]
// With --json it also times every preset from empty caches beside a fixed
// workload (scripts/calibration.py), for scripts/timing_gate.py (#165), and
// fails when the wheel outgrows its budget. --timings-only times the presets
// and nothing else, and skips one the wheel cannot solve: CI times the base
// commit's wheel with it, on the same machine, to compare (#165).
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { loadPyodide } from "pyodide";

const wheelPath = process.argv[2];
const jsonAt = process.argv.indexOf("--json");
const jsonPath = jsonAt > 0 ? process.argv[jsonAt + 1] : null;
const timingsOnly = process.argv.includes("--timings-only");
/** The wheel is all the browser downloads of levtrap's own (Pyodide and numpy come from the CDN): 187 KB at #165. */
const WHEEL_BUDGET = 400 * 1024;
const t0 = performance.now();
const py = await loadPyodide();
await py.loadPackage(["numpy", "micropip"]);
const name = basename(wheelPath);
py.FS.writeFile(`/tmp/${name}`, readFileSync(wheelPath));
await py.pyimport("micropip").install(`emfs:/tmp/${name}`, { deps: false });
console.log(`Pyodide ${py.version} + numpy + levtrap loaded in ${((performance.now() - t0) / 1000).toFixed(1)} s`);

const fail = [];
const solveJson = py.pyimport("levtrap.solve").solve_json;
if (!timingsOnly) {
const api = py.pyimport("levtrap.api");
const b = JSON.parse(api.benchmark());
console.log("benchmark", b);
if (Math.abs(b.z - b.expected.z) > 1e-9) fail.push(`z ${b.z} vs ${b.expected.z}`);
if (Math.abs(b.x - b.expected.x) > 1e-9) fail.push(`x ${b.x} vs ${b.expected.x}`);
if (Math.abs(b.kz / b.expected.kz - 1) > 0.01) fail.push(`kz ${b.kz} vs ${b.expected.kz}`);
if (Math.abs(b.kx / b.expected.kx - 1) > 0.01) fail.push(`kx ${b.kx} vs ${b.expected.kx}`);

// the app's presets go through solve(), as the app's worker calls it
const setups = {
  tweezer: { version: 1, particle: { radius: 100e-9, material: "SiO2" }, environment: { pressure: 1e-4 },
             trap: { fields: [{ kind: "beam", id: "beam1", wavelength: 1.064e-6, power: 0.2, focus: { kind: "lens", NA: 0.8 } }] } },
  hybrid: { version: 1, particle: { radius: 100e-9, material: "SiO2", charge: 300 },
            trap: { fields: [{ kind: "beam", id: "beam1", wavelength: 1.064e-6, power: 0.2, focus: { kind: "lens", NA: 0.8 } },
                             { kind: "paul", geometry: "linear", rf_voltage: 300, rf_frequency: 5e3, r0: 1e-3, z0: 2e-3 },
                             { kind: "gravity" }] } },
};
for (const [key, setup] of Object.entries(setups)) {
  for (const pass of ["cold", "warm"]) {
    const t = performance.now();
    const out = JSON.parse(solveJson(JSON.stringify(setup), "[]"));
    const dt = (performance.now() - t) / 1000;
    if (!out.ok) { fail.push(`${key}: ${out.error}`); break; }
    console.log(`${key} (${pass} beam cache): ${dt.toFixed(2)} s`, `stable=${out.result.stable} equilibrium=${JSON.stringify(out.result.equilibrium)}`);
  }
}
{
  const t = performance.now();
  const req = { setup: setups.tweezer, options: { scan: { z_range: 2.5e-6, x_range: 1.2e-6 } } };
  const v = JSON.parse(api.field3d(JSON.stringify(req), "{}"));
  console.log(`field map volume (${v.dims.join("x")}): ${((performance.now() - t) / 1000).toFixed(2)} s`);
}
{
  const setup = { version: 1, particle: { radius: 100e-9, n: 1.444, k: 0, density: 2200 },
                  trap: { fields: [{ kind: "beam", wavelength: 1.55e-6, power: 0.5,
                                     focus: { kind: "asphere", beam_diameter: 2.5e-3, tilt_deg: [0, 0.5] } }] } };
  const t = performance.now();
  const out = JSON.parse(solveJson(JSON.stringify(setup), "[]"));
  if (!out.ok) fail.push(`asphere: ${out.error}`);
  else console.log(`asphere (0.5 deg, cold): ${((performance.now() - t) / 1000).toFixed(2)} s, stable=${out.result.stable}`);
}
{
  const size = statSync(wheelPath).size;
  console.log(`wheel: ${(size / 1024).toFixed(0)} KB (budget ${WHEEL_BUDGET / 1024} KB)`);
  if (size > WHEEL_BUDGET) fail.push(`the wheel is ${(size / 1024).toFixed(0)} KB, over its ${WHEEL_BUDGET / 1024} KB budget`);
}
}
if (jsonPath) {
  // the presets from empty caches, as a fresh page's first solve, the fastest of three (as scripts/timings.py)
  const root = new URL("../", import.meta.url);
  const cases = JSON.parse(readFileSync(new URL("tests/fixtures/solve_regression.json", root), "utf8")).cases;
  py.runPython(readFileSync(new URL("scripts/calibration.py", root), "utf8"));
  const calibration = py.globals.get("calibration_seconds")();
  py.runPython(`
import importlib
from levtrap.bsc import clear_caches
def fresh():
    clear_caches()
    for name, caches in (("levtrap.beams", ("_BEAM_CACHE",)), ("levtrap.focusing", ("_LENS_BEAMS", "_MIRROR_BEAMS"))):
        try:
            module = importlib.import_module(name)
        except ImportError:
            continue
        for cache in caches:
            getattr(module, cache, {}).clear()
`);
  const fresh = py.globals.get("fresh");
  const times = {};
  for (const c of cases.filter((c) => c.name.startsWith("preset "))) {
    let best = Infinity;
    for (let i = 0; i < 3; i++) {
      fresh();
      const t = performance.now();
      const out = JSON.parse(solveJson(JSON.stringify(c.setup), "[]"));
      best = Math.min(best, (performance.now() - t) / 1000);
      if (!out.ok) {
        if (timingsOnly) { console.log(`${c.name}: skipped: ${out.error}`); best = NaN; break; }
        fail.push(`${c.name}: ${out.error}`);
      }
    }
    if (Number.isNaN(best)) continue;
    times[c.name.slice("preset ".length)] = best;
    console.log(`${c.name}: ${best.toFixed(2)} s`);
  }
  writeFileSync(jsonPath, JSON.stringify({ runtime: "pyodide", machine: `node ${process.version}, Pyodide ${py.version}`,
    commit: (process.env.TIMINGS_COMMIT ?? process.env.GITHUB_SHA)?.slice(0, 7) ?? "local", calibration, times }, null, 1) + "\n");
  console.log(`wrote ${jsonPath}`);
}
if (fail.length) { console.error("FAILED:", fail); process.exit(1); }
console.log("OK: Pyodide reproduces the OTT benchmark");
