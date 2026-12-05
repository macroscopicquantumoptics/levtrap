import assert from "node:assert/strict";
import { test } from "node:test";
import { csvColumn, plotCsv } from "./export.ts";

test("a plot's CSV starts with where its numbers came from (#111)", () => {
  const now = new Date("2026-12-02T10:00:00.000Z");
  const text = plotCsv(["series", "angle from the beam axis [deg]", "value [W/sr]"], [["x-z plane", 0, 1.5e-9]], { engine: "0.1.0", computed: null, recorded: true }, now);
  const [head, header, row] = text.trimEnd().split("\n");
  assert.equal(head, "# levtrap 0.1.0, recorded with the preset (the time of the recording is not kept); exported 2026-12-02T10:00:00.000Z");
  assert.equal(header, "series,angle from the beam axis [deg],value [W/sr]");
  assert.equal(row, "x-z plane,0,1.5e-9");
});

test("a CSV column names its unit: SI, or a pure number's own unit (#119)", () => {
  // the Sweep's depth: the menu says Depth, the axis k_BT with its subscript; the CSV says k_BT in plain text
  assert.equal(csvColumn({ label: "Depth", unit: "", display: { unit: "k_{B}T", factor: 1 } }), "Depth [k_BT]");
  assert.equal(csvColumn({ label: "Reheating", unit: "", display: { unit: "phonons/s", factor: 1 } }), "Reheating [phonons/s]");
  // values in SI: a pressure shown in mbar is written in Pa
  assert.equal(csvColumn({ label: "Pressure", unit: "Pa", display: { unit: "mbar", factor: 100 } }), "Pressure [Pa]");
  assert.equal(csvColumn({ label: "f_{x}", unit: "Hz" }), "fx [Hz]");
  assert.equal(csvColumn({ label: "NA", unit: "" }), "NA [1]");
  assert.equal(csvColumn({ label: "Potential", unit: "", display: { unit: "", factor: 1 } }), "Potential [1]");
});
