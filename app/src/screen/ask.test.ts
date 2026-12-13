import assert from "node:assert/strict";
import { test } from "node:test";
import type { Result } from "../engine/types.ts";
import { compareAnswer, DEFAULT_FORM, firmAnswer, formProblem, heatingAnswer, heldAnswer, plainCount, QUESTIONS, setupFromForm, sizesAnswer, sizesToTry } from "./ask.ts";
import { PRESETS } from "./presets.ts";
import { RECORDED } from "./recorded.ts";

const tweezer = RECORDED.tweezer!;
const notHeld = { ...tweezer, stable: false } as Result;

test("the default form is the tweezer preset, so its recorded numbers answer it (#140)", () => {
  assert.deepEqual(setupFromForm(DEFAULT_FORM), PRESETS.find((p) => p.id === "tweezer")!.setup);
  assert.equal(QUESTIONS.length, 6);
});

test("counts are written out to three figures", () => {
  assert.equal(plainCount(227_412), "227 000");
  assert.equal(plainCount(386.2), "386");
  assert.equal(plainCount(1_234_567), "1 230 000");
});

test("Will my particle be held? answers yes or no first, then the numbers", () => {
  const a = heldAnswer(tweezer);
  assert.equal(a.yes, true);
  assert.match(a.sentence, /^Yes\. It wobbles [\d ]+ times a second along [xyz], and it takes [\d ]+ times its thermal energy to knock it out\.$/);
  assert.equal(a.numbers.length, 4); // three axes and the depth
  const no = heldAnswer(notHeld);
  assert.equal(no.yes, false);
  assert.match(no.sentence, /^No\. /);
});

test("How firmly? gives the range of frequencies and the depth", () => {
  const a = firmAnswer(tweezer);
  assert.match(a.sentence, /^Held firmly: .* between [\d ]+ and [\d ]+ times a second/);
  assert.equal(firmAnswer(notHeld).yes, false);
});

test("Which sizes work? names the sizes held", () => {
  assert.deepEqual(sizesToTry(100), [20, 32, 50, 79, 130, 200, 320, 500]);
  const rows = sizesToTry(100).map((radius) => ({ radius, result: radius <= 200 ? tweezer : notHeld }));
  assert.equal(sizesAnswer(rows).sentence, "Radii of 20 to 200 nm are held; bigger spheres are pushed out along the beam.");
  assert.match(sizesAnswer(rows.map((r) => ({ ...r, result: tweezer }))).sentence, /^Every size tried is held/);
  assert.equal(sizesAnswer(rows.map((r) => ({ ...r, result: notHeld }))).yes, false);
});

test("How much does the light heat it? reads the recoil heating and Γ/Ω", () => {
  const a = heatingAnswer(tweezer);
  assert.match(a.sentence, /^The scattered photons add one quantum of motion along [xyz] every [\d.]+ [µmn]?s\./);
  assert.ok(a.numbers.some((n) => n.label.startsWith("Γ/Ω")));
});

test("Which is better, A or B? prefers the one that holds, then the deeper one", () => {
  const deeper = { ...tweezer, depth: { ...tweezer.depth, kT: 2 * tweezer.depth.kT } } as Result;
  assert.match(compareAnswer(tweezer, deeper, DEFAULT_FORM).sentence, /^B \(1550 nm, NA 0.8\): its trap is 2 times deeper\.$/);
  assert.match(compareAnswer(notHeld, tweezer, DEFAULT_FORM).sentence, /only it holds/);
  assert.equal(compareAnswer(tweezer, tweezer, DEFAULT_FORM).sentence, "Both hold it about equally deep.");
});

test("Which is better, A or B? gives one line per criterion: depth, stiffness, heating per swing (#218)", () => {
  // B deeper, but it heats three times more per swing: the sentence says the criteria disagree
  const ratio = tweezer.recoil_ratio!;
  const hotter = {
    ...tweezer,
    depth: { ...tweezer.depth, kT: 1.7 * tweezer.depth.kT },
    recoil_ratio: { ...ratio, modes: ratio.modes.map((m) => ({ ...m, levtrap: m.levtrap! * 3 })) },
  } as Result;
  const a = compareAnswer(tweezer, hotter, DEFAULT_FORM);
  assert.match(a.sentence, /^B \(1550 nm, NA 0\.8\): its trap is 1\.7 times deeper\. But A heats less per swing: which matters depends on the experiment\.$/);
  const rows = Object.fromEntries(a.numbers.map((n) => [n.label, n.value]));
  assert.equal(rows["Deeper"], "B, 1.7 times deeper");
  assert.equal(rows["Stiffer"], "about the same");
  assert.equal(rows["Heats less per swing"], "A, 3 times less heating per swing (Γ/Ω)");
});

test("the form refuses what it cannot use", () => {
  assert.equal(formProblem(DEFAULT_FORM, QUESTIONS[0].inputs), null);
  assert.match(formProblem({ ...DEFAULT_FORM, NA: 1.2 }, QUESTIONS[0].inputs)!, /between 0 and 1/);
  assert.match(formProblem({ ...DEFAULT_FORM, radius: 0 }, QUESTIONS[0].inputs)!, /above 0/);
  assert.equal(formProblem({ ...DEFAULT_FORM, NAB: 2 }, QUESTIONS[0].inputs), null);
});
