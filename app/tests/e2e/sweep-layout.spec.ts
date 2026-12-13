/**
 * #216: the sweep's numbers sit under its plot, never over it, at the drawer's
 * default height; and the jumps get one label, not one each.
 */
import { expect, test } from "@playwright/test";
import { local, sceneDrawn, settled, shot } from "./helpers";

test("a radius sweep at the default drawer height: the table is under the plot, the jumps share a label", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(local("preset=tweezer"));
  await sceneDrawn(page);
  await settled(page);
  await page.getByTestId("tab-sweep").click();
  await page.getByTestId("field-sweep-param").selectOption("particle-radius");
  await page.getByTestId("field-sweep-from").fill("10 nm");
  await page.getByTestId("field-sweep-to").fill("1000 nm");
  await page.getByTestId("sweep-run").click();
  await expect(page.getByTestId("sweep-progress")).toContainText("13 solves · the trap jumped", { timeout: 380_000 });

  const plot = (await page.getByTestId("plot-sweep-chart").boundingBox())!;
  const table = (await page.getByTestId("sweep-table").boundingBox())!;
  expect(plot.height).toBeGreaterThanOrEqual(120);
  // the table starts below the plot's bottom edge
  expect(table.y).toBeGreaterThanOrEqual(plot.y + plot.height);
  // and it is reached by scrolling the tab, not hidden
  await page.getByTestId("sweep-csv").scrollIntoViewIfNeeded();
  await expect(page.getByTestId("sweep-csv")).toBeInViewport();

  // several jumps: one label for them all, on the first line
  const labels = await page.getByTestId("plot-sweep-marker").locator("text").allTextContents();
  expect(labels.filter((t) => /jump/.test(t))).toEqual([expect.stringMatching(/^\d+ jumps$/)]);
  await page.getByTestId("plot-sweep-chart").scrollIntoViewIfNeeded();
  await shot(page, "sweep-layout-default-drawer");
});
