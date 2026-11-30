import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { PREVIEW_IMAGE, siteUrl } from "./site.ts";

test("the site's address: the Pages origin plus the base path", () => {
  assert.equal(siteUrl("/levtrap").href, "https://macroscopicquantumoptics.github.io/levtrap/");
  assert.equal(siteUrl("/levtrap/next/").href, "https://macroscopicquantumoptics.github.io/levtrap/next/");
  assert.equal(siteUrl("").href, "https://macroscopicquantumoptics.github.io/");
  assert.equal(siteUrl("/levtrap", "https://example.org/").href, "https://example.org/levtrap/");
  assert.equal(new URL(PREVIEW_IMAGE.path, siteUrl("/levtrap")).href, "https://macroscopicquantumoptics.github.io/levtrap/og-image.png");
});

test("the preview image and the icons are in the repository, at their sizes", () => {
  const png = (path: string) => {
    const url = new URL(path, import.meta.url);
    assert.ok(existsSync(url), path);
    const b = readFileSync(url);
    assert.equal(b.subarray(1, 4).toString(), "PNG", path);
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  };
  assert.deepEqual(png(`../../public/${PREVIEW_IMAGE.path}`), { width: PREVIEW_IMAGE.width, height: PREVIEW_IMAGE.height });
  assert.deepEqual(png("../app/apple-icon.png"), { width: 180, height: 180 });
  assert.ok(existsSync(new URL("../app/icon.svg", import.meta.url)));
  // favicon.ico: an icon directory (reserved 0, type 1) holding PNGs
  const ico = readFileSync(new URL("../../public/favicon.ico", import.meta.url));
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.ok(ico.readUInt16LE(4) >= 1);
  // 16, 32 and 48 px, as its link in layout.tsx says (RGBA: scripts/favicon.test.ts)
  const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico.readUInt8(6 + 16 * i));
  assert.deepEqual(sizes.sort((a, b) => a - b), [16, 32, 48]);
});
