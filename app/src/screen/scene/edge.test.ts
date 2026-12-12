import { test } from "node:test";
import assert from "node:assert/strict";
import { edgeArrow, inRoom } from "./edge.ts";

const room = { left: 0, top: 0, right: 800, bottom: 600 };
const centre: [number, number] = [400, 300];

test("the arrow sits at the edge on the line towards the target, its glyph pointing there (#225)", () => {
  const left = edgeArrow(centre, [-5000, 300], room, 50)!;
  assert.equal(left.glyph, "←");
  assert.ok(Math.abs(left.x - 60) < 1e-9);
  assert.equal(left.y, 300);
  const right = edgeArrow(centre, [9000, 300], room, 50)!;
  assert.equal(right.glyph, "→");
  assert.ok(Math.abs(right.x - 740) < 1e-9);
  assert.equal(edgeArrow(centre, [400, -9000], room, 50)!.glyph, "↑");
  assert.equal(edgeArrow(centre, [400, 9000], room, 50)!.glyph, "↓");
  assert.equal(edgeArrow(centre, [5000, -5000], room, 50)!.glyph, "↗");
  assert.equal(edgeArrow(centre, [-5000, 5000], room, 50)!.glyph, "↙");
});

test("the arrow stays whole inside the room, whatever the direction", () => {
  for (let a = 0; a < 2 * Math.PI; a += 0.1) {
    const e = edgeArrow(centre, [400 + 1e5 * Math.cos(a), 300 - 1e5 * Math.sin(a)], room, 60)!;
    assert.ok(e.x - 60 >= 0 && e.x + 60 <= 800, `x ${e.x} at ${a}`);
    assert.ok(e.y - 14 >= 0 && e.y + 14 <= 600, `y ${e.y} at ${a}`);
  }
  assert.equal(edgeArrow(centre, centre, room, 60), null);
});

test("in the room, with a little slack", () => {
  assert.ok(inRoom([400, 300], room));
  assert.ok(inRoom([-5, 300], room));
  assert.ok(!inRoom([-20, 300], room));
});
