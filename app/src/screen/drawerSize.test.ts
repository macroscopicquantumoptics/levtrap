import assert from "node:assert/strict";
import { test } from "node:test";
import { clampDrawer, DRAWER_KEY, DRAWER_MIN, DRAWER_STEP, drawerKey, drawerMax, readDrawer, SCENE_MIN, writeDrawer } from "./drawerSize.ts";

test("the drawer may grow until the scene above the dock keeps its share (#199)", () => {
  // a 270 px drawer with the dock's top 500 px down the window
  assert.equal(drawerMax(270, 500), 270 + 500 - SCENE_MIN);
  // a window too short to grow in: the least height still holds
  assert.equal(drawerMax(160, 100), DRAWER_MIN);
});

test("a height is kept between the least and the most", () => {
  assert.equal(clampDrawer(50, 600), DRAWER_MIN);
  assert.equal(clampDrawer(900, 600), 600);
  assert.equal(clampDrawer(321.4, 600), 321);
});

test("the resize handle's keys: Up taller, Down shorter, Home least, End most; others pass", () => {
  assert.equal(drawerKey("ArrowUp", 270, 600), 270 + DRAWER_STEP);
  assert.equal(drawerKey("ArrowDown", 270, 600), 270 - DRAWER_STEP);
  assert.equal(drawerKey("ArrowDown", DRAWER_MIN, 600), DRAWER_MIN);
  assert.equal(drawerKey("Home", 400, 600), DRAWER_MIN);
  assert.equal(drawerKey("End", 270, 600), 600);
  assert.equal(drawerKey("Tab", 270, 600), null);
});

test("the height is remembered in this browser, and junk or blocked storage gives the default", () => {
  const map = new Map<string, string>();
  const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
  assert.equal(readDrawer(store), null);
  writeDrawer(store, 412.6);
  assert.equal(map.get(DRAWER_KEY), "413");
  assert.equal(readDrawer(store), 413);
  writeDrawer(store, null);
  assert.equal(readDrawer(store), null);
  map.set(DRAWER_KEY, "banana");
  assert.equal(readDrawer(store), null);
  const blocked = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
    removeItem: () => {},
  };
  assert.equal(readDrawer(blocked), null);
  writeDrawer(blocked, 300);
  assert.equal(readDrawer(null), null);
});
