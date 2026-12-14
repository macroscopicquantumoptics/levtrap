/**
 * The old site's addresses lead to the app (E2, issue #24). The redirect
 * pages are written by scripts/redirects.ts into the static export; the Pages
 * workflow writes them, so these run there (and locally after the script).
 */
import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { partButton, sceneDrawn, settled, showLabels } from "./helpers";
import { LOCAL_API } from "./ports";

const local = `?backend=local&api=${encodeURIComponent(LOCAL_API)}`;
test.skip(!existsSync("out/lens.html"), "no redirect pages in this build (node scripts/redirects.ts out <base>)");

test("the lens-tilt page opens the app on the tilted asphere", async ({ page }) => {
  await page.goto(`lens.html${local}`);
  await expect(page.getByTestId("screen")).toBeVisible();
  await sceneDrawn(page);
  // the scene's labels are off by default since #222: the lens's says which lens it is
  await showLabels(page, true);
  await expect(partButton(page, "lens:0")).toContainText("354330-C · 5 mm beam · tilted 1°");
  // the query came along: the local engine answers
  await settled(page, 60_000);
  await expect(page.getByTestId("engine-status")).toHaveCount(0);
});

test("the preview address of levtrap 2 leads to the main one", async ({ page }) => {
  await page.goto(`next/${local}`);
  await expect(page.getByTestId("screen")).toBeVisible();
  expect(new URL(page.url()).pathname.endsWith("/next/")).toBe(false);
});

test("the retired classic site's address leads to the app", async ({ page }) => {
  await page.goto(`classic/${local}`);
  await expect(page.getByTestId("screen")).toBeVisible();
  expect(new URL(page.url()).pathname.endsWith("/classic/")).toBe(false);
});

test("the redirect pages' icons are in the export (#112)", async ({ page, request }) => {
  await page.goto("./");
  const html = readFileSync("out/next/index.html", "utf8");
  const hrefs = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon)" href="([^"]+)"/g)].map((m) => m[1]);
  expect(hrefs).toHaveLength(3);
  for (const href of hrefs) expect((await request.get(new URL(href, page.url()).href)).status(), href).toBe(200);
});
