import assert from "node:assert/strict";
import { test } from "node:test";
import { DEPTH_SCALE_LABEL, depthScale } from "./depthScale.ts";

test("a depth reads weak, solid or very deep (#202)", () => {
  assert.equal(depthScale(3), "weak");
  assert.equal(depthScale(10), "solid");
  assert.equal(depthScale(100), "solid");
  assert.equal(depthScale(161), "deep");
  assert.equal(DEPTH_SCALE_LABEL[depthScale(386)], "very deep");
});
