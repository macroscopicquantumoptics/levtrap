import assert from "node:assert/strict";
import { test } from "node:test";
import { PRESETS } from "../screen/presets.ts";
import { withParticle } from "../screen/model.ts";
import { calibrate, nativeSeconds, resetCalibration, sizeParameter, solveEstimate } from "./estimate.ts";

const tweezer = PRESETS.find((p) => p.id === "tweezer")!.setup;

test("ka as levtrap.setup.size_parameter: 2π n a / λ", () => {
  assert.ok(Math.abs(sizeParameter(tweezer) - (2 * Math.PI * 100e-9) / 1064e-9) < 1e-12);
});

test("the native table, linear between rows and flat outside", () => {
  assert.equal(nativeSeconds(0.1), 2.5);
  assert.equal(nativeSeconds(35), 15);
  assert.equal(nativeSeconds(200), 75);
});

test("a quick solve gets no words; a large sphere gets its time and why", () => {
  resetCalibration();
  assert.equal(solveEstimate(tweezer, "pyodide").text, null);
  const big = withParticle(tweezer, { radius: 6e-6 }); // ka ≈ 35
  assert.equal(solveEstimate(big, "pyodide").text, "about 45 s: a large sphere, ka ≈ 35");
  assert.equal(solveEstimate(big, "local").text, "about 15 s: a large sphere, ka ≈ 35");
});

test("the page's own last solve calibrates the next estimate", () => {
  resetCalibration();
  calibrate(tweezer, 25); // ten times the native 2.5 s
  const big = withParticle(tweezer, { radius: 6e-6 });
  assert.equal(solveEstimate(big, "pyodide").text, "about 3 min: a large sphere, ka ≈ 35");
  assert.equal(solveEstimate(tweezer, "pyodide").text, "about 25 s");
  resetCalibration();
});
