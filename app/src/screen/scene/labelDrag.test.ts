import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAG_THRESHOLD, isDrag, within } from "./labelDrag.ts";

test("a press that hardly moves is a click, a longer one a drag", () => {
  assert.equal(isDrag(0, 0), false);
  assert.equal(isDrag(2, 2), false);
  assert.equal(isDrag(DRAG_THRESHOLD, 0), true);
  assert.equal(isDrag(-3, 3), true);
});

test("a dragged label stays inside the room", () => {
  assert.equal(within(50, 10, 100), 50);
  assert.equal(within(-20, 10, 100), 10);
  assert.equal(within(500, 10, 100), 100);
  assert.equal(within(5, 20, 10), 15);
});
