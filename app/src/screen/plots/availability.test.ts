import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeamField, Setup } from "../../engine/types.ts";
import { ASPHERE_SETUP } from "../asphere.fixture.ts";
import { MIRROR_SETUP } from "../mirror.fixture.ts";
import { withField } from "../model.ts";
import { presetById } from "../presets.ts";
import { plotsRow, radiationUnavailable, unavailableTabs } from "./availability.ts";

const preset = (id: string): Setup => presetById(id)!.setup;

test("the tweezer can compute every tab but the wavefront, which needs a real lens (#81), and the Paul trap's stability map (#120)", () => {
  assert.deepEqual(Object.keys(unavailableTabs(preset("tweezer"))), ["wavefront", "stability"]);
  assert.match(unavailableTabs(preset("tweezer")).stability!, /for Paul traps/);
  assert.match(unavailableTabs(preset("tweezer")).wavefront!, /Asphere 354330-C/);
});

test("counter-propagating beams have a radiation pattern, as the engine now computes it (#76)", () => {
  assert.equal(radiationUnavailable(preset("counter")), null);
  assert.equal(unavailableTabs(preset("counter")).radiation, undefined);
});

test("the dark trap's two coherent beams along +z through one focus have a radiation pattern", () => {
  assert.equal(radiationUnavailable(preset("ws2-bottle")), null);
});

test("opposing beams that interfere, or a beam moved off the origin or tilted, have a radiation pattern (#76)", () => {
  const coherent = withField<BeamField>(preset("counter"), 1, { coherent_with: "beam1" });
  assert.equal(radiationUnavailable(coherent), null);
  assert.equal(radiationUnavailable(withField<BeamField>(preset("tweezer"), 0, { position: [1e-6, 0, 0] })), null);
  assert.equal(radiationUnavailable(withField<BeamField>(preset("tweezer"), 0, { direction: [1, 0, 1] })), null);
});

test("a Paul trap without light: no radiation, heating, spectrum or wavefront, each saying why", () => {
  const out = unavailableTabs(preset("paul-linear"));
  assert.deepEqual(Object.keys(out).sort(), ["heating", "radiation", "spectrum", "temperature", "wavefront"]);
  // and the stability map is there for it (#120)
  assert.equal(out.stability, undefined);
  assert.match(out.radiation!, /no light/);
  assert.match(out.heating!, /no light/);
});

test("an asphere: the wavefront tab is open, the radiation pattern is not computed yet", () => {
  const out = unavailableTabs(ASPHERE_SETUP);
  assert.equal(out.wavefront, undefined);
  assert.match(out.radiation!, /asphere/);
});

test("a parabolic mirror: the radiation pattern is not computed yet", () => {
  assert.match(radiationUnavailable(MIRROR_SETUP)!, /parabolic mirror/);
});

const ALL = ["forces", "potential", "sweep", "spread", "design", "radiation", "heating", "temperature", "spectrum", "wavefront", "stability"] as const;

test("the plots row: four tabs, the rest under More, and what cannot compute is hidden (#221)", () => {
  const tweezer = plotsRow(ALL, unavailableTabs(preset("tweezer")), null);
  assert.deepEqual(tweezer.row, ["forces", "potential", "sweep", "spread"]);
  assert.deepEqual(tweezer.more, ["design", "radiation", "heating", "temperature", "spectrum"]);
  // a Paul trap without light: no Radiation, Heating, Temperature, Spectrum or Wavefront
  const paul = plotsRow(ALL, unavailableTabs(preset("paul-linear")), null);
  assert.deepEqual(paul.more, ["design", "stability"]);
});

test("the open tab is in the row, even one that cannot compute, and not under More too (#221)", () => {
  const tweezer = unavailableTabs(preset("tweezer"));
  assert.deepEqual(plotsRow(ALL, tweezer, "heating"), { row: ["forces", "potential", "sweep", "spread", "heating"], more: ["design", "radiation", "temperature", "spectrum"] });
  // the setup changed under an open Stability tab: it stays, its panel says why
  assert.deepEqual(plotsRow(ALL, tweezer, "stability").row, ["forces", "potential", "sweep", "spread", "stability"]);
  assert.deepEqual(plotsRow(ALL, tweezer, "sweep").row, ["forces", "potential", "sweep", "spread"]);
});
