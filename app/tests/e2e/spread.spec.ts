/**
 * #159: "How sure?": each input moved alone, the table fills, the strip shows
 * each frequency's range, and a verdict that flips within the ranges is named.
 */
import { expect, test } from "@playwright/test";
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
  test(`after How sure? at ${width} px the verdict, Depth and the ⋯ menu (Pin, More) stay in the window`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height: 800 });
    await page.goto(local("preset=tweezer"));
    await sceneDrawn(page);
    await settled(page);
    await page.getByTestId("tab-spread").click();
    await page.getByTestId("spread-run").click();
    await expect(page.getByTestId("spread-run")).toHaveText("Run again", { timeout: 280_000 });
    await expect(page.getByTestId("freq-z-range")).toBeVisible();
    // Pin and More numbers are in the strip's ⋯ menu (#220)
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
