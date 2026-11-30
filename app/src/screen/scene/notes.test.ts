import assert from "node:assert/strict";
import { test } from "node:test";
import { NOTE_CHAR_PX, wrapNote } from "./notes.ts";

// as Scene3D writes it: the slow-down's digits grouped by a thin space (U+2009)
const MOTION = "Thermal motion at 300 K, slowed down 150\u2009000×, magnified 5× · trail: the last 10 periods along z";

test("a note that fits stays one line", () => {
  assert.deepEqual(wrapNote("500 nm", 300), ["500 nm"]);
  assert.deepEqual(wrapNote(MOTION, 1200), [MOTION]);
});

test("a long note on a phone is split at spaces into lines that fit, and nothing is lost", () => {
  for (const width of [304, 359]) {
    const lines = wrapNote(MOTION, width);
    assert.ok(lines.length > 1, `${width} px: more than one line`);
    assert.equal(lines.join(""), MOTION);
    for (const line of lines) assert.ok(line.trimEnd().length * NOTE_CHAR_PX <= width, `${width} px: "${line}" fits`);
    for (const line of lines.slice(0, -1)) assert.ok(line.endsWith(" ") && !line.endsWith("  "));
  }
});

test("a word longer than a line gets a line of its own", () => {
  assert.deepEqual(wrapNote("a verylongword b", 6 * NOTE_CHAR_PX), ["a ", "verylongword ", "b"]);
});

test("a number keeps its unit, and the slow-down's digits stay on one line", () => {
  for (const width of [200, 304, 359]) {
    const lines = wrapNote(MOTION, width);
    assert.equal(lines.join(""), MOTION);
    for (const line of lines) {
      assert.doesNotMatch(line, /\d $/u, `${width} px: "${line}" does not end in a number`);
      assert.ok(!line.endsWith("150\u2009") && !line.startsWith("000"), `${width} px: "${line}"`);
    }
  }
  // the phone widths: two lines at 375 px, three at 320 px (DESIGN.md)
  assert.equal(wrapNote(MOTION, 359).length, 2);
  assert.equal(wrapNote(MOTION, 304).length, 3);
});
