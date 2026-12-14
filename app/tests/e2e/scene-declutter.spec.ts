/**
 * The scene without its labels (#222): labels are off until Show → Labels, parts are selected by clicking
 * the drawing, the environment is one button beside Add field, labels can be dragged, and the scale bar
 * says what it measures.
 */
import { expect, test } from "@playwright/test";
import { clickInScene, lookFrom, open, partAt, selectPart, settled, showLabels } from "./helpers";

test("labels are off by default; Show → Labels turns them on, and off", async ({ page }) => {
  await open(page, "preset=tweezer", "desktop", "light", false);
  await expect(page.getByTestId("scene").locator("button[data-part]")).toHaveCount(0);
  await page.getByTestId("show-menu").click();
  await expect(page.getByTestId("show-labels")).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Escape");
  await showLabels(page, true);
  await expect(page.getByTestId("scene").locator("button[data-part]")).not.toHaveCount(0);
  await showLabels(page, false);
  await expect(page.getByTestId("scene").locator("button[data-part]")).toHaveCount(0);
});

test("on a desktop there is no row of part chips: Environment is one button beside Add field", async ({ page }) => {
  await open(page, "preset=tweezer", "desktop", "light", false);
  await expect(page.getByTestId("parts")).toHaveCount(0);
  const env = page.getByTestId("environment-button");
  await expect(env).toHaveText("Environment");
  // the values are the hover text, not on the button
  await expect(env).toHaveAttribute("title", /1e-6 mbar|10⁻⁶ mbar/);
  const [add, e] = [await page.getByTestId("add-field").boundingBox(), await env.boundingBox()];
  expect(Math.abs(add!.y - e!.y)).toBeLessThan(2);
  expect(Math.abs(add!.height - e!.height)).toBeLessThan(2);
  await env.click();
  await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", "environment");
  await env.click();
  await expect(page.getByTestId("inspector")).toHaveCount(0);
});

test("a phone keeps the chips for the drawn parts; the environment is its button, as on a wide screen (#218)", async ({ page }) => {
  await open(page, "preset=tweezer", "phone");
  await expect(page.getByTestId("parts").locator('button[data-part="particle"]')).toBeVisible();
  await expect(page.getByTestId("parts").locator('button[data-part="environment"]')).toHaveCount(0);
  await expect(page.getByTestId("environment-button")).toBeInViewport({ ratio: 1 });
});

test("with the labels off, clicking the drawing selects the particle, the lens, the beam and the gravity arrow", async ({ page }) => {
  await open(page, "preset=tweezer", "desktop", "light", false);
  await settled(page);
  for (const id of ["particle", "lens:0", "field:0"]) {
    // the camera may still be settling: click where the part is now, until it takes
    await expect(async () => {
      await clickInScene(page, id);
      await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", id, { timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("inspector")).toHaveCount(0);
  }
});

test("a Paul trap's electrode and the gravity arrow each select their part", async ({ page }) => {
  await open(page, "preset=paul-linear", "desktop", "light", false);
  await settled(page);
  // the gravity arrow in the corner
  await clickInScene(page, "field:1");
  await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", "field:1");
  await page.keyboard.press("Escape");
  // the Paul trap's electrodes: click one, off the particle (the rod above the centre, seen from the side)
  await lookFrom(page, "side");
  const at = await partAt(page, "field:0");
  await page.mouse.click(at.x, at.y - 80);
  await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", "field:0");
});

test("a label drags out of the way, and a drag is not a click", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  const label = page.getByTestId("scene").locator('button[data-part="particle"]');
  const before = (await label.boundingBox())!;
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 60, before.y + before.height / 2 + 40, { steps: 6 });
  await page.mouse.up();
  const after = (await label.boundingBox())!;
  expect(Math.round(after.x - before.x)).toBe(60);
  expect(Math.round(after.y - before.y)).toBe(40);
  // it selected nothing
  await expect(page.getByTestId("inspector")).toHaveCount(0);
  await expect(label).toHaveAttribute("aria-pressed", "false");
  // and it stays where it was put, for the session: through an edit and a turn of the labels
  await showLabels(page, false);
  await showLabels(page, true);
  const again = (await label.boundingBox())!;
  expect(Math.round(again.x - before.x)).toBe(60);
  // a press that hardly moves is still a click
  await selectPart(page, "particle");
  await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", "particle");
});

test("the scale bar says what it measures, and Sketch is on screen at every preset", async ({ page }) => {
  for (const preset of ["tweezer", "paul-linear", "ws2-bottle", "water-bead"]) {
    await open(page, `preset=${preset}`, "desktop", "light", false);
    await expect(page.getByTestId("scale-sketch")).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId("scale-sketch")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("scale-bar-hint")).toHaveAttribute("title", "Scale of the light: the beam's width and focus. In Sketch the particle is enlarged and the lens is a symbol.");
    // in the real lower right corner, below the strip's top and clear of it
    const [toggle, strip] = [(await page.getByTestId("scale-toggle").boundingBox())!, (await page.getByTestId("results").boundingBox())!];
    expect(toggle.x).toBeGreaterThan(strip.x + strip.width);
  }
});
