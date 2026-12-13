import assert from "node:assert/strict";
import { test } from "node:test";
import { formatNumber, formatSI } from "../lib/format.ts";
import { REPORT } from "../validation/report.ts";
import { checkedPapers, checksSummary, formatCompared, quantityLabel } from "./checks.ts";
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
