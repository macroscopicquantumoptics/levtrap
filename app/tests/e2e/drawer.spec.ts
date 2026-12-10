/** The plots drawer's height (#199): dragged, stepped with keys, maximised, remembered; and the Sweep's edge of stability. */
import { expect, test, type Page } from "@playwright/test";
import { collectErrors, open, shot } from "./helpers";

async function tab(page: Page, id: string) {
  await page.getByTestId(`tab-${id}`).click();
  await expect(page.getByTestId("drawer")).toHaveAttribute("data-tab", id);
}

const heightOf = async (page: Page, id: string) => (await page.getByTestId(id).boundingBox())!.height;

test("the drawer is resized by its top edge, by keys and by Maximise, and keeps its height (#199)", async ({ page }) => {
  const errors = collectErrors(page);
  await open(page, "preset=tweezer");
  await tab(page, "forces");
  const before = await heightOf(page, "drawer");
  const scene = await heightOf(page, "scene");

  // drag the top edge up by 120 px: the plots grow by as much, the scene shrinks and stays
  const handle = page.getByTestId("drawer-handle");
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 120, { steps: 8 });
  await page.mouse.up();
  const dragged = await heightOf(page, "drawer");
  expect(dragged).toBeGreaterThan(before + 110);
  expect(dragged).toBeLessThan(before + 130);
  expect(await heightOf(page, "scene")).toBeLessThan(scene - 100);
  await expect(page.getByTestId("verdict")).toBeVisible();

  // a key steps it
  await handle.focus();
  await page.keyboard.press("ArrowDown");
  expect(await heightOf(page, "drawer")).toBeCloseTo(dragged - 40, -1);
  await expect(handle).toHaveAttribute("aria-valuenow", String(Math.round(dragged - 40)));

  // Maximise gives it all the room the scene can spare, and Restore goes back
  const sized = await heightOf(page, "drawer");
  await page.getByTestId("drawer-maximise").click();
  const tall = await heightOf(page, "drawer");
  expect(tall).toBeGreaterThan(sized + 30);
  // the scene keeps its share (SCENE_MIN, less the top of the dock's own margin)
  expect(await heightOf(page, "scene")).toBeGreaterThan(150);
  await expect(page.getByTestId("drawer-maximise")).toHaveAttribute("aria-pressed", "true");
  await shot(page, "drawer-maximised-desktop-light");
  await page.getByTestId("drawer-maximise").click();
  expect(await heightOf(page, "drawer")).toBeCloseTo(sized, -1);

  // remembered: close and open again, and after a reload
  await page.getByRole("button", { name: "Close the plots" }).click();
  await tab(page, "forces");
  expect(await heightOf(page, "drawer")).toBeCloseTo(sized, -1);
  await page.reload();
  await expect(page.getByTestId("screen")).toBeVisible();
  await tab(page, "forces");
  expect(await heightOf(page, "drawer")).toBeCloseTo(sized, -1);
  expect(errors).toEqual([]);
});

test("a sweep marks where the trap starts holding, with its value (#199)", async ({ page }) => {
  test.setTimeout(180_000);
  await open(page, "preset=tweezer");
  await tab(page, "sweep");
  // NA from 0.3: the scattering force wins at the low end, so the trap holds only from some NA up
  await page.getByTestId("field-sweep-param").selectOption("lens0-NA");
  const count = page.getByTestId("field-sweep-count");
  await count.fill("5");
  await count.press("Enter");
  await page.getByTestId("sweep-run").click();
  await expect(page.getByTestId("sweep-progress")).toContainText("5 solves", { timeout: 120_000 });
  await expect(page.getByTestId("sweep-progress")).toContainText(/stable from \d/);
  await expect(page.getByTestId("plot-sweep-marker").filter({ hasText: /stable from/ })).toHaveCount(1);
  await page.getByTestId("drawer-maximise").click();
  await shot(page, "sweep-edge-desktop-light");
});
