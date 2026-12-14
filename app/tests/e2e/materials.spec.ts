/**
 * The particle materials added for #112: diamond, polystyrene and silicon
 * nitride, each with n, k, density and a source, shown as soon as picked;
 * and gallium phosphide (#120).
 */
import { expect, test } from "@playwright/test";
import { open, selectPart, settled, shot } from "./helpers";

test("diamond, polystyrene and Si3N4 are in the material list with their values", async ({ page }) => {
  await open(page, "preset=tweezer");
  await selectPart(page, "particle");
  const material = page.getByTestId("field-particle-material");
  const options = await material.locator("option").allTextContents();
  // by formula, with the name a newcomer knows where it has one (#218)
  for (const name of ["Diamond", "Polystyrene", "Si₃N₄ (silicon nitride)", "Custom"]) expect(options).toContain(name);
  const inspector = page.getByTestId("inspector");
  // the tweezer's beam is 1064 nm
  await material.selectOption("Diamond");
  await expect(inspector).toContainText("n = 2.390");
  await expect(inspector).toContainText("3515 kg/m³");
  await expect(inspector).toContainText("Philipp and Taft (1964)");
  await material.selectOption("Polystyrene");
  await expect(inspector).toContainText("n = 1.569");
  await expect(inspector).toContainText("1050 kg/m³");
  await expect(inspector).toContainText("Zhang et al.");
  await material.selectOption("Si3N4");
  await expect(inspector).toContainText("n = 2.011");
  await expect(inspector).toContainText("3170 kg/m³");
  await expect(inspector).toContainText("Luke et al.");
});

test("GaP is in the material list, with Bond's index at 1064 nm (#120)", async ({ page }) => {
  await open(page, "preset=tweezer");
  await selectPart(page, "particle");
  const material = page.getByTestId("field-particle-material");
  expect(await material.locator("option").allTextContents()).toContain("GaP (gallium phosphide)");
  const inspector = page.getByTestId("inspector");
  // the tweezer's beam is 1064 nm
  await material.selectOption("GaP");
  await expect(inspector).toContainText("n = 3.106");
  await expect(inspector).toContainText("4138 kg/m³");
  await expect(inspector).toContainText("Bond");
  await expect(inspector).toContainText("Khmelevskaia et al.");
  // the strip with the GaP sphere's numbers, not the silica one's greyed
  await settled(page);
  await shot(page, "materials-gap-desktop-light");
});
