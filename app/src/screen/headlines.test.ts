import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { headline, type Headline } from "./files/setupText.ts";
import { RECORDED } from "./recorded.ts";
import BASELINE from "./headlines.json" with { type: "json" };

const CHANGELOG = readFileSync(new URL("../../../CHANGELOG.md", import.meta.url), "utf8");
const baseline = BASELINE as unknown as Record<string, { since: string; headline: Headline }>;

test("every preset's headline numbers are the baseline's, or the change is in the CHANGELOG (#161)", () => {
  for (const [id, result] of Object.entries(RECORDED)) {
    const entry = baseline[id];
    assert.ok(entry, `${id}: no baseline; run node scripts/record-headlines.ts`);
    assert.deepEqual(
      headline(result!),
      entry.headline,
      `${id}'s headline numbers moved: say so in CHANGELOG.md, then run node scripts/record-headlines.ts --since "<that entry's text>"`,
    );
  }
});

test("every baseline dates from an entry in the CHANGELOG", () => {
  for (const [id, entry] of Object.entries(baseline)) {
    assert.ok(CHANGELOG.includes(entry.since), `${id}: "${entry.since}" is not in CHANGELOG.md`);
  }
});
