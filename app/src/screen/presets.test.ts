import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { DEFAULT_SETUP } from "../engine/setup.ts";
import type { BeamField } from "../engine/types.ts";
import { canonical, withParticle } from "./model.ts";
import { agreeingTheory, buildPresets, presetBadge, presetDetails, PRESETS } from "./presets.ts";
import type { Reference } from "./referenceTypes.ts";
import { disagreementNote, shortCitation } from "./referenceTypes.ts";
import { RECORDED } from "./recorded.ts";
import { REFERENCES, THEORY } from "./references.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));

test("references.ts is generated from docs/validation/references.json", () => {
  const data = JSON.parse(readFileSync(`${repo}docs/validation/references.json`, "utf8"));
  const ids = (list: { id: string }[]) => list.map((e) => e.id);
  assert.deepEqual(
    REFERENCES.filter((r) => r.status === "verified").map((r) => r.id),
    ids(data.verified),
    "run npm run record",
  );
  assert.deepEqual(
    REFERENCES.filter((r) => r.status === "wanted").map((r) => r.id),
    ids(data.wanted),
    "run npm run record",
  );
});

test("today every preset but the WS2 bottle beam is example values, waiting for its paper or naming one levtrap disagrees with", () => {
  for (const p of PRESETS.filter((x) => !x.illustrative && x.id !== "ws2-bottle")) {
    assert.equal(p.source, "Example values, not from a paper yet");
    assert.ok(p.references.length > 0, `${p.id} names a paper to check`);
    assert.ok(p.references.every((r) => (r.status === "wanted" || r.disagrees) && r.slot === p.slot));
  }
  // the tweezer's papers are read (C3, C4) but levtrap disagrees with both (#61, #70): named, not used
  const tweezer = PRESETS.find((p) => p.id === "tweezer")!;
  assert.equal(shortCitation(tweezer.references[0]), "Jain et al., Phys. Rev. Lett. 116, 243601 (2016)");
  assert.ok(tweezer.references.every((r) => r.status === "verified" && r.disagrees));
  assert.deepEqual([...new Set(tweezer.references.map((r) => r.disagrees))], [61, 70]);
});

test("the tweezer card reads as a check: what matches Jain et al., and on what (#61, #111)", () => {
  const jain = PRESETS.find((p) => p.id === "tweezer")!.references[0];
  // the check is the entry's, from references.json; tests/test_literature.py holds it
  assert.equal(
    disagreementNote(jain),
    "Jain et al., Phys. Rev. Lett. 116, 243601 (2016): levtrap gives the paper's frequencies within about 6 % with the objective filled to 0.7; the paper does not give its filling (issue #61)",
  );
  // without a check, the disagreement itself
  assert.equal(disagreementNote({ ...jain, check: null, disagrees: 70 }), "levtrap disagrees with Jain et al., Phys. Rev. Lett. 116, 243601 (2016) (issue #70)");
});

