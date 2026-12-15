import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeamField, Pattern, Setup } from "../../engine/types.ts";
import { addField, canonical, newPaulTrap, withField, withParticle } from "../model.ts";
import { PRESETS } from "../presets.ts";
import { RECORDED } from "../recorded.ts";
import type { Provenance } from "../../lib/version.ts";
import { pythonLiteral, pythonSnippet } from "./python.ts";
import { resultRows, resultsCsv, resultsJson, withPattern, type Row } from "./results.ts";
import LZString from "lz-string";
import { filledDefaults, headline, headlineChanges, linkChangeText, linkFragment, readLinkFragment, readSetupText, roundNumber, setupFileText, shareUrl } from "./setupText.ts";

/** a preset's numbers, as recorded with the package version of the time (npm run record) */
const RECORDING: Provenance = { engine: RECORDED.tweezer!.engine, computed: null, recorded: true };
const COMPUTED: Provenance = { engine: "0.1.0+c48e3c4", computed: "2026-12-01T09:30:00.000Z", recorded: false };

/** Every preset, and each edited a little: what people save and share. */
function setups(): Setup[] {
  const out: Setup[] = [];
  for (const p of PRESETS) {
    out.push(p.setup);
    out.push(withParticle(p.setup, { radius: 1.234567e-7, material: null, n: 1.5, k: 0.001, density: 1900 }));
  }
  const t = PRESETS[0].setup;
  out.push(withField<BeamField>(t, 0, { power: 0.123456789, direction: [0, 0.6, 0.8], polarisation: [[0.6, 0], [0, 0.8]] }));
  out.push(addField(withParticle(t, { charge: 30 }), newPaulTrap("linear")));
  return out;
}

test("save, then open: the identical setup", () => {
  for (const s of setups()) {
    const opened = readSetupText(setupFileText(s));
    assert.ok(opened.ok);
    if (opened.ok) {
      assert.deepEqual(opened.setup, s);
      assert.equal(canonical(opened.setup), canonical(s));
    }
  }
});

test("share, then load the link: the identical setup", () => {
  for (const s of setups()) {
    const back = readLinkFragment(linkFragment(s));
    assert.ok(back?.ok);
    if (back?.ok) assert.deepEqual(back.setup, s);
  }
  // a preset's link is short enough to paste anywhere, with the defaults it was made with (#161)
  assert.ok(linkFragment(PRESETS[0].setup).length < 800, String(linkFragment(PRESETS[0].setup).length));
});

test("a link keeps the defaults it was made with, its build and its numbers (#161)", () => {
  const s = PRESETS[0].setup;
  const filled = filledDefaults(s);
  assert.ok(filled.length > 5, "the preset leaves some keys to the defaults");
  // a later build with another default: the link's own value is written in
  const [path, value] = filled.find(([p]) => p.join(".") === "environment.gas") ?? filled[0];
  const payload = JSON.parse(LZString.decompressFromEncodedURIComponent(linkFragment(s).slice("#setup=".length))!);
  payload.defaults = payload.defaults.map(([p, v]: [unknown[], unknown]) => [p, JSON.stringify(p) === JSON.stringify(path) ? (v === "N2" ? "He" : v) : v]);
  const changed = readLinkFragment(`#setup=${LZString.compressToEncodedURIComponent(JSON.stringify(payload))}`);
  assert.ok(changed?.ok);
  if (changed?.ok && value === "N2") assert.equal(changed.setup.environment?.gas, "He");
  // an old link (the setup alone) still opens
  const old = readLinkFragment(`#setup=${LZString.compressToEncodedURIComponent(JSON.stringify(s))}`);
  assert.ok(old?.ok && !old.stamp);
  // the stamp: build and headline numbers
  const r = RECORDED.tweezer!;
  const url = shareUrl(s, "https://example.org/levtrap/", { made: "0.1.0+619f226", check: headline(r) });
  const back = readLinkFragment(new URL(url).hash);
  assert.ok(back?.ok);
  if (!back?.ok) return;
  assert.equal(back.stamp?.made, "0.1.0+619f226");
  assert.deepEqual(back.stamp?.check, headline(r));
  assert.deepEqual(headlineChanges(back.stamp!.check!, r), []);
  // a build whose frequency moved says so in words
  const moved = { ...r, modes: r.modes.map((m, i) => (i === 0 ? { ...m, frequency: m.frequency! * 1.02 } : m)) };
  const changes = headlineChanges(back.stamp!.check!, moved);
  assert.equal(changes.length, 1);
  assert.match(linkChangeText(back.stamp!, changes), /made with levtrap 0\.1\.0\+619f226\. With this version f_x is 232(\.\d)? kHz instead of 227\.5 kHz/);
  // and when the verdict flips
  assert.equal(headlineChanges(back.stamp!.check!, { ...r, stable: false })[0].what, "the verdict");
});

