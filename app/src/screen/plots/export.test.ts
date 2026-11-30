import assert from "node:assert/strict";
import { test } from "node:test";
import { plotCsv } from "./export.ts";

test("a plot's CSV starts with where its numbers came from (#111)", () => {
  const now = new Date("2026-12-02T10:00:00.000Z");
  const text = plotCsv(["series", "angle from the beam axis [deg]", "value [W/sr]"], [["x-z plane", 0, 1.5e-9]], { engine: "0.1.0", computed: null, recorded: true }, now);
  const [head, header, row] = text.trimEnd().split("\n");
  assert.equal(head, "# levtrap 0.1.0, recorded with the preset (the time of the recording is not kept); exported 2026-12-02T10:00:00.000Z");
  assert.equal(header, "series,angle from the beam axis [deg],value [W/sr]");
  assert.equal(row, "x-z plane,0,1.5e-9");
});
