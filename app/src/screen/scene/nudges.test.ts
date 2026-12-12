import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAG_PX, dragTo, labelOffsets, parseOffsets, placeLabel, setLabelOffset } from "./nudges.ts";

test("a press that moves less than a few px is a click, not a drag (#222)", () => {
  const start = { x: 100, y: 100 };
  assert.equal(dragTo({ x: 0, y: 0 }, start, { x: 102, y: 101 }, false), null);
  assert.equal(dragTo({ x: 0, y: 0 }, start, { x: 100 + DRAG_PX - 0.5, y: 100 }, false), null);
  // past the threshold it is a drag; the offset adds to where the label already was
  assert.deepEqual(dragTo({ x: 10, y: -5 }, start, { x: 130, y: 80 }, false), { x: 40, y: -25 });
  // once dragging, even a small move moves it
  assert.deepEqual(dragTo({ x: 0, y: 0 }, start, { x: 101, y: 100 }, true), { x: 1, y: 0 });
});

test("a dragged label stays inside the scene", () => {
  const box = { left: 14, top: 60, right: 1266, bottom: 700 };
  assert.deepEqual(placeLabel({ x: 300, y: 300 }, undefined, 40, box), { x: 300, y: 300 });
  assert.deepEqual(placeLabel({ x: 300, y: 300 }, { x: 50, y: -20 }, 40, box), { x: 350, y: 280 });
  assert.deepEqual(placeLabel({ x: 300, y: 300 }, { x: -1000, y: 1000 }, 40, box), { x: 54, y: 688 });
});

test("offsets read back from storage, anything malformed dropped", () => {
  assert.deepEqual(parseOffsets(null), {});
  assert.deepEqual(parseOffsets("not json"), {});
  assert.deepEqual(parseOffsets('{"particle":{"x":3,"y":-4},"lens:0":{"x":"a","y":1},"field:0":null}'), { particle: { x: 3, y: -4 } });
});

test("the session keeps each part's offset, in memory where there is no storage", () => {
  // node has no window: the store lives in memory
  setLabelOffset("particle", { x: 5, y: 6 });
  setLabelOffset("lens:0", { x: -1, y: 2 });
  assert.deepEqual(labelOffsets(), { particle: { x: 5, y: 6 }, "lens:0": { x: -1, y: 2 } });
  setLabelOffset("particle", null);
  assert.deepEqual(labelOffsets(), { "lens:0": { x: -1, y: 2 } });
});
