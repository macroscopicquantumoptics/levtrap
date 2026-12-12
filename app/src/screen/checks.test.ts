import { test } from "node:test";
import assert from "node:assert/strict";
import { formatNumber, formatSci, formatSI, siParts } from "../lib/format.ts";
import { REPORT } from "../validation/report.ts";
import { checksModel, checkTag, labValue, quantityLabel } from "./checks.ts";
import { PRESETS, presetById } from "./presets.ts";
import { REFERENCES } from "./references.ts";

const model = checksModel(REPORT.papers, REPORT.comparisons, REFERENCES, PRESETS);

test("every compared paper is in the panel once: the two Jain et al. entries are one paper with two spheres (#224)", () => {
  const tested = new Set(REPORT.papers.filter((p) => p.tested).map((p) => p.citation));
  assert.equal(model.papers.length, tested.size);
  const jain = model.papers.find((p) => p.citation.startsWith("Jain"))!;
  assert.equal(jain.spheres.length, 2);
  assert.ok(jain.spheres.every((s) => s.label?.startsWith("Sphere of radius ")));
  assert.equal(model.agree + model.differ, model.papers.length);
  // differences are shown, with why
  const differ = model.papers.filter((p) => !p.agrees);
  assert.ok(differ.length > 0);
  assert.ok(differ.every((p) => p.notes.length > 0), "each difference says why");
});

test("every paper's row count and ✓/✗ come from the report's comparisons", () => {
  for (const p of model.papers) {
    const rows = REPORT.comparisons.filter((c) => p.ids.includes(c.reference));
    assert.equal(p.spheres.flatMap((s) => s.rows).length, rows.length, p.citation);
    assert.equal(p.agrees, rows.every((c) => c.agrees), p.citation);
  }
});

test("every Open this setup loads a preset that names its paper, as its setup or as the one it varies", () => {
  for (const p of model.papers) {
    if (p.preset === null) continue;
    const preset = presetById(p.preset)!;
    assert.ok(preset, p.citation);
    const names = preset.references.some((r) => p.ids.includes(r.id)) || (preset.after != null && p.ids.includes(preset.after.id));
    assert.ok(names, `${p.preset} does not name ${p.citation}`);
  }
  // the Illetschek paper is the WS2 bottle beam's own setup
  assert.equal(model.papers.find((p) => p.citation.startsWith("Illetschek"))!.preset, "ws2-bottle");
});

test("no number is formatted differently from the strip's or More numbers'", () => {
  for (const c of REPORT.comparisons) {
    for (const v of [c.paper, c.levtrap]) {
      const shown = labValue(c.quantity, c.unit, v);
      if (c.unit === "Hz") {
        // the strip's frequency tile: siParts(f, "Hz"), its value then its unit
        const p = siParts(v, "Hz");
        assert.equal(shown, `${p.value} ${p.unit}`);
      } else if (c.quantity === "depth.kT") assert.equal(shown, `${formatNumber(v, 3)} kBT`);
      else if (c.unit === "m") assert.equal(shown, formatSI(v, "m"));
      else if (c.unit === "1/s") assert.equal(shown, `${formatSci(v, 3)} phonons/s`);
      else assert.equal(shown, formatNumber(v, 3));
    }
  }
  assert.equal(labValue("frequency.x", "Hz", 10_436), "10.4 kHz");
});

test("quantities in words", () => {
  assert.equal(quantityLabel("frequency.x"), "Frequency along x");
  assert.equal(quantityLabel("frequency.y/frequency.x"), "Frequency ratio y / x");
  assert.equal(quantityLabel("depth.kT"), "Depth");
  assert.equal(quantityLabel("equilibrium.z"), "Position along z");
  assert.equal(quantityLabel("reheating.y"), "Heating along y");
});

test("the strip's tag: Differs on the tweezer, Checked on the WS2 bottle beam, none where nothing is compared", () => {
  assert.equal(checkTag(presetById("tweezer"), REPORT.papers)?.text, "Differs");
  assert.equal(checkTag(presetById("ws2-bottle"), REPORT.papers)?.text, "Checked");
  assert.equal(checkTag(presetById("paul-linear"), REPORT.papers), null);
  // a variation of a checked paper's setup: its own numbers are not compared
  assert.equal(checkTag(presetById("ws2-counter-bottle"), REPORT.papers), null);
  assert.equal(checkTag(undefined, REPORT.papers), null);
  assert.match(checkTag(presetById("ws2-bottle"), REPORT.papers)!.title, /whose numbers levtrap reproduces/);
});
