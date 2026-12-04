import assert from "node:assert/strict";
import { test } from "node:test";
import { notationPieces, plainNotation } from "./notation.ts";

test("a subscript is the text in _{…}; the rest stays as it is (#119)", () => {
  assert.deepEqual(notationPieces("773 k_{B}T"), [
    { text: "773 k", sub: false },
    { text: "B", sub: true },
    { text: "T", sub: false },
  ]);
  assert.deepEqual(notationPieces("k_{B}T_{eff}"), [
    { text: "k", sub: false },
    { text: "B", sub: true },
    { text: "T", sub: false },
    { text: "eff", sub: true },
  ]);
  assert.deepEqual(notationPieces("Feedback damping γ_{fb}/2π"), [
    { text: "Feedback damping γ", sub: false },
    { text: "fb", sub: true },
    { text: "/2π", sub: false },
  ]);
  // no marks: one piece; an underscore without braces is text
  assert.deepEqual(notationPieces("x: 120 kHz"), [{ text: "x: 120 kHz", sub: false }]);
  assert.deepEqual(notationPieces("a_b"), [{ text: "a_b", sub: false }]);
  assert.deepEqual(notationPieces(""), []);
});

test("plain text drops the marks", () => {
  assert.equal(plainNotation("Depth (k_{B}T)"), "Depth (kBT)");
  assert.equal(plainNotation("f_{x}"), "fx");
  assert.equal(plainNotation("no marks"), "no marks");
});
