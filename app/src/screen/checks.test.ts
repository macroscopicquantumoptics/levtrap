import assert from "node:assert/strict";
import { test } from "node:test";
import { formatNumber, formatSI } from "../lib/format.ts";
import { REPORT } from "../validation/report.ts";
import { AXIAL_LINE, checkedPapers, checksSummary, formatCompared, quantityLabel, THEORY_LINES, theoryPapers } from "./checks.ts";
import { presetBadge, PRESETS } from "./presets.ts";

const papers = checkedPapers();

test("the compared papers are the report's tested ones, the two Jain et al. spheres as one paper", () => {
  const tested = new Set(REPORT.papers.filter((p) => p.tested).map((p) => p.citation));
  assert.equal(papers.length, tested.size);
  const jain = papers.filter((p) => /^Jain et al\./.test(p.citation));
  assert.equal(jain.length, 1);
  assert.equal(jain[0].spheres.length, 2);
  assert.ok(jain[0].spheres.every((s) => s.label && /^r = [\d.]+ nm$/.test(s.label)), JSON.stringify(jain[0].spheres.map((s) => s.label)));
  // a paper with one setup has no sphere label
  assert.ok(papers.filter((p) => p.spheres.length === 1).every((p) => p.spheres[0].label === null));
});

test("the summary counts the papers that agree and those that differ", () => {
  const s = checksSummary(papers);
  assert.equal(s.papers, s.agree + s.differ);
  assert.equal(s.agree, papers.filter((p) => p.agrees).length);
  assert.ok(s.differ >= 1, "a difference is shown, not hidden");
});

test("a paper levtrap differs from says why, and one that agrees has no note", () => {
  for (const p of papers) assert.equal(p.note !== null, !p.agrees, p.citation);
});

test("every 'Open this setup' loads the preset its paper names", () => {
  for (const p of papers) {
    if (!p.preset) continue;
    const named = p.preset.references.some((r) => p.ids.includes(r.id)) || (p.preset.after !== undefined && p.ids.includes(p.preset.after.id));
    assert.ok(named, `${p.citation}: ${p.preset.id}`);
    assert.ok(PRESETS.includes(p.preset));
  }
  // the Illetschek paper loads the WS2 bottle beam, which the strip then calls checked
  const illetschek = papers.find((p) => /^Illetschek/.test(p.citation))!;
  assert.equal(illetschek.preset?.id, "ws2-bottle");
  assert.equal(presetBadge(illetschek.preset!).tone, "checked");
  assert.equal(illetschek.agrees, true);
});

test("no number is formatted differently from the strip's", () => {
  for (const c of REPORT.comparisons) {
    for (const v of [c.paper, c.levtrap]) {
      const shown = formatCompared(c.unit, v);
      if (c.unit === "Hz") assert.equal(shown, formatSI(v, "Hz"), c.quantity);
      else if (c.unit === "k_BT") assert.equal(shown, `${formatNumber(v, 3)} k_BT`, c.quantity);
      else if (c.unit === "m") assert.equal(shown, formatSI(v, "m"), c.quantity);
      else if (c.unit === "") assert.equal(shown, formatNumber(v, 3), c.quantity);
      assert.notEqual(shown, "—", c.quantity);
    }
  }
  // the strip's f_x for the WS2 bottle is "10.4 kHz": the report's levtrap value is formatted the same way
  assert.equal(formatCompared("Hz", 10368.0344), "10.4 kHz");
});

test("every quantity has a readable label", () => {
  for (const c of REPORT.comparisons) {
    const l = quantityLabel(c.quantity);
    assert.ok(!l.includes("frequency."), l);
  }
  assert.equal(quantityLabel("frequency.z/frequency.x"), "f_z / f_x");
  assert.equal(quantityLabel("depth.kT"), "Trap depth");
});

test("the theory section lists report.json's theory rows, in order, with their status and link (#265)", () => {
  const theory = theoryPapers();
  assert.deepEqual(
    theory.map((t) => t.id),
    REPORT.theory.map((t) => t.id),
  );
  for (const [i, t] of theory.entries()) {
    const row = REPORT.theory[i];
    assert.equal(t.citation, row.paper);
    assert.equal(t.status, row.status === "disagrees" ? "differs" : row.status, t.id);
    // the first link the report gives; a bare DOI is never a link
    if (row.url) assert.ok(t.url && row.url.startsWith(t.url) && /^https:\/\//.test(t.url), t.id);
    else assert.equal(t.url, null);
    assert.equal(t.anchor, `theory-${t.id}`);
    // a short line on what is compared; a line on the misses unless everything agrees
    assert.ok(t.compares.length > 20 && t.compares.length < 120, t.id);
    assert.equal(t.misses === null, t.status === "agrees", t.id);
    if (t.misses) assert.ok(t.misses.length < 160, `${t.id}: one line`);
  }
  // no line is left for a row the report no longer has
  assert.deepEqual(Object.keys(THEORY_LINES).sort(), REPORT.theory.map((t) => t.id).sort());
  // the summary counts both
  const s = checksSummary(papers, theory);
  assert.equal(s.theory, REPORT.theory.length);
  assert.equal(s.theoryAgree, REPORT.theory.filter((t) => t.status === "agrees").length);
  assert.equal(s.theoryPartly, REPORT.theory.filter((t) => t.status === "partly agrees").length);
});

test("a theory row the report adds without a line here is caught", () => {
  const extra = { ...REPORT, theory: [...REPORT.theory, { ...REPORT.theory[0], id: "someone2030" }] };
  assert.throws(() => theoryPapers(extra), /no line for the theory check someone2030/);
});

test("the Checks panel still lists Jain et al. as differing (#264)", () => {
  const jain = papers.find((p) => /^Jain et al\./.test(p.citation))!;
  assert.equal(jain.agrees, false);
  assert.match(jain.note ?? "", /#61/);
});

test("the new checks of #270 and #271: Tebbenjohanns et al. agrees on its ratios, sets no preset; the Paul trap's aside", () => {
  const teb = papers.find((p) => /^Tebbenjohanns et al\./.test(p.citation))!;
  assert.equal(teb.agrees, true);
  assert.equal(teb.note, null);
  // ratios only: it does not replace the tweezer's example values
  assert.equal(teb.preset, null);
  assert.equal(PRESETS.find((p) => p.id === "tweezer")!.source, "Example values, not from a paper yet");
  const theory = theoryPapers();
  const gupta = theory.find((t) => t.id === "gupta2026_paul")!;
  assert.equal(gupta.status, "agrees");
  assert.equal(gupta.aside, "levtrap's exact Floquet solution differs from the paper's approximation by 4 % at q = 0.57.");
  assert.equal(theory.find((t) => t.id === "dania2024_h2")!.status, "agrees");
  assert.ok(theory.filter((t) => t.id !== "gupta2026_paul").every((t) => t.aside === null));
});

test("the Checks panel's axial line opens as the validation page's paragraph does (#270)", () => {
  const opening = "In all three tweezer experiments the axial frequency comes out too stiff against the transverse ones";
  assert.ok(AXIAL_LINE.startsWith(opening));
  assert.ok(REPORT.axial_pattern.startsWith(opening));
});
