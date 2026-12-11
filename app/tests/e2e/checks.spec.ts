/** #224: how levtrap is checked, inside the app; a paper's preset says Checked or Differs by the results. */
import { expect, test } from "@playwright/test";
import { open, settled, shot } from "./helpers";

test("the Checks panel lists each paper, and opens its setup", async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, "preset=tweezer");
  await settled(page);
  // the tweezer's paper gives other numbers: the tag says so, with why on hover
  const tag = page.getByTestId("results-check");
  await expect(tag).toHaveText("Differs");
  await expect(tag).toHaveAttribute("data-tone", "differs");

  await page.getByTestId("checks-open").click();
  const panel = page.getByTestId("checks");
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("checks-summary")).toContainText(/\d+ papers compared: \d+ agrees?, \d+ differs?\./);
  await expect(page.getByTestId("checks-repeat")).toContainText("Copy as Python");
  await expect(page.getByTestId("checks-validation")).toHaveAttribute("href", /validation/);
  const illetschek = page.getByTestId("checks-paper-illetschek2026_ws2_dark_trap");
  await expect(illetschek).toHaveAttribute("data-agrees", "true");
  await expect(illetschek.locator("tbody tr").first()).toBeVisible();
  await shot(page, "checks-desktop-light");

  await page.getByTestId("checks-paper-illetschek2026_ws2_dark_trap-open").click();
  await expect(panel).toBeHidden();
  await settled(page);
  await expect(page.getByTestId("results-check")).toHaveText("Checked");
  await expect(page.getByTestId("results")).toContainText("10.4 kHz");

  // the tag opens the panel too; Escape closes it
  await page.getByTestId("results-check").click();
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
});

test("a preset with no paper has no tag, and the panel opens from search and fits a phone", async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, "preset=paul-linear", "phone");
  await settled(page);
  await expect(page.getByTestId("results-check")).toHaveCount(0);
  // on a phone the search is a key away (the bar is narrowed to an icon)
  await page.keyboard.press("Control+k");
  await page.keyboard.type("validation");
  await page.keyboard.press("Enter");
  const panel = page.getByTestId("checks");
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(390);
  await shot(page, "checks-phone-light");
});
