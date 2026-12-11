import { expect, test } from "@playwright/test";
import { open, selectPart, setField, settled, shot } from "./helpers";

test("the particle's temperature: a tab against the pressure, and a badge once it runs hot (#160)", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  // silica at 1064 nm barely absorbs: no badge
  await expect(page.getByTestId("hot")).toHaveCount(0);
  await page.getByTestId("tab-temperature").click();
  await expect(page.getByTestId("temperature")).toContainText("a lower bound");
  // a particle that absorbs: the badge says how hot, and opens the tab
  await page.getByTestId("tab-temperature").click();
  await selectPart(page, "particle");
  await page.getByTestId("field-particle-material").selectOption("custom");
  await page.getByTestId("advanced").locator("summary").click();
  await setField(page, "particle-k", "2e-4");
  await settled(page);
  const hot = page.getByTestId("hot");
  await expect(hot).toHaveText(/^≥ \d[\d ]* K$/);
  await hot.click();
  await expect(page.getByTestId("drawer")).toHaveAttribute("data-tab", "temperature");
  await shot(page, "temperature-hot-desktop-light");
});

test("in a Paul trap without light there is nothing to heat it", async ({ page }) => {
  await open(page, "preset=paul-linear");
  await expect(page.getByTestId("tab-temperature")).toHaveAttribute("data-why", /no light/);
});
