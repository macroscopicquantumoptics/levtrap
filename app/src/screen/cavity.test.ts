/**
 * The cavity field on the screen (#120): adding and removing it, its part,
 * and every number of an engine result with a cavity explained and exported.
 * Needs python3 with levtrap importable (as in CI).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { DEFAULT_SETUP } from "../engine/setup.ts";
import type { CavityField, SolveResponse } from "../engine/types.ts";
import { validateSetup } from "../engine/validate.ts";
import { shownFrequency } from "./answer.ts";
import { explainFrequency, secondaryNumbers } from "./explain.ts";
import { resultRows } from "./files/results.ts";
import { FORMULAS } from "./formulas.ts";
import { describeWarning } from "./warnings.ts";
import { addCavity, cavityLinewidth, cavityPlace, partsOf, removeField } from "./model.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const setup = addCavity(DEFAULT_SETUP);
const cavity = setup.trap.fields.at(-1) as CavityField;

test("a cavity is added across the first beam and its polarisation, at a node, and validates", () => {
  assert.equal(cavity.kind, "cavity");
  assert.equal(cavity.driven_by, setup.trap.fields[0].id);
  assert.deepEqual(cavity.direction, [0, 1, 0]); // the default beam runs along z, polarised along x
  assert.equal(cavityPlace(cavity), "node");
  assert.ok(Math.abs(cavityLinewidth(cavity) - 299792458 / (2 * 1.07e-2) / 73000) < 1e-6);
  validateSetup(setup);
  const part = partsOf(setup).find((p) => p.kind === "cavity")!;
  assert.equal(part.name, "Cavity");
  assert.match(part.summary, /κ\/2π 192 kHz · Δ\/2π −315 kHz · at a node/);
});

test("removing the beam removes the cavity it drives", () => {
  const without = removeField(setup, 0);
  assert.ok(!without.trap.fields.some((f) => f.kind === "cavity"));
  assert.equal(removeField(setup, setup.trap.fields.length - 1).trap.fields.length, setup.trap.fields.length - 1);
});

test("every cavity number of an engine result is explained and exported", () => {
  const code = "import sys\nsys.path.insert(0, 'src')\nfrom levtrap.solve import solve_json\nprint(solve_json(sys.stdin.read()))";
  const response = JSON.parse(execFileSync(process.env.PYTHON ?? "python3", ["-c", code], { cwd: repo, input: JSON.stringify(setup), encoding: "utf8" })) as SolveResponse;
  assert.ok(response.ok, JSON.stringify(response));
  const result = response.result;
  assert.ok(result.cavity);
  const rows = secondaryNumbers(result, setup).filter((s) => s.id.startsWith("cavity-"));
  assert.deepEqual(rows.map((r) => r.id), ["cavity-coupling", "cavity-cooling", "cavity-occupation", "cavity-photons"]);
  for (const row of rows) {
    const e = row.explain();
    assert.ok(e.formula in FORMULAS, e.formula);
    assert.ok(e.model, `${e.title} names its model`);
    assert.doesNotMatch(e.value, /NaN|undefined/);
    for (const input of e.inputs) assert.doesNotMatch(input.value, /NaN|undefined|Infinity/, `${e.title}: ${input.symbol}`);
  }
  // the motion along the cavity (y) is cooled
  const y = result.cavity.modes.find((m) => m.name === "y")!;
  assert.ok(y.coupling! > 1e3 && y.cooling_rate! > 0, JSON.stringify(y));
  const csv = resultRows(result).filter((r) => r.model.startsWith("coherent scattering (dipole)"));
  assert.equal(csv.length, 4 + 5 * 3);
  assert.ok(csv.some((r) => r.quantity === "occupation with the cavity" && r.axis === "y" && typeof r.value === "number"));
  // the modes, the strip, the CSV and Copy as Python carry one frequency: with the cavity's spring at the
  // motion's own frequency (#130)
  const mode = result.modes.find((m) => m.name === "y")!;
  assert.equal(mode.frequency, y.frequency);
  assert.equal(shownFrequency(result, mode), y.frequency);
  assert.ok(y.frequency_shift! < 0, "the red-detuned cavity softens the motion along y");
  const f = explainFrequency(result, setup, result.modes.indexOf(mode));
  assert.equal(f.formula, "cavity-frequency");
  assert.ok(f.formula in FORMULAS && f.model);
  for (const input of f.inputs) assert.doesNotMatch(input.value, /NaN|undefined|Infinity/, input.symbol);
  // the equilibrium explains the cavity's share of the force
  const position = secondaryNumbers(result, setup).find((s) => s.id === "position")!.explain();
  assert.ok(position.inputs.some((i) => i.note.startsWith("cavity")));
});

test("a cavity whose spring repels is named in the verdict (#130)", () => {
  const big = { ...setup, particle: { ...setup.particle, radius: 150e-9 } };
  const code = "import sys\nsys.path.insert(0, 'src')\nfrom levtrap.solve import solve_json\nprint(solve_json(sys.stdin.read()))";
  const response = JSON.parse(execFileSync(process.env.PYTHON ?? "python3", ["-c", code], { cwd: repo, input: JSON.stringify(big), encoding: "utf8" })) as SolveResponse;
  assert.ok(response.ok, JSON.stringify(response));
  assert.equal(response.result.stable, false);
  const w = response.result.warnings.map(describeWarning);
  assert.ok(w.some((d) => d.code === "no-trap-cavity" && d.text === "No stable trap along y: the cavity's spring pushes the particle away."), JSON.stringify(w));
  assert.ok(!w.some((d) => d.code === "no-trap-loose"));
});
