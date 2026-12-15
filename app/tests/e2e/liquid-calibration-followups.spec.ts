/**
 * Follow-ups to #143 and #144: in a liquid the strip headlines the corner
 * frequency; glycerol and another liquid's density are offered; My trap's
 * range over a real objective is taken at the power typed, not the fitted one.
 */
import { expect, test } from "@playwright/test";
import { open, selectPart, setField, settled, shot } from "./helpers";

test("in water the strip shows the corner frequencies, with the stiffness beside them", async ({ page }) => {
  await open(page, "preset=water-bead");
  await settled(page);
  for (const axis of ["x", "y", "z"]) {
    await expect(page.getByTestId(`corner-${axis}`)).toContainText(/Hz/);
    await expect(page.getByTestId(`corner-${axis}-also`)).toHaveText(/^κ [\d.]+ pN\/nm$/);
  }
  await page.getByTestId("corner-x").click();
  await expect(page.getByTestId("explain")).toContainText("Corner frequency along x, in water");
  await shot(page, "liquid-corner-desktop-light");
});

test("glycerol is a medium, and another liquid takes a density", async ({ page }) => {
  test.setTimeout(180_000);
  await open(page, "preset=water-bead");
  await selectPart(page, "environment");
  await page.getByTestId("field-environment-medium").selectOption("glycerol");
  await expect(page.getByTestId("field-environment-medium_index")).toHaveValue("1.47");
  await settled(page);
  await expect(page.getByTestId("corner-x")).toContainText(/Hz/);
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

// #272: reproduce a paper. Tebbenjohanns et al. 2021 (#270) with the power at the focus and the lens's filling
// not stated, calibrated on the measured f_x: f_y and f_z within 5 % with the default lens, ratios first
test("reproduce a paper: Tebbenjohanns et al. calibrated on f_x gives f_y and f_z within 5 %", async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, "preset=tweezer");
  await settled(page);
  // from the start window: a paper of one's own is reproduced from its table
  await page.getByTestId("file-menu").click();
  await page.getByTestId("open-presets").click();
  await page.getByTestId("presets-reproduce").click();
  await expect(page.getByTestId("presets")).toBeHidden();
  await expect(page.getByTestId("mytrap-paper")).toBeVisible();
  await page.getByTestId("mytrap-example").click();
  await expect(page.getByTestId("mt-power-unstated")).toBeChecked();
  await expect(page.getByTestId("mt-lens-unstated")).toBeChecked();
  await expect(page.getByTestId("field-mt-power")).toBeDisabled();
  await page.getByTestId("mytrap-reproduce").click();
  const table = page.getByTestId("mytrap-comparison");
  await expect(table).toBeVisible({ timeout: 200_000 });
  // ratios first, then the frequencies; f_x is the calibration, not a prediction
  const rows = table.locator("tbody tr");
  await expect(rows.first()).toHaveAttribute("data-testid", "mytrap-row-f_y/f_x");
  await expect(page.getByTestId("mytrap-row-f_x")).toHaveAttribute("data-calibrated", "true");
  await expect(page.getByTestId("mytrap-row-f_x")).toContainText("calibrated");
  for (const axis of ["y", "z"]) {
    const diff = await page.getByTestId(`mytrap-row-f_${axis}`).locator("td").last().textContent();
    const value = Number(diff!.replace("−", "-").replace(/[ %+]/g, ""));
    expect(Math.abs(value), `f_${axis}: ${diff}`).toBeLessThan(5);
  }
  await expect(table).toContainText("Over the lens models");
  await expect(table).toContainText("they do not depend on the power");
  await shot(page, "mytrap-paper-desktop-light");
  // used: the screen holds the calibrated setup, says the power is fitted, and How sure? has the lens model on
  await page.getByTestId("mytrap-load").click();
  await expect(page.getByTestId("mytrap")).toBeHidden();
  await expect(page.getByTestId("freq-x")).toContainText("202");
  await page.getByTestId("tab-spread").click();
  await expect(page.getByTestId("spread-lens-unknown")).toBeChecked();
  // and the paper's entry in Checks is one click away
  await page.getByTestId("file-menu").click();
  await page.getByTestId("open-mytrap").click();
  await page.getByTestId("mytrap-example").click();
  await page.getByTestId("mytrap-reproduce").click();
  await page.getByTestId("mytrap-checks").click({ timeout: 200_000 });
  await expect(page.getByTestId("checks")).toBeVisible();
});
