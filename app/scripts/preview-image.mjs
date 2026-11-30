/**
 * Make the link-preview picture and the icons (#112), from the app itself:
 *
 *   public/og-image.png   1200 × 630: the tweezer preset as the scene draws it
 *   src/app/apple-icon.png 180 × 180, public/favicon.ico 32/16/48: src/app/icon.svg drawn
 *   ../docs/screenshot.png 1280 × 800: the whole screen on the tweezer preset, for the README
 *
 * Build and serve the app first, and the local engine (so the screen says
 * where its numbers came from), then point this at them:
 *   BASE_PATH=/levtrap/next npx next build --webpack
 *   node scripts/serve-static.mjs out 4391 /levtrap/next
 *   PYTHONPATH=../src python3 ../scripts/devserver.py 8799
 *   node scripts/preview-image.mjs http://127.0.0.1:4391/levtrap/next/ http://127.0.0.1:8799/api
 *
 * Run again when the scene's look changes. The files are committed.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const root = new URL("../", import.meta.url);
const [site, api] = process.argv.slice(2);
if (!site || !api) throw new Error("usage: node scripts/preview-image.mjs <url of the served app> <url of the local engine's api>");
const tweezer = new URL(`?preset=tweezer&backend=local&api=${encodeURIComponent(api)}`, site).href;

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});

// the icon, drawn at each size; `square` without the rounded corners (iOS rounds them itself, and fills
// transparent corners with black)
async function iconPng(size, square = false) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  let svg = readFileSync(new URL("src/app/icon.svg", root), "utf8");
  if (square) svg = svg.replace(/ rx="[^"]*"/, "");
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}" width="${size}" height="${size}">`);
  const png = await page.screenshot({ omitBackground: true });
  await page.close();
  return png;
}
writeFileSync(new URL("src/app/apple-icon.png", root), await iconPng(180, true));
// favicon.ico: an icon directory of PNG images (Vista and later read PNG entries), 32 px (a tab on
// a high-density screen) first. Turbopack only decodes RGBA PNG entries: check the colour type
// (byte 25 of each PNG is 6) if you regenerate it; public/favicon.ico is linked from layout.tsx.
const sizes = [32, 16, 48];
const pngs = await Promise.all(sizes.map(iconPng));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((size, i) => {
  const e = 6 + 16 * i;
  header.writeUInt8(size, e);
  header.writeUInt8(size, e + 1);
  header.writeUInt8(0, e + 2);
  header.writeUInt8(0, e + 3);
  header.writeUInt16LE(1, e + 4);
  header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(pngs[i].length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += pngs[i].length;
});
writeFileSync(new URL("public/favicon.ico", root), Buffer.concat([header, ...pngs]));

// the preview: the scene of the tweezer preset (recorded results, no engine), light theme
const W = 1200;
const H = 630;
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
await page.goto(tweezer);
await page.getByTestId("scene").waitFor();
await page.waitForFunction(() => /^(webgl|svg)$/.test(document.querySelector('[data-testid="scene"]')?.getAttribute("data-renderer") ?? ""));
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(1500);
const box = await page.getByTestId("scene").boundingBox();
if (!box || box.width < W || box.height < H) throw new Error(`the scene is smaller than ${W} × ${H}: ${JSON.stringify(box)}`);
// centred on the scene, where the focus is drawn
const clip = { x: Math.round(box.x + (box.width - W) / 2), y: Math.round(box.y + (box.height - H) / 2), width: W, height: H };
writeFileSync(new URL("public/og-image.png", root), await page.screenshot({ clip }));
await page.close();

// the README's picture: the whole screen, as a first look at the app shows it
const screen = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
await screen.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
await screen.goto(tweezer);
await screen.getByTestId("scene").waitFor();
await screen.waitForFunction(() => /^(webgl|svg)$/.test(document.querySelector('[data-testid="scene"]')?.getAttribute("data-renderer") ?? ""));
await screen.getByText("Recorded from the engine for this preset").waitFor();
await screen.evaluate(() => document.fonts.ready);
await screen.waitForTimeout(1500);
writeFileSync(new URL("../docs/screenshot.png", root), await screen.screenshot());
await browser.close();
console.log("wrote public/og-image.png, src/app/apple-icon.png, public/favicon.ico, ../docs/screenshot.png");
