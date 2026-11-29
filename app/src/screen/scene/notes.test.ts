import assert from "node:assert/strict";
import { test } from "node:test";
import { NOTE_CHAR_PX, wrapNote } from "./notes.ts";

const MOTION = "Thermal motion at 300 K, slowed down 150 000×, magnified 5× · trail: the last 10 periods along z";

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
