import assert from "node:assert/strict";
import { test } from "node:test";
import { fitMenu, fitMenuLeft } from "./menuFit.ts";

test("a menu opens on its own side when it fits there (#130)", () => {
  assert.deepEqual(fitMenu("above", { top: 500, bottom: 530 }, 300, 600), { side: "above", maxHeight: 484 });
});

test("a menu that does not fit above a low button opens on the side with more room, and scrolls", () => {
  // an 800 x 600 window with the plots drawer open: the Add field button sits high, the menu is tall
  assert.deepEqual(fitMenu("above", { top: 150, bottom: 180 }, 420, 600), { side: "below", maxHeight: 404 });
  // neither side holds it: the larger side, no taller than its room
  assert.deepEqual(fitMenu("above", { top: 250, bottom: 280 }, 420, 600), { side: "below", maxHeight: 304 });
  assert.deepEqual(fitMenu("below", { top: 350, bottom: 380 }, 420, 600), { side: "above", maxHeight: 334 });
});

test("a menu fixed to the window stays inside it sideways (#221)", () => {
  // More at the right end of a 320 px phone's plots row: the 304 px menu moves left, 8 px from the edge
  assert.equal(fitMenuLeft("start", { left: 238, right: 301 }, 304, 320), 8);
  // room enough: at the button's start, or its end
  assert.equal(fitMenuLeft("start", { left: 400, right: 460 }, 300, 1280), 400);
  assert.equal(fitMenuLeft("end", { left: 400, right: 460 }, 300, 1280), 160);
  assert.equal(fitMenuLeft("center", { left: 400, right: 460 }, 300, 1280), 280);
  // never past the left edge either
  assert.equal(fitMenuLeft("end", { left: 4, right: 40 }, 300, 1280), 8);
});
