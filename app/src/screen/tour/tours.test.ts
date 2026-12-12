import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { presetById } from "../presets.ts";
import { placeCard, tourById, TOURS } from "./tours.ts";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));

test("every tour has a unique id, steps, and a preset that exists", () => {
  assert.equal(new Set(TOURS.map((t) => t.id)).size, TOURS.length);
  for (const t of TOURS) {
    assert.ok(t.steps.length > 0, t.id);
    if (t.preset) assert.ok(presetById(t.preset), `${t.id}: preset ${t.preset}`);
    for (const s of t.steps) assert.ok(s.title && s.body, `${t.id}: ${s.title}`);
  }
  assert.equal(tourById("dark-trap")?.preset, "ws2-bottle");
  assert.equal(tourById("nope"), undefined);
});

test("the test ids a tour points at exist in the components", () => {
  const sources = ["Screen.tsx", "TopBar.tsx", "AddField.tsx", "Dock.tsx", "ResultsStrip.tsx", "Explain.tsx", "Scene.tsx", "scene3d/Scene3D.tsx", "PartsRow.tsx", "Inspector.tsx", "plots/tabs.tsx"]
    .map((f) => readFileSync(`${repo}app/src/screen/${f}`, "utf8"))
    .join("\n");
  // fixed ids and the fixed parts of built ones (`field-${id}`, `tab-${id}`, `more-${id}`, `freq-${name}`)
  const known = (id: string) => sources.includes(`"${id}"`) || /^(field|tab|more|freq)-/.test(id);
  for (const t of TOURS) {
    for (const s of t.steps) {
      for (const sel of s.target) {
        for (const [, id] of sel.matchAll(/data-testid\^?="([^"]+)"/g)) assert.ok(known(id), `${t.id} / ${s.title}: ${id}`);
      }
    }
  }
});

test("the tutorials quote the numbers of their written pages", () => {
  const dark = readFileSync(`${repo}docs/tutorials/dark-trap.md`, "utf8");
  const cavity = readFileSync(`${repo}docs/tutorials/cavity-cooling.md`, "utf8");
  assert.match(dark, /298 nm/);
  assert.match(dark, /289 to 307 nm/);
  assert.match(dark, /0\.494/);
  assert.match(dark, /12\.2\s+mbar/);
  assert.match(cavity, /g\/2π ≈ 144 kHz/);
  assert.match(cavity, /occupation of about 0\.42/);
  const text = (id: string) => tourById(id as "dark-trap")!.steps.map((s) => s.body).join(" ");
  assert.match(text("dark-trap"), /298/);
  assert.match(text("dark-trap"), /289 to 307 nm/);
  assert.match(text("dark-trap"), /0\.494/);
  assert.match(text("dark-trap"), /12\.2 mbar/);
  assert.match(text("cavity"), /144 kHz/);
  assert.match(text("cavity"), /0\.42/);
});

const view = { width: 1200, height: 800 };
const card = { width: 320, height: 160 };

test("the card goes below its target when it fits, else above, else beside", () => {
  assert.deepEqual(placeCard({ left: 100, top: 100, width: 100, height: 40 }, card, view), { left: 8, top: 152 });
  // near the bottom: above
  const above = placeCard({ left: 500, top: 700, width: 100, height: 40 }, card, view);
  assert.equal(above.top, 700 - 12 - 160);
  // as tall as the window: beside, on the right
  const beside = placeCard({ left: 100, top: 0, width: 200, height: 800 }, card, view);
  assert.equal(beside.left, 312);
});

test("the card stays inside the window, and stands in the middle without a target", () => {
  const p = placeCard({ left: 1150, top: 50, width: 40, height: 20 }, card, view);
  assert.ok(p.left + card.width <= view.width - 8);
  assert.deepEqual(placeCard(null, card, view), { left: 440, top: 320 });
  // a window narrower than the card: its left edge
  assert.equal(placeCard(null, card, { width: 300, height: 600 }).left, 8);
});
