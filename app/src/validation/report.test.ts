import assert from "node:assert/strict";
import { test } from "node:test";
import { g, paperTone, pieces, REPORT, subscripts, theoryTone } from "./report.ts";

const REPO = "https://github.com/o/r";

test("numbers print as the README prints them", () => {
  assert.equal(g(123000), "1.23e+05");
  assert.equal(g(7.6e-8), "7.6e-08");
  assert.equal(g(0.992), "0.992");
  assert.equal(g(500), "500");
  assert.equal(g(1.0), "1");
  assert.equal(g(0.0001234), "0.000123");
  assert.equal(g(1.2172, 4), "1.217");
  assert.equal(g(null), "—");
});

test("a check's links lead to their file on main", () => {
  const p = pieces("see ([`test_a.py`](../../tests/test_a.py), `test_x`) and [`focus.md`](focus.md).", REPO);
  assert.deepEqual(
    p.filter((x) => x.kind !== "text"),
    [
      { kind: "link", text: "test_a.py", href: `${REPO}/blob/main/tests/test_a.py` },
      { kind: "code", text: "test_x" },
      { kind: "link", text: "focus.md", href: `${REPO}/blob/main/docs/validation/focus.md` },
    ],
  );
  assert.equal(p.map((x) => x.text).join(""), "see (test_a.py, test_x) and focus.md.");
});

test("the report has every group, a link behind every check, and a tone for every paper", () => {
  assert.deepEqual(
    REPORT.groups.map((x) => x.id),
    ["codes", "theory", "paper", "papers"],
  );
  for (const c of REPORT.groups.flatMap((x) => x.checks)) {
    assert.ok(pieces(c.text, REPO).some((x) => x.kind === "link"), c.title);
  }
  const tones = new Set(REPORT.papers.map(paperTone));
  assert.ok(tones.has("agrees") && tones.has("untested"));
});

test("subscripts are marked, the rest is left alone", () => {
  assert.deepEqual(subscripts("Q_ext = Q_sca"), [{ base: "Q", sub: "ext" }, { base: " = Q", sub: "sca" }]);
  assert.deepEqual(subscripts("500 k_BT"), [{ base: "500 k", sub: "B" }, { base: "T" }]);
  assert.deepEqual(subscripts("no math here"), [{ base: "no math here" }]);
  assert.deepEqual(pieces("only *verified* ones", REPO)[1], { kind: "em", text: "verified" });
});

test("the theory papers (#151) are in the report, each with its script and a badge", () => {
  assert.ok(REPORT.theory.length > 0);
  for (const t of REPORT.theory) {
    assert.ok(t.script.startsWith(t.script_path), t.id);
    assert.ok(["agrees", "partly", "disagrees", "untested"].includes(theoryTone(t)), t.id);
  }
});
