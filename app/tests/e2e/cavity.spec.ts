/**
 * #120: a cavity driven by coherent scattering. It is added from the
 * add-field menu across the tweezer, drawn in the scene, edited in its
 * inspector, and its numbers (coupling, cooling, occupation) come under More.
 */
import { expect, test } from "@playwright/test";
import { drawnPart, open, setField, settled, shot, inStripMenu } from "./helpers";

test("a cavity cools the tweezer's motion, and heats it above its resonance", async ({ page }) => {
  test.setTimeout(180_000);
  await open(page, "preset=tweezer");
  await settled(page);
  await page.getByTestId("add-field").click();
  await page.getByTestId("add-cavity").click();
  const inspector = page.getByTestId("inspector");
  await expect(inspector).toHaveAttribute("data-part", "field:1");
  await expect(inspector).toContainText("An optical cavity the particle scatters light into");
  await expect(page.getByTestId("field-cavity1-finesse")).toHaveValue("73000");
  await expect(inspector).toContainText("Linewidth κ/2π = 192 kHz.");
  await settled(page);
  await expect(page.getByTestId("verdict")).toHaveAttribute("title", /^Stable trap\./);
  await expect(drawnPart(page, "field:1")).toHaveCount(1);

  await inStripMenu(page, "more");
  const more = page.getByTestId("more-numbers");
  await expect(more).toContainText("Cavity coupling g/2π (x, y, z)");
  await expect(more).toContainText("Occupation with the cavity (x, y, z)");
  // the default beam is polarised along x, so the cavity runs along y: the motion along y is cooled
  await page.getByTestId("more-cavity-cooling").click();
  await expect(page.getByTestId("formula")).toHaveAttribute("data-formula", "cavity-cooling");
  await expect(page.getByTestId("explain")).toContainText("phonons scattered out, along y");
  await shot(page, "cavity-cooling-desktop-light");
  await page.keyboard.press("Escape");

  // above the resonance the cavity heats: the engine says so
  await setField(page, "cavity1-detuning", "315 kHz");
  await settled(page);
  await expect(page.getByTestId("verdict")).toContainText("The cavity heats the motion along y: the laser is above the cavity's resonance.");
});

test("removing the beam takes its cavity with it", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.getByTestId("add-field").click();
  await page.getByTestId("add-cavity").click();
  await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", "field:1");
  await page.getByTestId("add-field").click();
  await expect(page.getByTestId("add-cavity")).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.getByTestId("scene").locator('button[data-part="field:0"]').first().click();
  await page.getByTestId("remove-field").click();
  await expect(drawnPart(page, "field:1")).toHaveCount(0);
  await page.getByTestId("add-field").click();
  await expect(page.getByTestId("add-cavity")).toBeDisabled(); // no beam to drive it
});

test("the add-field menu stays in an 800 x 600 window with the plots drawer open (#130)", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.setViewportSize({ width: 800, height: 600 });
  await page.getByTestId("tab-forces").click();
  await expect(page.getByTestId("drawer")).toHaveAttribute("data-tab", "forces");
  await page.getByTestId("add-field").click();
  const menu = page.getByRole("menu", { name: "Add a field" });
  await expect(menu).toBeVisible();
  const box = (await menu.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(600);
  // the first and the last entries can be reached
  await expect(page.getByTestId("add-counter-beam")).toBeInViewport();
  await page.getByTestId("add-cavity").scrollIntoViewIfNeeded();
  await expect(page.getByTestId("add-cavity")).toBeInViewport();
  await shot(page, "add-field-800x600-drawer");
});
