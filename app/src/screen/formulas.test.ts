import assert from "node:assert/strict";
import { test } from "node:test";
import katex from "katex";
import { firstSentence } from "./answer.ts";
import { DEPTH_MEANING, explainDepth, explainFrequency, frequencyMeaning, secondaryNumbers, type Explanation } from "./explain.ts";
import { FORMULAS, type FormulaId } from "./formulas.ts";
import { NOT_PLAIN } from "./plainWords.ts";
import { PRESETS } from "./presets.ts";
import { ASPHERE_RESULT, ASPHERE_SETUP } from "./asphere.fixture.ts";
import { MIRROR_RESULT, MIRROR_SETUP } from "./mirror.fixture.ts";
import { RECORDED } from "./recorded.ts";

const typeset = (tex: string, displayMode = true) => katex.renderToString(tex, { throwOnError: true, strict: "error", displayMode, output: "htmlAndMathml" });

/** Every explanation of every recorded preset. */
function allExplanations(): { preset: string; e: Explanation }[] {
  const out: { preset: string; e: Explanation }[] = [];
  for (const preset of PRESETS) {
    const result = RECORDED[preset.id];
    if (!result) continue;
    const add = (e: Explanation) => out.push({ preset: preset.id, e });
    result.modes.forEach((_, i) => add(explainFrequency(result, preset.setup, i)));
    add(explainDepth(result, preset.setup));
    secondaryNumbers(result, preset.setup).forEach((s) => add(s.explain()));
  }
  // and a beam focused by a real lens (E1), as the engine computes it
  secondaryNumbers(ASPHERE_RESULT, ASPHERE_SETUP).forEach((s) => out.push({ preset: "asphere", e: s.explain() }));
  // and by a parabolic mirror (E3)
  secondaryNumbers(MIRROR_RESULT, MIRROR_SETUP).forEach((s) => out.push({ preset: "mirror", e: s.explain() }));
  return out;
}

test("every explanation opens with one plain sentence of meaning, before the formula (#113)", () => {
  const all = allExplanations();
  const titles = new Set<string>();
  for (const { preset, e } of all) {
    const where = `${preset}: ${e.title}`;
    titles.add(e.title.replace(/ \(.*\)$/, ""));
    assert.ok(e.meaning, `${where}: has a first sentence`);
    // one sentence: a capital at the start, a full stop at the end, and no second sentence
    assert.match(e.meaning, /^[A-Z].*\.$/u, where);
    assert.deepEqual(firstSentence(e.meaning), [e.meaning, ""], `${where}: one sentence`);
    assert.ok(e.meaning.length <= 200, `${where}: short`);
    // plain words: no TeX, no symbols, no formula and no jargon
    assert.doesNotMatch(e.meaning, NOT_PLAIN, where);
    assert.notEqual(e.meaning, e.title);
  }
  // every kind of explanation the popovers show is in the list
  for (const title of ["Trap frequency along x", "Trap depth", "Equilibrium position", "Stiffness", "Motion with the curl and the gas damping", "Mass", "Mathieu q", "Mathieu a", "Micromotion amplitude", "Scattered power", "Scattered power by multipole", "Absorbed power", "Focus moved by the lens", "Light clipped by the lens", "Trap axis tilted", "Light reflected to the focus", "Rim angle", "Gas damping", "Heating of the motion", "Photon recoil per radian of swing", "Recoil-limited below"]) {
    assert.ok(titles.has(title), `${title} is checked`);
  }
});

// the strip passes the same sentences as the hover text of f_x, f_y, f_z and Depth; that the strip shows them is checked in e2e (newcomers.spec.ts)
test("the frequency and depth explanations open with the sentences the strip uses as hover text (#113)", () => {
  for (const preset of PRESETS) {
    const result = RECORDED[preset.id];
    if (!result) continue;
    result.modes.forEach((m, i) => assert.equal(explainFrequency(result, preset.setup, i).meaning, frequencyMeaning(m.name)));
    assert.equal(explainDepth(result, preset.setup).meaning, DEPTH_MEANING);
  }
  assert.equal(frequencyMeaning("x"), "How many times a second the particle swings back and forth along x.");
  // a mode the engine cannot name by an axis (mode1, mode2, mode3) is not named in the sentence
  assert.equal(frequencyMeaning("mode1"), "How many times a second the particle swings back and forth along one of its three directions of swing.");
  assert.doesNotMatch(frequencyMeaning("mode2"), /mode/);
  assert.doesNotMatch(frequencyMeaning("mode2"), NOT_PLAIN);
});

test("every formula in the sheet typesets, without a KaTeX warning", () => {
  for (const [id, f] of Object.entries(FORMULAS)) {
    const html = typeset(f.tex);
    assert.match(html, /class="katex-display"/, id);
    assert.match(html, /<math/, `${id}: carries MathML for screen readers`);
    assert.ok(f.text.length > 0, `${id}: has a plain-text form`);
  }
});

test("every input symbol of every explanation typesets inline", () => {
  const symbols = new Set(allExplanations().flatMap(({ e }) => e.inputs.map((i) => i.symbol)));
  assert.ok(symbols.size > 20);
  for (const s of symbols) assert.doesNotThrow(() => typeset(s, false), s);
});

test("every formula is used by some explanation, and every explanation names one in the sheet", () => {
  const used = new Set<FormulaId>();
  for (const { preset, e } of allExplanations()) {
    assert.ok(e.formula in FORMULAS, `${preset}: ${e.title}`);
    used.add(e.formula);
  }
  // the exact-Mathieu frequency is used only when q is large; none of the presets is. No preset has a
  // cavity (#120): cavity.test.ts explains an engine result with one
  const unused = Object.keys(FORMULAS).filter((id) => !used.has(id as FormulaId));
  assert.deepEqual(unused, ["paul-exact", "cavity-coupling", "cavity-cooling", "cavity-occupation", "cavity-frequency", "cavity-photons"]);
});
