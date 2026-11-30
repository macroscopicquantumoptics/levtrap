import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Turbopack decodes favicon.ico and fails the build on a PNG entry that is not RGBA (#112)
test("favicon.ico holds 16, 32 and 48 px RGBA PNG images", () => {
  const ico = readFileSync(new URL("../public/favicon.ico", import.meta.url));
  assert.equal(ico.readUInt16LE(2), 1, "an icon, not a cursor");
  const n = ico.readUInt16LE(4);
  const sizes: number[] = [];
  for (let i = 0; i < n; i++) {
    const e = 6 + 16 * i;
    const size = ico.readUInt32LE(e + 8);
    const png = ico.subarray(ico.readUInt32LE(e + 12), ico.readUInt32LE(e + 12) + size);
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    assert.equal(png.readUInt8(25), 6, `entry ${i}: colour type 6 (RGBA)`);
    assert.equal(png.readUInt32BE(16), ico.readUInt8(e) || 256);
    sizes.push(png.readUInt32BE(16));
  }
  assert.deepEqual(sizes.sort((a, b) => a - b), [16, 32, 48]);
});
