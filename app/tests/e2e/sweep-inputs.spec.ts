/**
 * #72: the Sweep's inputs: an NA sweep starts from the lens's own NA, and log spacing starts on only over a decade.
 * #120: more inputs, each where it applies.
 */
import { expect, test, type Page } from "@playwright/test";
import { open, settled, shot } from "./helpers";

const numberIn = async (page: Page, id: string) => Number.parseFloat(await page.getByTestId(`field-${id}`).inputValue());

test("a lens given by its waist starts its NA sweep from its own NA, not 0.8", async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, "preset=ws2-bottle");
  await settled(page);
  await page.getByTestId("tab-sweep").click();
  await page.getByTestId("field-sweep-param").selectOption("lens0-NA");
  // the 1.59 µm waist at 1550 nm is NA ≈ 0.30 (OTT's tan mapping): the range is 0.1 to 0.45
  expect(await numberIn(page, "sweep-from")).toBeCloseTo(0.1, 5);
  const to = await numberIn(page, "sweep-to");
  expect(to).toBeGreaterThan(0.4);
  expect(to).toBeLessThan(0.5);
  await expect(page.getByTestId("sweep-log")).not.toBeChecked();
  const count = page.getByTestId("field-sweep-count");
  await count.fill("3");
  await count.press("Enter");
  await page.getByTestId("sweep-run").click();
  await expect(page.getByTestId("sweep-progress")).toContainText("3 solves", { timeout: 200_000 });
  await shot(page, "plot-sweep-na-waist-desktop-light");
});

test("a radius sweep over a decade starts in log, and a 290–310 nm scan is linear", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await page.getByTestId("tab-sweep").click();
  await page.getByTestId("field-sweep-param").selectOption("particle-radius");
  // the default range, ×1/10 to ×10, spans two decades
  await expect(page.getByTestId("sweep-log")).toBeChecked();
  for (const [id, text] of [
    ["sweep-from", "290"],
    ["sweep-to", "310"],
  ]) {
    const field = page.getByTestId(`field-${id}`);
    await field.fill(text);
    await field.press("Enter");
  }
  await expect(page.getByTestId("sweep-log")).not.toBeChecked();
  await shot(page, "sweep-radius-linear-desktop-light");
  // the box still overrides it
  await page.getByTestId("sweep-log").click();
  await expect(page.getByTestId("sweep-log")).toBeChecked();
});

const inputs = async (page: Page) => page.getByTestId("field-sweep-param").locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));

test("#120: the particle's index and density, the second beam's power, the RF voltage and frequency, each where it applies", async ({ page }) => {
  await open(page, "preset=counter");
  await page.getByTestId("tab-sweep").click();
  let ids = await inputs(page);
  for (const id of ["beam1-power", "particle-n", "particle-density"]) expect(ids).toContain(id);
  expect(ids).not.toContain("paul0-rf_voltage");
  await open(page, "preset=paul-linear");
  await page.getByTestId("tab-sweep").click();
  ids = await inputs(page);
  for (const id of ["paul0-rf_voltage", "paul0-rf_frequency", "particle-density"]) expect(ids).toContain(id);
  // no light, so the index does nothing
  expect(ids).not.toContain("particle-n");
  expect(ids).not.toContain("beam1-power");
});

test("#120: an index sweep of the tweezer's sphere starts from its material's n", async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, "preset=tweezer");
  await settled(page);
  await page.getByTestId("tab-sweep").click();
  await page.getByTestId("field-sweep-param").selectOption("particle-n");
  // SiO2 at 1064 nm, n = 1.4496: from 1 to n + 0.5, evenly
  expect(await numberIn(page, "sweep-from")).toBeCloseTo(1, 5);
  expect(await numberIn(page, "sweep-to")).toBeCloseTo(1.9496, 3);
  await expect(page.getByTestId("sweep-log")).not.toBeChecked();
  const count = page.getByTestId("field-sweep-count");
  await count.fill("4");
  await count.press("Enter");
  await page.getByTestId("sweep-run").click();
  await expect(page.getByTestId("sweep-progress")).toContainText("4 solves", { timeout: 200_000 });
  await expect(page.getByTestId("plot-sweep")).toContainText("Particle · refractive index");
  await shot(page, "sweep-index-desktop-light");
});

test("#120: a density sweep of the Paul trap, in kg/m³", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, "preset=paul-linear");
  await settled(page);
  await page.getByTestId("tab-sweep").click();
  await page.getByTestId("field-sweep-param").selectOption("particle-density");
  const count = page.getByTestId("field-sweep-count");
  await count.fill("5");
  await count.press("Enter");
  await page.getByTestId("sweep-run").click();
  await expect(page.getByTestId("sweep-progress")).toContainText("5 solves", { timeout: 100_000 });
  await expect(page.getByTestId("plot-sweep")).toContainText("Particle · density (kg/m³)");
  await shot(page, "sweep-density-paul-desktop-light");
});
