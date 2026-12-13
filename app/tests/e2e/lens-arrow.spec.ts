/**
 * To scale the lens is not drawn (an ideal lens has no size; a real one stands millimetres from a focus micrometres
 * across): an arrow at the edge of the view points to it, with its distance, and selects it (#225).
 */
import { expect, test } from "@playwright/test";
import { open, selectPart, settled, shot } from "./helpers";

test("to scale an ideal lens is an arrow at the edge, with its name; Sketch has no arrow", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await expect(page.getByTestId("lens-arrow")).toHaveCount(0);
  await page.getByTestId("scale-true").click();
  const arrow = page.getByTestId("lens-arrow");
  await expect(arrow).toHaveCount(1);
  await expect(arrow).toContainText("Lens");
  // an ideal lens has no distance, and the arrow says it is not drawn to scale
  await expect(arrow).not.toHaveAttribute("data-distance");
  await expect(arrow).toHaveAttribute("title", /not drawn to scale/);
  // at the edge of the room, upstream (to the left of the focus)
  const [a, scene] = [(await arrow.boundingBox())!, (await page.getByTestId("scene").boundingBox())!];
  expect(a.x).toBeGreaterThanOrEqual(scene.x);
  expect(a.x + a.width).toBeLessThanOrEqual(scene.x + scene.width);
  expect(a.x + a.width / 2).toBeLessThan(scene.x + scene.width / 2);
  await shot(page, "lens-arrow-ideal-desktop-light");
  // a click selects the lens, as the lens in Sketch
  await arrow.click();
  await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", "lens:0");
  // and back in Sketch the lens is drawn: no arrow
  await page.getByTestId("scale-sketch").click();
  await expect(arrow).toHaveCount(0);
});

test("a real lens, to scale, says how far it stands; zoomed out until it is drawn the arrow goes", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, "preset=tweezer");
  await selectPart(page, "lens:0");
  await page.getByTestId("field-lens0-kind").selectOption("asphere");
  await settled(page);
  await page.keyboard.press("Escape");
  await page.getByTestId("scale-true").click();
  const arrow = page.getByTestId("lens-arrow");
  await expect(arrow).toHaveCount(1);
  // one back focal length (1.8 mm) before the focus
  await expect(arrow).toContainText(/Lens 1\.8 mm/);
  expect(Number(await arrow.getAttribute("data-distance"))).toBeCloseTo(1.8e-3, 4);
  await shot(page, "lens-arrow-asphere-desktop-light");
  // zoom out to millimetres: the lens is in the view, drawn, and the arrow is gone
  const box = (await page.getByTestId("scene").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 140);
  for (let i = 0; i < 40; i += 1) await page.mouse.wheel(0, 400);
  await expect(page.getByTestId("scale-bar")).toContainText("mm");
  await expect(arrow).toHaveCount(0);
});

test("with two beams the arrows say Lens 1 and Lens 2, and each selects its own", async ({ page }) => {
  await open(page, "preset=counter");
  await settled(page);
  await page.getByTestId("scale-true").click();
  const arrows = page.getByTestId("lens-arrow");
  await expect(arrows).toHaveCount(2);
  await expect(arrows.nth(0)).toContainText("Lens 1");
  await expect(arrows.nth(1)).toContainText("Lens 2");
  await arrows.nth(1).click();
  await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", "lens:1");
});
