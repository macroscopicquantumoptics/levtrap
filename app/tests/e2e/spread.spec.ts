/**
 * #159: "How sure?": each input moved alone, the table fills, the strip shows
 * each frequency's range, and a verdict that flips within the ranges is named.
 */
import { expect, test } from "@playwright/test";
import { open, settled, shot } from "./helpers";

test("the tweezer's frequencies get a range, moved most by the power", async ({ page }) => {
  test.setTimeout(300_000);
  await open(page, "preset=tweezer");
  await settled(page);
  await expect(page.getByTestId("freq-x-also")).toHaveCount(0);
  await page.getByTestId("tab-spread").click();
  await expect(page.getByTestId("spread-inputs")).toContainText("Radius");
  await expect(page.getByTestId("spread-run")).toHaveText("Run (9 solves)");
  await page.getByTestId("spread-run").click();
  await expect(page.getByTestId("spread-run")).toHaveText("Run again", { timeout: 280_000 });
  const fx = page.getByTestId("spread-row-f_x");
  await expect(fx).toContainText("Power");
  // power ±10 % moves f_x by ±5 %: 216 to 239 kHz
  await expect(fx).toContainText("216 kHz – 239 kHz");
  await expect(page.getByTestId("freq-x-also")).toHaveText("216 kHz–239 kHz from power and density");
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
