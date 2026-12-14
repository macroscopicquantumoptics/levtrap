import assert from "node:assert/strict";
import { test } from "node:test";
import { unavailableTabs } from "./availability.ts";
import { ALL_TABS, visibleTabs } from "./tabRow.ts";
import { PRESETS } from "../presets.ts";

test("the row holds four tabs, and the rest wait under More", () => {
  const { row, more } = visibleTabs({}, null);
  assert.deepEqual(row, ["forces", "potential", "sweep", "spread"]);
  assert.deepEqual(more, ["design", "radiation", "heating", "temperature", "spectrum", "wavefront", "stability"]);
  assert.equal(row.length + more.length, ALL_TABS.length);
});

test("a tab that cannot compute is not offered", () => {
  const { row, more } = visibleTabs({ radiation: "no light", stability: "no Paul trap" }, null);
  assert.ok(!row.includes("radiation") && !more.includes("radiation"));
  assert.ok(!row.includes("stability") && !more.includes("stability"));
  assert.ok(more.includes("heating"));
});

test("the plot that is open stays visible, in the row, even if it cannot compute or was under More", () => {
  const a = visibleTabs({ stability: "no Paul trap" }, "stability");
  assert.ok(a.row.includes("stability") && !a.more.includes("stability"));
  const b = visibleTabs({}, "heating");
  assert.ok(b.row.includes("heating") && !b.more.includes("heating"));
  assert.deepEqual(b.row.slice(0, 4), ["forces", "potential", "sweep", "spread"]);
});

test("every preset offers its row and at least Find inputs under More", () => {
  for (const p of PRESETS) {
    const { row, more } = visibleTabs(unavailableTabs(p.setup), null);
    assert.equal(row.length, 4, p.id);
    assert.ok(more.includes("design"), p.id);
  }
});
