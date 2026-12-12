import assert from "node:assert/strict";
import { test } from "node:test";
import { edgesOf, scrollToShow } from "./edges.ts";

test("a row that fits has nothing past either edge", () => {
  assert.deepEqual(edgesOf(0, 375, 375), { start: false, end: false });
  assert.deepEqual(edgesOf(0, 375, 300), { start: false, end: false });
});

test("a row wider than its box: more at the end, then at both, then at the start", () => {
  assert.deepEqual(edgesOf(0, 300, 600), { start: false, end: true });
  assert.deepEqual(edgesOf(150, 300, 600), { start: true, end: true });
  assert.deepEqual(edgesOf(300, 300, 600), { start: true, end: false });
});

test("a fraction of a pixel is rounding, not more to see", () => {
  assert.deepEqual(edgesOf(0.5, 300, 300.6), { start: false, end: false });
  assert.deepEqual(edgesOf(299.4, 300, 600), { start: true, end: false });
});

test("an item past the row's end is scrolled to, clear of the fade (#221)", () => {
  // a 280 px row of 520: Temperature, opened from More, is the last tab
  assert.equal(scrollToShow(0, 280, 520, 420, 100, 40), 240);
  // already whole and clear of the fades: left where it is
  assert.equal(scrollToShow(0, 280, 520, 60, 80, 40), null);
  // before the start: back to it, never before 0
  assert.equal(scrollToShow(200, 280, 520, 10, 60, 40), 0);
  assert.equal(scrollToShow(200, 280, 520, 120, 60, 40), 80);
});
