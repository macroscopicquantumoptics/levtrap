/**
 * Follow-ups to #143 and #144: in a liquid the strip headlines the stiffness, the corner
 * frequency under it (#220); glycerol and another liquid's density are offered; My trap's
 * range over a real objective is taken at the power typed, not the fitted one.
 */
import { expect, test } from "@playwright/test";
import { open, selectPart, setField, settled, shot } from "./helpers";

test("in water the strip shows the stiffness, with the corner frequency under each (#220)", async ({ page }) => {
  await open(page, "preset=water-bead");
  await settled(page);
  await expect(page.getByTestId("results-title")).toHaveText("Stiffness");
  for (const axis of ["x", "y", "z"]) {
    await expect(page.getByTestId(`stiffness-${axis}`)).toContainText("pN/nm");
    await expect(page.getByTestId(`stiffness-${axis}-under`)).toHaveText(/^corner [\d.]+ k?Hz$/);
  }
  await page.getByTestId("stiffness-x").click();
  await expect(page.getByTestId("explain")).toContainText("Stiffness along x, in water");
  await shot(page, "liquid-corner-desktop-light");
});

test("glycerol is a medium, and another liquid takes a density", async ({ page }) => {
  test.setTimeout(180_000);
  await open(page, "preset=water-bead");
  await selectPart(page, "environment");
  await page.getByTestId("field-environment-medium").selectOption("glycerol");
  await expect(page.getByTestId("field-environment-medium_index")).toHaveValue("1.47");
  await settled(page);
  await expect(page.getByTestId("stiffness-x-under")).toContainText(/Hz/);
  await page.getByTestId("field-environment-medium").selectOption("other");
  await expect(page.getByTestId("field-environment-liquid_density")).toHaveValue("1000");
  await setField(page, "environment-liquid_density", "1100");
  await settled(page);
  await expect(page.getByTestId("verdict")).not.toContainText("invalid");
});

test("after a calibration, the range is taken at the power typed", async ({ page }) => {
  test.setTimeout(180_000);
  await open(page, "preset=tweezer");
  await settled(page);
  await page.getByTestId("file-menu").click();
  await page.getByTestId("open-mytrap").click();
  await setField(page, "mt-frequency", "100");
  await page.getByTestId("mytrap-calibrate").click();
  await expect(page.getByTestId("mytrap-calibrated")).toContainText("The power is fitted", { timeout: 120_000 });
  await expect(page.getByTestId("mytrap-range-typed")).toContainText("At the power typed, 200 mW, not the fitted one");
  // the nine solves of the range itself are checked in mytrap.test.ts (a stand-in engine) and test_calibrate.py
  await expect(page.getByTestId("mytrap-range")).toBeEnabled();
  await shot(page, "mytrap-range-typed-desktop-light");
});