test("a citation leaves out a note in brackets in the author list", () => {
  const vovrosh = REFERENCES.find((r) => r.id === "vovrosh2017_parabolic_mirror")!;
  assert.match(vovrosh.authors, /\(/);
  assert.match(shortCitation(vovrosh), /^Vovrosh et al\., /);
});

test("a verified paper's setup replaces the example of its trap type, and is cited", () => {
  const paper: Reference = {
    id: "someone2030",
    slot: "single_beam_tweezer",
    status: "verified",
    authors: "A. Someone, B. Other, C. Third",
    title: "A tweezer",
    journal: "Phys. Rev. A 1, 1 (2030)",
    doi: null,
    setup: withParticle(DEFAULT_SETUP, { radius: 7.5e-8 }),
    schema_gaps: [],
  };
  const presets = buildPresets([...REFERENCES, paper]);
  const tweezer = presets.find((p) => p.id === "tweezer")!;
  assert.equal(tweezer.setup.particle.radius, 7.5e-8);
  assert.equal(tweezer.source, "A. Someone et al., Phys. Rev. A 1, 1 (2030)");
  assert.deepEqual(tweezer.references, [paper]);
  // a paper levtrap disagrees with is named but not used
  const disputed = buildPresets([{ ...paper, disagrees: 99 }]).find((p) => p.id === "tweezer")!;
  assert.equal(disputed.setup, DEFAULT_SETUP);
  assert.deepEqual(disputed.references, [{ ...paper, disagrees: 99 }]);
  // a setup the schema cannot hold yet stays out
  const gapped = buildPresets([{ ...paper, schema_gaps: ["focus.kind"] }]).find((p) => p.id === "tweezer")!;
  assert.equal(gapped.setup, DEFAULT_SETUP);
});

test("the WS2 bottle beam is the setup of a verified paper (#108)", () => {
  const ws2 = PRESETS.find((p) => p.id === "ws2-bottle")!;
  assert.ok(!ws2.illustrative);
  assert.equal(ws2.source, "P. Illetschek et al., arXiv:2607.09896 (2026)");
  // the verified entry (tests/test_literature.py): the beam is the authors' code's, the numbers the paper's figures
  assert.deepEqual(ws2.references.map((r) => [r.id, r.status, r.disagrees]), [["illetschek2026_ws2_dark_trap", "verified", null]]);
  assert.equal(canonical(ws2.setup), canonical(ws2.references[0].setup!));
  const [b1, b2] = ws2.setup.trap.fields as BeamField[];
  // two coherent beams, opposite in phase, 0.8 W together, in the authors' NAs and ratio (#108)
  assert.deepEqual([b1.focus, b2.focus], [{ kind: "lens", NA: 0.311 }, { kind: "lens", NA: 0.5703 }]);
  assert.ok(Math.abs(b2.power / b1.power - 2.082) < 1e-3);
  assert.equal(b2.coherent_with, b1.id);
  assert.equal(b2.phase, Math.PI);
  assert.ok(Math.abs(b1.power + b2.power - 0.8) < 1e-12);
  // the engine holds the sphere above the dark focus (recorded)
  const r = RECORDED["ws2-bottle"]!;
  // 0.059 λ, the paper's 0.05 λ (tests/test_ott_dark_trap_author.py)
  assert.ok(r.stable && r.equilibrium![2] > 0.08e-6 && r.equilibrium![2] < 0.1e-6);
});

test("the counter-propagating bottle beams are the WS2 pair from both sides, holding the sphere at the dark focus (#71, #97)", () => {
  const ws2 = PRESETS.find((p) => p.id === "ws2-bottle")!;
  const both = PRESETS.find((p) => p.id === "ws2-counter-bottle")!;
  assert.ok(both.illustrative);
  assert.equal(both.slot, "dark_trap");
  assert.match(both.source, /^Illustrative, not validated: the mirror-symmetric trap of #71/);
  // a variation of the verified paper's setup: named as such, its own numbers not compared
  assert.equal(both.after?.id, "illetschek2026_ws2_dark_trap");
  assert.deepEqual(both.references, []);
  const beams = both.setup.trap.fields as BeamField[];
  const pair = ws2.setup.trap.fields as BeamField[];
  assert.equal(beams.length, 4);
  // all four interfere, as #71 set them up
  assert.ok(beams.slice(1).every((b) => b.coherent_with === "b1"));
  // each pair is the WS2 bottle beam at half its power, in the same split
  beams.forEach((b, i) => {
    const p = pair[i % 2];
    assert.ok(Math.abs(b.power - p.power / 2) < 1e-12);
    assert.deepEqual([b.mode, b.focus, b.wavelength], [p.mode, p.focus, p.wavelength]);
  });
  // the second pair goes the other way, turned by 180° about x: Circular − and the phases swapped
  assert.deepEqual(beams.map((b) => b.direction ?? [0, 0, 1]), [[0, 0, 1], [0, 0, 1], [0, 0, -1], [0, 0, -1]]);
  assert.deepEqual(beams.map((b) => b.polarisation), ["circular+", "circular+", "circular-", "circular-"]);
  assert.deepEqual(beams.map((b) => b.phase ?? 0), [0, Math.PI, Math.PI, 0]);
  // mirror symmetry puts the sphere at the dark focus, held in all three directions (recorded)
  const r = RECORDED["ws2-counter-bottle"]!;
  assert.ok(r.stable && Math.max(...r.equilibrium!.map(Math.abs)) < 1e-12);
  const f = Object.fromEntries(r.modes!.map((m) => [m.name, m.frequency ?? NaN]));
  assert.ok(Math.abs(f.x / f.y - 1) < 1e-6 && f.z > f.x);
});

test("each preset's check (the strip's tag) says what its numbers are checked against (#119; the cards carry none, #266)", () => {
  const badges = Object.fromEntries(PRESETS.map((p) => [p.id, presetBadge(p).text]));
  assert.deepEqual(badges, {
    // OTT's benchmark, the analytic limits and Tebbenjohanns et al. (calibrated on f_x) agree (#281)
    tweezer: "checked against OTT",
    // Maurer et al.'s standing waves agree only in part
    counter: "paper comparison pending",
    "paul-linear": "paper comparison pending",
    // the Mathieu edges of the analytic limits are solved on a ring trap
    "paul-ring": "checked against theory",
    "ws2-bottle": "from a checked paper",
    "ws2-counter-bottle": "after a checked paper",
    // Viana et al. (#144) is still to be read
    "water-bead": "paper comparison pending",
  });
  const tones = Object.fromEntries(PRESETS.map((p) => [p.id, presetBadge(p).tone]));
  assert.equal(tones.tweezer, "checked");
  assert.equal(tones["paul-ring"], "checked");
  assert.equal(tones["ws2-bottle"], "checked");
  assert.equal(tones["ws2-counter-bottle"], "pending");
  // the OTT checks name their tests (docs/validation/README.md) and how they differ from the preset:
  // OTT's own benchmark is a polystyrene sphere in water; OTT on the WS2 dark trap used a 298 nm sphere
  const tweezerOtt = PRESETS.find((p) => p.id === "tweezer")!.ott!;
  assert.match(tweezerOtt, /OTT v1's own test/);
  assert.match(tweezerOtt, /not this preset: its sphere is polystyrene, 1\.2 µm in radius, in water/);
  const ws2 = PRESETS.find((p) => p.id === "ws2-bottle")!;
  assert.match(ws2.ott!, /OTT v1 run in MATLAB/);
  // the OTT run is on the beams levtrap assumed before #108, and the sentence says so
  assert.match(ws2.ott!, /298 nm radius: the waist-mapped pair levtrap assumed before the authors gave their NAs \(#108\), not this preset's/);
  assert.equal(ws2.setup.particle.radius, 3e-7);
  // the badge's hover text: the paper, which outweighs the OTT sentence (still in Help → Validation)
  assert.equal(presetBadge(ws2).title, "The setup of Illetschek et al., arXiv:2607.09896 (2026), whose numbers levtrap reproduces.");
  assert.match(presetBadge(PRESETS.find((p) => p.id === "ws2-counter-bottle")!).title, /^A variation of the setup of Illetschek et al\., arXiv:2607\.09896 \(2026\), whose numbers levtrap reproduces; this trap's own numbers are not compared with a paper\./);
  assert.equal(
    presetBadge(PRESETS.find((p) => p.id === "tweezer")!).title,
    "Checked against OTT, the analytic limits and Tebbenjohanns et al. 2021.",
  );
  // a verified paper levtrap agrees with, once used, makes the badge the paper's
  const paper: Reference = {
    id: "someone2030",
    slot: "single_beam_tweezer",
    status: "verified",
    authors: "A. Someone, B. Other",
    title: "A tweezer",
    journal: "Phys. Rev. A 1, 1 (2030)",
    doi: null,
    setup: DEFAULT_SETUP,
    schema_gaps: [],
  };
  const tweezer = buildPresets([paper]).find((p) => p.id === "tweezer")!;
  assert.deepEqual(presetBadge(tweezer), { text: "from a checked paper", tone: "checked", title: "The setup of Someone and Other, Phys. Rev. A 1, 1 (2030), whose numbers levtrap reproduces." });
});

test("Help → Validation keeps what the cards no longer say: the source, what levtrap reproduces, what is still to compare (#119, #281)", () => {
  const tweezer = presetDetails(PRESETS.find((p) => p.id === "tweezer")!);
  assert.equal(tweezer.source, "Example values, not from a paper yet.");
  // only what levtrap reproduces: Tebbenjohanns et al., its unstated power calibrated; Jain et al. and Zheng et al.
  // differ, and are on the validation page, not here
  assert.deepEqual(
    tweezer.papers.map((x) => x.note),
    ["Reproduces Tebbenjohanns et al., Nature 595, 378 (2021), its power calibrated on fx (the paper does not state it)"],
  );
  const counter = presetDetails(PRESETS.find((p) => p.id === "counter")!);
  assert.equal(counter.check, null);
  assert.ok(counter.papers.some((x) => x.note === "To be checked against Yoneda and Aikawa, J. Phys. B: At. Mol. Opt. Phys. 50, 245501 (2017)"));
  const ws2 = presetDetails(PRESETS.find((p) => p.id === "ws2-bottle")!);
  assert.equal(ws2.source, "P. Illetschek et al., arXiv:2607.09896 (2026).");
  assert.match(ws2.check!, /OTT v1 run in MATLAB/);
  assert.deepEqual(ws2.papers, []);
  const both = presetDetails(PRESETS.find((p) => p.id === "ws2-counter-bottle")!);
  assert.deepEqual(both.papers.map((x) => x.note), ["A variation of the setup of Illetschek et al., arXiv:2607.09896 (2026); its own numbers are not compared with the paper"]);
});

test("never Differs (#281): the tag names what agrees, and a preset with nothing reproduced has no tag", () => {
  const tweezer = PRESETS.find((p) => p.id === "tweezer")!;
  // without OTT, the analytic limits and Tebbenjohanns et al., only papers that differ are left: no tag
  const bare = { ...tweezer, ott: undefined, theory: ["maia_neto_mazolli", "maurer2022"], reproduces: [] };
  assert.equal(presetBadge(bare).tone, "pending");
  // a theory check or a reproduced experiment is enough without OTT, and the hover text names only what agrees
  assert.deepEqual(presetBadge({ ...tweezer, ott: undefined }), {
    text: "checked against a paper",
    tone: "checked",
    title: "Checked against the analytic limits and Tebbenjohanns et al. 2021.",
  });
  assert.deepEqual(presetBadge({ ...tweezer, ott: undefined, reproduces: [] }), { text: "checked against theory", tone: "checked", title: "Checked against the analytic limits." });
  for (const p of PRESETS) {
    assert.ok(["checked", "pending"].includes(presetBadge(p).tone), p.id);
    assert.doesNotMatch(presetBadge(p).title, /differ|Jain|Zheng/, p.id);
    assert.ok(presetDetails(p).papers.every((x) => !x.reference.disagrees), p.id);
  }
  // a partial agreement is not enough: the counter-propagating beams' Maurer et al. keeps them pending
  assert.deepEqual(agreeingTheory(PRESETS.find((p) => p.id === "counter")!), []);
  // every theory id a preset names is a theory check
  for (const p of PRESETS) for (const id of p.theory ?? []) assert.ok(THEORY.some((t) => t.id === id), `${p.id}: ${id}`);
});
