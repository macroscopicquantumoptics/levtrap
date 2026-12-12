import { expect, test } from "@playwright/test";
import { open, selectPart, setField, settled, shot, openPlot } from "./helpers";

test("the particle's temperature: a row of the strip, a tab against the pressure, and a mark once it runs hot (#160, #220)", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  // a row of the strip's table, that explains itself
  await expect(page.getByTestId("particle-temperature")).toContainText("Particle temperature");
  await page.getByTestId("particle-temperature").click();
  await expect(page.getByTestId("explain")).toContainText("At least how hot");
  await page.keyboard.press("Escape");
  // silica at 1064 nm barely absorbs: no mark
  await expect(page.getByTestId("hot")).toHaveCount(0);
  await openPlot(page, "temperature");
  await expect(page.getByTestId("temperature")).toContainText("a lower bound");
  // a particle that absorbs: the badge says how hot, and opens the tab
  await openPlot(page, "temperature");
  await selectPart(page, "particle");
  await page.getByTestId("field-particle-material").selectOption("custom");
  await page.getByTestId("advanced").locator("summary").click();
  await setField(page, "particle-k", "2e-4");
  await settled(page);
  const hot = page.getByTestId("hot");
  await expect(hot).toBeVisible();
  await expect(page.getByTestId("particle-temperature")).toHaveText(/≥ \d[\d ]* K$/);
  await hot.click();
  await expect(page.getByTestId("drawer")).toHaveAttribute("data-tab", "temperature");
  await shot(page, "temperature-hot-desktop-light");
});

test("in a Paul trap without light there is nothing to heat it: no Temperature plot (#221)", async ({ page }) => {
  await open(page, "preset=paul-linear");
  await page.getByTestId("tab-more").click();
  await expect(page.getByTestId("tab-stability")).toBeVisible();
  await expect(page.getByTestId("tab-temperature")).toHaveCount(0);
});
