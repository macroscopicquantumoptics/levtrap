/** #225: To scale leaves the lens out of the drawing; an arrow at the edge points to it and selects it. */
import { expect, test } from "@playwright/test";
import { open, selectPart, settled, shot, showLabels } from "./helpers";

test("to scale, an arrow at the edge points to the ideal lens and opens its settings; none in Sketch", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await expect(page.getByTestId("lens-arrow-0")).toHaveCount(0);
  await page.getByTestId("scale-true").click();
  const arrow = page.getByTestId("lens-arrow-0");
  await expect(arrow).toBeVisible();
  // an ideal lens has no distance to give: its name and the side its light comes from
  await expect(arrow).toHaveText(/^←?Lens→?$/);
  await expect(arrow).toHaveAttribute("title", /an ideal lens has no size or distance/);
  // the light runs along +z, from the left of the default view
  await expect(arrow).toHaveText(/←/);
  await shot(page, "lens-arrow-ideal-desktop-light");
  await arrow.click();
  await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", "lens:0");

  // the labels on: the lens's own label waits at the edge, no arrow besides
  await showLabels(page);
  await expect(arrow).toHaveCount(0);
});

test("to scale, a real asphere's arrow gives its distance from the focus", async ({ page }) => {
  test.setTimeout(150_000);
  await open(page, "preset=tweezer");
  await selectPart(page, "lens:0");
  await page.getByTestId("field-lens0-kind").selectOption("asphere");
  await settled(page);
  await page.getByRole("button", { name: "Close settings" }).click();
  // the sketch draws the asphere: no arrow
  await expect(page.getByTestId("lens-arrow-0")).toHaveCount(0);
  await page.getByTestId("scale-true").click();
  const arrow = page.getByTestId("lens-arrow-0");
  await expect(arrow).toBeVisible();
  // Thorlabs 354330-C: its back focal length, 1.76 mm, is where the aligned lens stands from the focus
  await expect(arrow).toHaveAttribute("data-distance", "1.8 mm");
  await expect(arrow).toContainText("Lens 1.8 mm");
  await shot(page, "lens-arrow-asphere-desktop-light");
  await arrow.click();
  await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", "lens:0");
});
