/**
 * #159: "How sure?": each input moved alone, the table fills, the strip shows
 * each frequency's range, and a verdict that flips within the ranges is named.
 */
import { expect, test } from "@playwright/test";
import type { Setup } from "../../src/engine/types.ts";
import { linkFragment } from "../../src/screen/files/setupText.ts";
import { LENS_NOTE } from "../../src/screen/plots/spread.ts";
import { expectNoSidewaysScroll, local, open, sceneDrawn, settled, shot } from "./helpers";

test("the tweezer's frequencies get a range, moved most by the power", async ({ page }) => {
  test.setTimeout(300_000);
  await open(page, "preset=tweezer");
  await settled(page);
  await expect(page.getByTestId("freq-x-range")).toHaveCount(0);
  await page.getByTestId("tab-spread").click();
  await expect(page.getByTestId("spread-inputs")).toContainText("Radius");
  await expect(page.getByTestId("spread-run")).toHaveText("Run (9 solves)");
  await page.getByTestId("spread-run").click();
  await expect(page.getByTestId("spread-run")).toHaveText("Run again", { timeout: 280_000 });
  const fx = page.getByTestId("spread-row-f_x");
  await expect(fx).toContainText("Power");
  // power ±10 % moves f_x by ±5 %: 216 to 239 kHz
  await expect(fx).toContainText("216 kHz – 239 kHz");
  // under the number, the unit once; what moves it most on hover (#215)
  await expect(page.getByTestId("freq-x-range")).toHaveText("216–239 kHz");
  await expect(page.getByTestId("freq-x-range")).toHaveAttribute("title", "216–239 kHz, moved most by power and density (How sure?)");
  await expect(page.getByTestId("spread-flips")).toHaveCount(0);
  await shot(page, "spread-tweezer-desktop-light");
});

test("the WS2 bottle is on a knife edge in radius", async ({ page }) => {
  test.setTimeout(400_000);
  await open(page, "preset=ws2-bottle");
  await settled(page);
  await page.getByTestId("tab-spread").click();
  await page.getByTestId("spread-run").click();
  await expect(page.getByTestId("spread-flips")).toContainText("With a 5 % smaller sphere the particle is not held.", { timeout: 380_000 });
  await expect(page.getByTestId("spread-run")).toHaveText("Run again", { timeout: 380_000 });
  await expect(page.getByTestId("spread-row-f_x").locator("li").first()).toContainText("Radius: no trap to no trap");
  await expect(page.getByTestId("spread-inputs")).toContainText("upper bound");
});

// #215: the ranges sit under their numbers, so the strip keeps to the window and the verdict stays in view
for (const width of [1024, 1280]) {
  test(`after How sure? at ${width} px the verdict, Depth and the strip's menu stay in the window`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height: 800 });
    await page.goto(local("preset=tweezer"));
    await sceneDrawn(page);
    await settled(page);
    await page.getByTestId("tab-spread").click();
    await page.getByTestId("spread-run").click();
    await expect(page.getByTestId("spread-run")).toHaveText("Run again", { timeout: 280_000 });
    await expect(page.getByTestId("freq-z-range")).toBeVisible();
    for (const id of ["verdict", "depth", "strip-menu", "freq-x-range", "freq-z-range"]) {
      const box = (await page.getByTestId(id).boundingBox())!;
      expect(box.x, id).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, id).toBeLessThanOrEqual(width);
    }
    // the screen never scrolls sideways, nor the page
    expect(await page.getByTestId("screen").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await expectNoSidewaysScroll(page);
    // and it stays so on another tab
    await page.getByTestId("tab-forces").click();
    expect(await page.getByTestId("screen").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await shot(page, `spread-strip-${width}`);
  });
}

// #273: Tebbenjohanns et al. 2021 (#270) states the lens's NA, not how it is filled: with the lens not stated,
// f_z is a range between the two lens models, and it holds the measured 77.6 kHz
const TEBBENJOHANNS = {
  version: 1,
  particle: { radius: 5.3e-8, n: 1.45, k: 0, density: 2200 },
  environment: { pressure: 3e-7, temperature: 44, gas: "air", medium_index: 1 },
  trap: { fields: [{ kind: "beam", id: "beam1", wavelength: 1.55e-6, power: 1.2, focus: { kind: "lens", NA: 0.75 }, mode: { type: "lg", indices: [0, 0] }, polarisation: "x" }] },
} as Setup;

test("lens not stated: How sure? adds the lens model, and f_z's range holds the measured 77.6 kHz", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto(local() + linkFragment(TEBBENJOHANNS));
  await sceneDrawn(page);
  await settled(page);
  await page.getByTestId("tab-spread").click();
  await expect(page.getByTestId("spread-run")).toHaveText("Run (9 solves)");
  await page.getByTestId("spread-lens-unknown").check();
  await expect(page.getByTestId("spread-inputs")).toContainText("Lens model the Gaussian of the NA (as given) against the ideal objective filled to 0.7 to 1");
  await expect(page.getByTestId("spread-lens")).toHaveAttribute("title", LENS_NOTE);
  await expect(page.getByTestId("spread-run")).toHaveText("Run (11 solves)");
  await page.getByTestId("spread-run").click();
  await expect(page.getByTestId("spread-run")).toHaveText("Run again", { timeout: 280_000 });
  // f_z: 96.5 kHz with the Gaussian of the NA, 50.3 to 60.8 kHz with the ideal objective filled to 0.7 to 1, moved
  // most by the lens model; with the power's ±10 % the range runs to 101 kHz
  const fz = page.getByTestId("spread-row-f_z");
  await expect(fz).toContainText("96.5 kHz50.3 kHz – 101 kHz");
  await expect(fz.locator("li").first()).toHaveText("Lens model: 50.3 kHz to 60.8 kHz");
  await expect(page.getByTestId("freq-z-range")).toHaveText("50.3–101 kHz");
  await expect(page.getByTestId("freq-z-range")).toHaveAttribute("title", new RegExp(`moved most by lens model.*${LENS_NOTE.replace(/[.']/g, ".")}`));
  // the ratios too: f_y/f_z from 3.10 to 3.76 holds the measured 3.21
  await expect(page.getByTestId("spread-row-f_y/f_z")).toContainText("3.10 – 3.76");
  await shot(page, "spread-lens-unknown-desktop-light");
  // unticked, the lens model is gone again
  await page.getByTestId("spread-lens-unknown").uncheck();
  await expect(page.getByTestId("spread-inputs")).not.toContainText("Lens model");
});