test("a setup file names the build that wrote it; the engine ignores it (#161)", () => {
  const text = setupFileText(PRESETS[0].setup, "0.1.0+619f226");
  assert.match(text, /^\{\n  "made_with": "levtrap 0\.1\.0\+619f226",/);
  const opened = readSetupText(text);
  assert.ok(opened.ok);
  // saved again on another build: its own name, not the old one
  if (opened.ok) assert.match(setupFileText(opened.setup, "0.2.0+abc"), /"made_with": "levtrap 0\.2\.0\+abc"/);
});

test("a link and a file carry no float noise: 129.8 mW is stored as 0.1298 (#81)", () => {
  const noisy = withField<BeamField>(PRESETS[0].setup, 0, { power: 129.8 * 1e-3 });
  assert.equal((noisy.trap.fields[0] as BeamField).power, 0.12980000000000003);
  const back = readLinkFragment(linkFragment(noisy));
  assert.ok(back?.ok);
  if (back?.ok) assert.equal((back.setup.trap.fields[0] as BeamField).power, 0.1298);
  assert.match(setupFileText(noisy), /"power": 0\.1298,/);
  // only noise goes: a number with more than twelve real digits is kept, as are integers
  assert.equal(roundNumber(Math.PI), Math.PI);
  assert.equal(roundNumber(1.23456789012345e-7), 1.23456789012345e-7);
  assert.equal(roundNumber(0.1 + 0.2), 0.3);
  assert.equal(roundNumber(1.55e-6 * 1e9 * 1e-9), 1.55e-6);
  assert.equal(roundNumber(123456789012345), 123456789012345);
  assert.equal(roundNumber(-0.30000000000000004), -0.3);
});

test("the link replaces the query's preset and any fragment", () => {
  const url = shareUrl(PRESETS[0].setup, "https://example.org/levtrap/next/?preset=paul-ring&backend=local#old");
  assert.match(url, /^https:\/\/example\.org\/levtrap\/next\/\?backend=local#setup=/);
});

test("what cannot be opened says why", () => {
  assert.deepEqual(readSetupText("{not json"), { ok: false, reason: "it is not JSON" });
  const bad = setupFileText(withParticle(PRESETS[0].setup, { radius: -1 }));
  assert.deepEqual(readSetupText(bad), { ok: false, reason: "particle.radius must be greater than 0" });
  assert.deepEqual(readLinkFragment("#setup=garbage%%%"), { ok: false, reason: "the link is cut short or damaged" });
  assert.equal(readLinkFragment("#other=1"), null);
  assert.equal(readLinkFragment(""), null);
});

test("results as CSV: one quantity per row, SI units, the model", () => {
  const r = RECORDED.tweezer!;
  const rows = resultRows(r);
  const f = rows.filter((x) => x.quantity === "trap frequency");
  assert.deepEqual(
    f.map((x) => [x.axis, x.value, x.unit]),
    r.modes.map((m) => [m.name, m.frequency, "Hz"]),
  );
  assert.equal(f[0].model, "mie (ok)");
  const csv = resultsCsv(r, COMPUTED).split("\n");
  assert.equal(csv[1], "quantity,axis,value,unit,model");
  assert.equal(csv[3], `trap frequency,x,${r.modes[0].frequency},Hz,mie (ok)`);
  assert.ok(rows.some((x) => x.quantity === "reheating"));
  // the scattered power per multipole (#80), one row each
  const split = rows.filter((x) => x.quantity === "scattered power by multipole");
  assert.deepEqual(
    split.map((x) => x.axis),
    ["ED", "MD", "EQ", "MQ", "EO", "MO", "higher"],
  );
  assert.equal(split[0].value, r.optical!.P_sca_multipoles!.ED);
  const paul = resultRows(RECORDED["paul-linear"]!);
  assert.ok(paul.some((x) => x.quantity === "Mathieu q" && x.axis === "x"));
  assert.ok(!paul.some((x) => x.quantity === "scattered power"));
  const json = JSON.parse(resultsJson(PRESETS[0].setup, r, COMPUTED));
  assert.equal(json.format, "levtrap result");
  assert.deepEqual(json.result.modes, r.modes);
});

test("every results export says which levtrap computed it, and when (#111)", () => {
  const r = RECORDED.tweezer!;
  // computed on the page: the build string and the time, ISO 8601
  assert.equal(resultsCsv(r, COMPUTED).split("\n")[0], "# levtrap 0.1.0+c48e3c4, computed 2026-12-01T09:30:00.000Z");
  const json = JSON.parse(resultsJson(PRESETS[0].setup, r, COMPUTED));
  assert.equal(json.result.engine, "0.1.0+c48e3c4");
  assert.equal(json.result.computed, "2026-12-01T09:30:00.000Z");
  assert.ok(!Number.isNaN(Date.parse(json.result.computed)));
  assert.equal(json.result.recorded, undefined);
  assert.ok("levtrap" in json);
  // recorded with a preset: said so, its version, and no time made up
  assert.equal(resultsCsv(r, RECORDING).split("\n")[0], `# levtrap ${r.engine}, recorded with the preset (the time of the recording is not kept)`);
  const recorded = JSON.parse(resultsJson(PRESETS[0].setup, r, RECORDING));
  assert.equal(recorded.result.engine, r.engine);
  assert.equal(recorded.result.recorded, true);
  assert.equal(recorded.result.computed, undefined);
});

test("results as CSV: the motion with the curl (#101)", () => {
  const r = RECORDED["ws2-bottle"]!;
  const d = r.dynamics!;
  assert.ok(d.unstable && d.pressure_threshold != null);
  const rows = resultRows(r);
  const one = (q: string, axis = "") => rows.find((x) => x.quantity === q && x.axis === axis);
  assert.equal(one("stable")!.value, "true");
  assert.equal(one("spirals out at this pressure")!.value, "true");
  assert.equal(one("spirals out below")!.value, d.pressure_threshold);
  assert.equal(one("spirals out below")!.unit, "Pa");
  assert.equal(one("damping needed")!.value, d.damping_needed);
  assert.deepEqual(
    rows.filter((x) => x.quantity === "growth rate").map((x) => [x.axis, x.value, x.unit]),
    r.modes.map((m, i) => [m.name, d.growth_rate[i], "1/s"]),
  );
  assert.equal(one("curl of the stiffness", "xy")!.value, d.curl.xy);
  assert.match(one("growth rate", r.modes[0].name)!.model, /linear stability/);
  assert.ok(resultsCsv(r, RECORDING).includes("spirals out at this pressure,,true,,"));
  // a linearly polarised tweezer does not spiral out
  assert.equal(resultRows(RECORDED.tweezer!).find((x) => x.quantity === "spirals out at this pressure")!.value, "false");
});

/** The Radiation tab's numbers, cut down: two NAs, the four directions, and the trapping lens's NA (#75). */
const fractions = { x: [0.1, 0.3], y: [0.1, 0.2], z: [0.2, 0.4] };
const pattern = {
  P_sca: 1.5e-12,
  NA: [0.5, 0.8],
  collection: { forward: [0.1, 0.3], backward: [0.05, 0.2], side_x: [0.02, 0.1], side_y: [0.03, 0.12] },
  information_efficiency: { forward: fractions, backward: fractions, side_x: fractions, side_y: fractions },
  trap_NA: 0.8,
  at_trap_NA: {
    forward: { collection: 0.3, information: { x: 0.3, y: 0.2, z: 0.4 } },
    backward: { collection: 0.2, information: { x: 0.3, y: 0.2, z: 0.4 } },
  },
} as unknown as Pattern;

test("the results export carries the radiation pattern once it has been computed (#75)", () => {
  const r = RECORDED.tweezer!;
  // the main answer is solved without the pattern: nothing to add until the Radiation tab has it
  assert.equal(r.pattern, undefined);
  assert.equal(withPattern(r, null), r);
  assert.equal(withPattern(null, pattern), null);
  assert.ok(!resultRows(r).some((x) => x.quantity.includes("collected")));
  const both = withPattern(r, pattern)!;
  assert.equal(both.pattern, pattern);
  assert.deepEqual(both.modes, r.modes);
  // JSON: the whole block, as the engine returned it
  assert.deepEqual(JSON.parse(resultsJson(PRESETS[0].setup, both, COMPUTED)).result.pattern, JSON.parse(JSON.stringify(pattern)));
  // CSV: every direction at every NA, forward + backward, and the trapping lens's NA
  const rows = resultRows(both);
  const row = (quantity: string, axis = "") => rows.find((x) => x.quantity === quantity && x.axis === axis)?.value;
  const close = (a: Row["value"] | undefined, b: number) => assert.ok(typeof a === "number" && Math.abs(a - b) < 1e-12, `${a} != ${b}`);
  assert.equal(row("scattered power (pattern)"), 1.5e-12);
  assert.equal(row("light collected by forward lens (+z) at NA 0.8"), 0.3);
  assert.equal(row("light collected by side lens (+y) at NA 0.5"), 0.03);
  close(row("light collected by forward + backward lenses at NA 0.8"), 0.5);
  assert.equal(row("position information collected by backward lens (-z) at NA 0.5", "z"), 0.2);
  assert.equal(row("light collected by backward lens (-z) at the trapping lens's NA 0.8"), 0.2);
  close(row("position information collected by forward + backward lenses at the trapping lens's NA 0.8", "x"), 0.6);
  assert.ok(!rows.some((x) => x.quantity.includes("side lens (+x) at the trapping lens")));
  // no commas in the quantity: each row reads as five plain fields
  assert.ok(rows.every((x) => !x.quantity.includes(",")));
});

test("a setup as a Python literal", () => {
  assert.equal(pythonLiteral({ a: true, b: null, c: [1, 2, 3], d: "x" }), '{\n    "a": True,\n    "b": None,\n    "c": [1, 2, 3],\n    "d": "x",\n}');
  assert.equal(pythonLiteral([[0.6, 0], [0, 0.8]]), "[\n    [0.6, 0],\n    [0, 0.8],\n]");
  assert.equal(pythonLiteral([1.064e-6, 1e-4, 0.2, 2.5e6]), "[1.064e-6, 1e-4, 0.2, 2.5e+6]");
  // no float noise from a unit conversion (#130): 150 nm, 0.1 + 0.2
  assert.equal(pythonLiteral([150 * 1e-9, 0.1 + 0.2, 1 / 3]), "[1.5e-7, 0.3, 0.333333333333]");
  const code = pythonSnippet(PRESETS[0].setup, "Optical tweezer", { version: "0.1.0+c48e3c4", commit: "c48e3c4".padEnd(40, "0") });
  assert.match(code, /^# Optical tweezer: /);
  // the commit the page runs (a build between releases is not on PyPI), which gives the same numbers (#111)
  assert.ok(code.includes(`# pip install "git+https://github.com/macroscopicquantumoptics/levtrap@${"c48e3c4".padEnd(40, "0")}"\n`));
  assert.ok(code.includes("(levtrap 0.1.0+c48e3c4)"));
  assert.doesNotMatch(code, /pip install levtrap/);
  // a development build without a commit installs main, and says so
  const dev = pythonSnippet(PRESETS[0].setup, "Optical tweezer", { version: "", commit: "" });
  assert.ok(dev.includes('# pip install "git+https://github.com/macroscopicquantumoptics/levtrap@main"'));
  assert.match(dev, /without a commit/);
  assert.match(code, /from levtrap\.solve import solve/);
  assert.doesNotMatch(code, /\b(true|false|null)\b/);
});

test("in water the results carry the stiffness in pN/nm and the corner frequency, and no gas number (#144)", () => {
  const rows = resultRows(RECORDED["water-bead"]!);
  const names = new Set(rows.map((r) => r.quantity));
  for (const q of ["viscosity", "Stokes drag", "corner frequency", "position variance"]) assert.ok(names.has(q), q);
  for (const q of ["gas damping", "reheating", "recoil heating"]) assert.ok(!names.has(q), q);
  assert.ok(![...names].some((q) => q.startsWith("recoil Γ/Ω")));
  assert.equal(rows.find((r) => r.quantity === "stiffness" && r.unit === "pN/nm")?.axis, "x");
});

test("the results CSV carries every input of the setup after the outputs (#143)", () => {
  const r = RECORDED.tweezer!;
  const setup = PRESETS[0].setup;
  const csv = resultsCsv(r, COMPUTED, setup).split("\n");
  assert.ok(csv.includes("input,trap.fields[0].power,0.2,,"));
  assert.ok(csv.includes("input,particle.material,SiO2,,"));
  assert.ok(csv.includes("input,trap.fields[0].mode.indices[1],0,,"));
  // the outputs first, as before
  assert.equal(csv[3], `trap frequency,x,${r.modes[0].frequency},Hz,mie (ok)`);
  assert.ok(csv.findIndex((l) => l.startsWith("input,")) > csv.findIndex((l) => l.startsWith("trap frequency")));
});
