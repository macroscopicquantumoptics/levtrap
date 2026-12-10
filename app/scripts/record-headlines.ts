/**
 * Writes src/screen/headlines.json: each recorded preset's headline numbers
 * (the verdict, its frequencies and depth, as a share link checks them), with
 * the CHANGELOG entry they date from (#161). Run after `npm run record` when
 * a change moved a preset's numbers, and give `--since "<changelog text>"`.
 * Entries that did not move keep their `since`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { RECORDED } from "../src/screen/recorded.ts";
import { headline } from "../src/screen/files/setupText.ts";

const file = new URL("../src/screen/headlines.json", import.meta.url);
const old = (() => {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as Record<string, { since: string; headline: unknown }>;
  } catch {
    return {};
  }
})();
const at = process.argv.indexOf("--since");
const since = at > 0 ? process.argv[at + 1] : "## 0.1.0";
const out: Record<string, { since: string; headline: unknown }> = {};
for (const [id, result] of Object.entries(RECORDED)) {
  const h = headline(result!);
  const prev = old[id];
  out[id] = prev && JSON.stringify(prev.headline) === JSON.stringify(h) ? prev : { since, headline: h };
}
writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote ${file.pathname}`);
