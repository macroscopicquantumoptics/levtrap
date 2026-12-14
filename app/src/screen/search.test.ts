import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RECORDED } from "./recorded.ts";
import { PRESETS } from "./presets.ts";
import { normalise, search, searchEntries, suggestions } from "./search.ts";

const tweezer = PRESETS.find((p) => p.id === "tweezer")!;
const entries = searchEntries(tweezer.setup, RECORDED.tweezer!);
const first = (q: string) => search(entries, q)[0]?.id;

test("a word finds its input, by name, synonym or misspelling (#141)", () => {
  assert.match(first("power")!, /^input:field0:power$|:power$/);
  assert.match(first("radius")!, /^input:particle:radius$/);
  assert.match(first("size")!, /:radius$/);
  assert.match(first("presure")!, /:pressure$/);
  assert.match(first("wavelenght")!, /:wavelength$/);
});

test("words find outputs, plots and actions", () => {
  assert.equal(first("trap depth"), "output:depth");
  assert.match(first("frequency")!, /^output:freq-/);
  assert.equal(first("stability diagram"), "plot:stability");
  assert.equal(first("csv"), "action:csv");
  assert.equal(first("calibrate"), "action:mytrap");
  assert.equal(first("quiz"), "action:learn");
  assert.deepEqual(search(entries, "zzzqqq"), []);
});

test("Greek letters and accents are searched by name", () => {
  assert.equal(normalise("Γ/Ω  κ"), "gamma/omega kappa");
  assert.equal(normalise("Débye"), "debye");
});

test("every input it points at is a field the inspector draws", () => {
  const inspector = readFileSync(new URL("./Inspector.tsx", import.meta.url), "utf8");
  const drawn = new Set([...inspector.matchAll(/id=\{`\$\{prefix\}-([A-Za-z0-9_]+)`\}/g)].map((m) => m[1]));
  for (const p of PRESETS)
    for (const e of searchEntries(p.setup, RECORDED[p.id] ?? null).filter((e) => e.kind === "input")) {
      const field = e.id.split(":").at(-1)!;
      assert.ok(drawn.has(field), `${p.id}: ${e.id} is not drawn`);
    }
});

test("liquid results are found as corner frequency or stiffness, not trap frequency", () => {
  const water = PRESETS.find((p) => p.id === "water-bead")!;
  const liquid = searchEntries(water.setup, RECORDED["water-bead"]!);
  assert.match(search(liquid, "corner frequency")[0].id, /^output:corner-/);
  assert.match(search(liquid, "stiffness")[0].id, /^output:corner-/);
  assert.ok(!liquid.some((e) => e.id.startsWith("output:freq-")));
});

test("before anything is typed it lists the five main results, then three plots (#219)", () => {
  const ids = suggestions(entries).map((e) => e.id);
  assert.deepEqual(ids, ["output:freq-x", "output:freq-y", "output:freq-z", "output:depth", "output:verdict", "plot:forces", "plot:potential", "plot:sweep"]);
});

test("the particle's temperature is found by the words a newcomer uses (#219)", () => {
  const hot = searchEntries(tweezer.setup, RECORDED.tweezer!);
  const temperature = hot.find((e) => e.id === "output:more-temperature");
  assert.ok(temperature, "the tweezer preset shows the particle's temperature among its numbers");
  for (const q of ["internal temperature", "how hot", "bead temperature", "melting", "overheating"]) assert.equal(first(q), "output:more-temperature", q);
});

test("the start window's questions are found from the editor too, and open their own window (#218)", () => {
  const entries = searchEntries(PRESETS[0].setup, null);
  const top = (q: string) => search(entries, q)[0];
  assert.equal(top("which is better").go.ask, "compare");
  assert.equal(top("1064 or 1550").go.ask, "compare");
  assert.equal(top("will my particle be held").go.ask, "held");
  // the presets are already an action of their own
  assert.ok(!entries.some((e) => e.go.ask === "paper"));
});
