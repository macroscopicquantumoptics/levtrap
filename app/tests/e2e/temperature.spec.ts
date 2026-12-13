import { expect, test } from "@playwright/test";
import { open, openTab, selectPart, setField, settled, shot } from "./helpers";

test("the particle's temperature: a row of the strip, a tab against the pressure, and a thermometer once it runs hot (#160, #220)", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  // a row of the strip's table
  await expect(page.getByTestId("particle-temperature")).toContainText("Particle temperature");
  // silica at 1064 nm barely absorbs: no thermometer
  await expect(page.getByTestId("hot")).toHaveCount(0);
  // the plot is under the row's More (#221)
  await openTab(page, "temperature");
  // it barely absorbs: said in words, not a flat line at 300 K (#218)
  await expect(page.getByTestId("temperature")).toHaveAttribute("data-negligible", "");
  await expect(page.getByTestId("temperature")).toContainText("No noticeable heating");
  await expect(page.getByTestId("temperature")).toContainText(/at most [\d.]+ µK above the gas/);
  // a particle that absorbs: a thermometer beside its temperature opens the tab
  await page.getByTestId("tab-temperature").click();
  await selectPart(page, "particle");
  await page.getByTestId("field-particle-material").selectOption("custom");
  await page.getByTestId("advanced").locator("summary").click();
  await setField(page, "particle-k", "2e-4");
  await settled(page);
  const hot = page.getByTestId("hot");
  await expect(hot).toBeVisible();
  // an absorbing particle is plotted against the pressure
  await openTab(page, "temperature");
  await expect(page.getByTestId("temperature")).not.toHaveAttribute("data-negligible");
  await expect(page.getByTestId("temperature")).toContainText("a lower bound");
  await page.getByTestId("tab-temperature").click();
  await expect(hot).toHaveAttribute("title", /at least \d[\d ]* K/);
  await expect(page.getByTestId("particle-temperature")).toHaveText(/≥ \d[\d ]* K$/);
  await hot.click();
  await expect(page.getByTestId("drawer")).toHaveAttribute("data-tab", "temperature");
  await shot(page, "temperature-hot-desktop-light");
});

test("in a Paul trap without light there is nothing to heat it: no Temperature plot (#221)", async ({ page }) => {
  await open(page, "preset=paul-linear");
  await page.getByTestId("tabs-more").click();
  await expect(page.getByTestId("tab-stability")).toBeVisible();
  await expect(page.getByTestId("tab-temperature")).toHaveCount(0);
});
