/**
 * #222: the scene without clutter. No labels until Show → Labels, no row of
 * parts on a desktop (the environment is a button beside Add field): a part
 * is selected by clicking it in the drawing, or with Search. Labels can be
 * dragged out of the way for the session, and a drag is not a click. The
 * corner (scale bar, axes, gravity, Sketch | To scale) stays in the real lower
 * right corner beside the floating strip, and Sketch is always on screen
 * while the drawing is a sketch.
 */
import { expect, test, type Page } from "@playwright/test";
import { clickInScene, local, open, partAt, partButton, rendered, sceneDrawn, settled, shot, showLabels, VIEWS } from "./helpers";

const PRESETS = ["tweezer", "counter", "paul-linear", "paul-ring", "ws2-bottle", "ws2-counter-bottle", "water-bead"];

async function selectsInDrawing(page: Page, id: string) {
  await clickInScene(page, id);
  await expect(page.getByTestId("inspector"), id).toHaveAttribute("data-part", id);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("inspector")).toHaveCount(0);
}

test("clicking the particle, a lens, a beam, an electrode and the gravity arrow selects each", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  for (const id of ["particle", "lens:0", "field:0"]) await selectsInDrawing(page, id);
  // two beams on one axis: each lens and each beam
  await open(page, "preset=counter");
  await settled(page);
  for (const id of ["particle", "lens:0", "lens:1", "field:0", "field:1"]) await selectsInDrawing(page, id);
  // a linear Paul trap: one of its rods, and gravity's arrow in the corner
  await open(page, "preset=paul-linear");
  await settled(page);
  for (const id of ["field:0", "field:1", "particle"]) await selectsInDrawing(page, id);
  // a ring trap: its RF ring
  await open(page, "preset=paul-ring");
  await settled(page);
  for (const id of ["field:0", "field:1", "particle"]) await selectsInDrawing(page, id);
});

test("a label dragged out of the way stays there for the session, and the drag selects nothing", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await showLabels(page);
  const label = partButton(page, "particle");
  const before = (await label.boundingBox())!;
  const lens = await partAt(page, "lens:0");
  const from = { x: before.x + before.width / 2, y: before.y + before.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 90, from.y + 40, { steps: 10 });
  await page.mouse.up();
  // not a click: nothing selected, and the view did not turn
  await expect(page.getByTestId("inspector")).toHaveCount(0);
  const after = (await label.boundingBox())!;
  expect(after.x - before.x).toBeCloseTo(90, -1);
  expect(after.y - before.y).toBeCloseTo(40, -1);
  const still = await partAt(page, "lens:0");
  expect(Math.hypot(still.x - lens.x, still.y - lens.y)).toBeLessThan(1);
  await page.mouse.move(10, 300);
  await shot(page, "scene-label-dragged-desktop-light");
  // a press that does not move is still a click
  await label.click();
  await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", "particle");
  await page.keyboard.press("Escape");
  // the session keeps it: after a reload, with the labels on again, it is where it was put
  await page.reload();
  await sceneDrawn(page);
  await settled(page);
  await showLabels(page);
  await expect.poll(async () => {
    const again = (await label.boundingBox())!;
    return Math.hypot(again.x - after.x, again.y - after.y);
  }).toBeLessThan(3);
});

test("Sketch is on screen in Sketch at every preset; the corner sits in the real lower right corner", async ({ page }) => {
  for (const preset of PRESETS) {
    await open(page, `preset=${preset}`);
    await settled(page);
    await rendered(page);
    const sketch = page.getByTestId("scale-sketch");
    await expect(sketch, preset).toHaveAttribute("aria-pressed", "true");
    await expect(sketch, preset).toBeInViewport({ ratio: 1 });
    // nothing covers it
    const b = (await sketch.boundingBox())!;
    const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-testid="scale-toggle"]') !== null, [b.x + b.width / 2, b.y + b.height / 2]);
    expect(top, `${preset}: Sketch is covered`).toBe(true);
    // the strip floats over the lower left; the corner is beside it, lower than its top, in the window's corner
    const strip = (await page.getByTestId("results").boundingBox())!;
    const bar = (await page.getByTestId("scale-bar").boundingBox())!;
    expect(bar.y, preset).toBeGreaterThan(strip.y);
    expect(bar.x, preset).toBeGreaterThan(strip.x + strip.width);
    expect(VIEWS.desktop.height - (bar.y + bar.height), preset).toBeLessThan(60);
    expect(b.x, preset).toBeGreaterThan(strip.x + strip.width);
    // the whole system is in view at Fit: every part drawn (and a lens's symbol) is inside the scene, above the strip
    for (const li of await page.getByTestId("scene-anchors").locator("li").all()) {
      const id = (await li.getAttribute("data-part"))!;
      const at = await partAt(page, id);
      expect(at.x, `${preset} ${id}`).toBeGreaterThan(0);
      expect(at.x, `${preset} ${id}`).toBeLessThan(VIEWS.desktop.width);
      expect(at.y, `${preset} ${id}`).toBeGreaterThan(56);
      if (id.startsWith("lens") || id === "particle") expect(at.y, `${preset} ${id}`).toBeLessThan(strip.y);
    }
    if (preset === "tweezer" || preset === "paul-linear") await shot(page, `scene-declutter-${preset}-desktop-light`);
  }
  // with a part's settings open, the corner moves left of them and stays on screen
  await open(page, "preset=tweezer");
  await clickInScene(page, "particle");
  await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", "particle");
  await expect(page.getByTestId("scale-sketch")).toBeInViewport({ ratio: 1 });
  const inspector = (await page.getByTestId("inspector").boundingBox())!;
  expect((await page.getByTestId("scale-toggle").boundingBox())!.x + (await page.getByTestId("scale-toggle").boundingBox())!.width).toBeLessThanOrEqual(inspector.x);
});

test("the scale bar says what it measures on hover", async ({ page }) => {
  await open(page, "preset=tweezer");
  await expect(page.getByTestId("scale-bar-hover").locator("title")).toHaveText(
    "Scale of the light: the beam's width and focus. In Sketch the particle is enlarged and the lens is a symbol.",
  );
  // the flat drawing says the same
  await page.goto(local("preset=tweezer&scene=svg"));
  await sceneDrawn(page);
  await expect(page.getByTestId("scale-bar-hover").locator("title")).toHaveText(/^Scale of the light: the beam's width and focus\./);
});

test.describe("on a phone", () => {
  test.use({ viewport: VIEWS.phone });

  test("the parts stay a row of chips, and Sketch stays on screen", async ({ page }) => {
    for (const preset of ["tweezer", "paul-linear"]) {
      await open(page, `preset=${preset}`, "phone");
      await expect(page.getByTestId("parts").locator("button[data-part]").first()).toBeVisible();
      await expect(page.getByTestId("environment-button")).toHaveCount(0);
      await expect(page.getByTestId("scale-sketch")).toBeInViewport({ ratio: 1 });
    }
  });
});
