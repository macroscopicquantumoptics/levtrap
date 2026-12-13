/** #218: what a newcomer ran into, from the editor. */
import { expect, test } from "@playwright/test";
import { open, selectPart, settled, shot } from "./helpers";

test("the start window's questions are found by search from the editor, and answer A or B on more than depth", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await page.getByTestId("search-open").click();
  await page.getByTestId("search-input").fill("which is better");
  await expect(page.getByTestId("search-results").getByRole("option").first()).toContainText("Which is better, A or B?");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("ask-run")).toBeVisible();
  await page.getByTestId("ask-run").click();
  await expect(page.getByTestId("ask-sentence")).toBeVisible({ timeout: 120_000 });
  const numbers = page.getByTestId("ask-numbers");
  await expect(numbers).toContainText("Deeper");
  await expect(numbers).toContainText("Stiffer");
  await expect(numbers).toContainText("Heats less per swing");
  // the material by the name a newcomer knows, as in the editor
  await expect(page.getByTestId("field-ask-material").locator("option:checked")).toHaveText("SiO₂ (silica, glass)");
  await shot(page, "newcomer-compare-desktop-light");
});

test("the particle's Sweep button is beside Radius, and says Sweep", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await selectPart(page, "particle");
  const sweep = page.getByTestId("sweep-particle-radius");
  await expect(sweep).toHaveText("Sweep");
  await expect(page.getByTestId("sweep-particle-diameter")).toHaveCount(0);
  await expect(page.getByTestId("field-particle-material").locator("option:checked")).toHaveText("SiO₂ (silica, glass)");
  await sweep.click();
  await expect(page.getByTestId("drawer")).toHaveAttribute("data-tab", "sweep");
});
