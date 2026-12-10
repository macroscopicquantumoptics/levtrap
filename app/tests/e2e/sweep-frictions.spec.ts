/** #138: the Sweep runs what was typed, says its limit, shows its numbers, and says where two traps exist. */
import { expect, test } from "@playwright/test";
import { open, shot } from "./helpers";

test("Run applies the values typed, without Enter; the points are cut to the limit beside the field", async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, "preset=tweezer");
  await page.getByTestId("tab-sweep").click();
  await page.getByTestId("field-sweep-param").selectOption("beam0-power");
  await expect(page.getByTestId("sweep-controls")).toContainText("At most 60.");
  // typed, not entered: Run takes them
  await page.getByTestId("field-sweep-from").fill("0.1 W");
  await page.getByTestId("field-sweep-to").fill("0.3 W");
  await page.getByTestId("field-sweep-count").fill("3");
  await page.getByTestId("sweep-run").click();
  await expect(page.getByTestId("sweep-progress")).toContainText("3 solves", { timeout: 150_000 });
  // the numbers under the plot, with the equilibrium and whether it is the same trap
  const table = page.getByTestId("sweep-table");
  await expect(table).toBeVisible();
  await expect(table.locator("tbody tr")).toHaveCount(3);
  await expect(table.locator("tbody tr").first()).toContainText("100 mW");
  await expect(table.locator("tbody tr").last()).toContainText("300 mW");
  await expect(table.locator("tbody tr").nth(1)).toContainText("yes");
  await expect(page.getByTestId("sweep-csv")).toBeVisible();
  // more points than the limit run the limit
  await page.getByTestId("field-sweep-count").fill("100");
  await page.getByTestId("field-sweep-count").press("Enter");
  await expect(page.getByTestId("field-sweep-count")).toHaveValue("60");
});

test("the WS₂ counter-propagating trap: following from 300 nm and a fresh search find two traps at 286 nm", async ({ page }) => {
  test.setTimeout(400_000);
  await open(page, "preset=ws2-counter-bottle");
  await page.getByTestId("tab-sweep").click();
  await page.getByTestId("field-sweep-param").selectOption("particle-radius");
  await page.getByTestId("field-sweep-from").fill("300 nm");
  await page.getByTestId("field-sweep-to").fill("286 nm");
  await page.getByTestId("field-sweep-count").fill("2");
  await page.getByTestId("field-sweep-output").selectOption("scattered");
  await page.getByTestId("sweep-run").click();
  await expect(page.getByTestId("sweep-progress")).toContainText("2 solves", { timeout: 360_000 });
  await expect(page.getByTestId("sweep-progress")).toContainText("two traps exist at 1 value:");
  await expect(page.getByTestId("plot-sweep")).toContainText("two traps");
  const last = page.getByTestId("sweep-table").locator("tbody tr").last();
  await expect(last).toHaveAttribute("data-two", "");
  await expect(last).toContainText("µm");
  await shot(page, "sweep-two-traps-desktop-light");
});
