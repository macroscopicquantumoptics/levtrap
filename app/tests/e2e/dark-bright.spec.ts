/**
 * #139: is it a dark trap or a bright one, and the recoil ratio Γ/Ω by the
 * dipole formula, in the paper's convention and the physical one: in the
 * verdict, under More and in the Sweep.
 */
import { expect, test } from "@playwright/test";
import { open, settled, shot } from "./helpers";

test("More says the WS2 trap is dark, and gives Γ/Ω in both conventions", async ({ page }) => {
  test.setTimeout(180_000);
  await open(page, "preset=ws2-bottle");
  await settled(page);
  // two beams: the verdict says where the particle sits (folded under the spiral's headline)
  await expect(page.getByTestId("verdict")).toContainText("A dark trap: the particle sits where the light is 1.4 % of its peak.");
  await page.getByTestId("more").click();
  await expect(page.getByTestId("more-numbers")).toContainText("Light at the particle");
  await expect(page.getByTestId("more-illumination")).toHaveText("dark · 1.4 % of the peak");
  await expect(page.getByTestId("more-numbers")).toContainText("Γ/Ω, paper's convention (x, y, z)");
  await expect(page.getByTestId("more-numbers")).toContainText("Γ/Ω, dipole formula (x, y, z)");
  await expect(page.getByTestId("more-recoil-paper")).toHaveText(/^[\d.]+ · [\d.]+ · [\d.]+$/);
  await page.getByTestId("more-recoil-paper").click();
  await expect(page.getByTestId("formula")).toHaveAttribute("data-formula", "recoil-formula");
  await expect(page.getByTestId("explain")).toContainText("P_sca over ED, MD, EQ and MQ without the factor 4");
  await shot(page, "recoil-formula-ws2-desktop-light");
  await page.keyboard.press("Escape");
  await page.getByTestId("more-illumination").click();
  await expect(page.getByTestId("formula")).toHaveAttribute("data-formula", "illumination");
  await expect(page.getByTestId("explain")).toContainText("A dark trap");
});

test("a single tweezer is a bright trap, and its verdict does not say so", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await expect(page.getByTestId("verdict")).toContainText("Stable trap. The particle rests");
  await page.getByTestId("more").click();
  await expect(page.getByTestId("more-illumination")).toHaveText(/^bright · 9\d % of the peak$/);
});

test("the Sweep marks each dark value and plots the light at the particle and Γ/Ω", async ({ page }) => {
  test.setTimeout(420_000);
  await open(page, "preset=ws2-bottle");
  await settled(page);
  await page.getByTestId("tab-sweep").click();
  await page.getByTestId("field-sweep-param").selectOption("environment-pressure");
  const count = page.getByTestId("field-sweep-count");
  await count.fill("2");
  await count.press("Enter");
  await page.getByTestId("sweep-run").click();
  await expect(page.getByTestId("sweep-progress")).toContainText("2 solves", { timeout: 400_000 });
  await page.getByTestId("field-sweep-output").selectOption("illumination");
  await expect(page.getByTestId("sweep-progress")).toContainText("dark at 2 of 2 (dots)");
  await expect(page.getByTestId("plot-sweep").locator("path[data-series]")).toHaveCount(1);
  await expect(page.getByTestId("plot-sweep-dot")).toHaveCount(2);
  for (const id of ["recoil-ratio", "recoil-ratio-paper", "recoil-ratio-dipole"]) {
    await page.getByTestId("field-sweep-output").selectOption(id);
    await expect(page.getByTestId("plot-sweep").locator("path[data-series]")).toHaveCount(3);
    await expect(page.getByTestId("plot-sweep-dot")).toHaveCount(6);
  }
  await shot(page, "plot-sweep-dark-desktop-light");
});
