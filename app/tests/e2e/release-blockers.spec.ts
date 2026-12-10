/**
 * The three layout blockers found on the live site before the release:
 * How sure?'s ranges widened the strip (#215), the sweep's table was drawn over
 * its plot (#216), and More with the drawer open squeezed the scene (#217).
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { collectErrors, open, settled, shot } from "./helpers";

type Box = { x: number; y: number; width: number; height: number };

const boxOf = async (l: Locator): Promise<Box> => (await l.boundingBox())!;
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function tab(page: Page, id: string) {
  await page.getByTestId(`tab-${id}`).click();
  await expect(page.getByTestId("drawer")).toHaveAttribute("data-tab", id);
}

/** The verdict, Depth, Pin and More are all inside the window, and the page does not scroll sideways. */
async function stripInView(page: Page) {
  const size = page.viewportSize()!;
  for (const id of ["verdict", "depth", "pin", "more"]) {
    const b = await boxOf(page.getByTestId(id));
    expect(b.x, id).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, id).toBeLessThanOrEqual(size.width);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

test("How sure?'s ranges sit under the numbers: the strip keeps its width at 1280 and 1024 px (#215)", async ({ page }) => {
  test.setTimeout(300_000);
  await open(page, "preset=tweezer");
  await settled(page);
  await tab(page, "spread");
  await page.getByTestId("spread-run").click();
  await expect(page.getByTestId("spread-run")).toHaveText("Run again", { timeout: 280_000 });
  // the span shown, the inputs that move it in the title and for screen readers
  const range = page.getByTestId("freq-x-also");
  await expect(range).toHaveText("216–239 kHz from power and density");
  await expect(range).toHaveAttribute("title", "216–239 kHz from power and density");
  // under the number, not beside it
  const value = await boxOf(page.getByTestId("freq-x").locator("> span").nth(1));
  expect((await boxOf(range)).y).toBeGreaterThanOrEqual(value.y + value.height - 1);
  await stripInView(page);
  await page.setViewportSize({ width: 1024, height: 800 });
  await stripInView(page);
  // still so on another tab
  await tab(page, "forces");
  await stripInView(page);
});

test("a radius sweep's table sits under its plot at the drawer's normal height (#216)", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await open(page, "preset=tweezer");
  await settled(page);
  await tab(page, "sweep");
  await page.getByTestId("field-sweep-param").selectOption("particle-radius");
  await page.getByTestId("field-sweep-from").fill("10");
  await page.getByTestId("field-sweep-to").fill("1000");
  const count = page.getByTestId("field-sweep-count");
  await count.fill("7");
  await count.press("Enter");
  await page.getByTestId("sweep-run").click();
  await expect(page.getByTestId("sweep-progress")).toContainText("7 solves", { timeout: 150_000 });
  const plot = await boxOf(page.getByTestId("plot-sweep"));
  const table = await boxOf(page.getByTestId("sweep-table"));
  expect(overlap(plot, table)).toBe(false);
  expect(table.y).toBeGreaterThanOrEqual(plot.y + plot.height);
  // the jumps share one label: no word over every jump line
  const jumpWords = await page.getByTestId("plot-sweep-marker").filter({ hasText: /jump/ }).count();
  expect(jumpWords).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test("More with the Sweep drawer open leaves the scene its room, its labels clear of the top bar (#217)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, "preset=tweezer");
  await settled(page);
  await tab(page, "sweep");
  await page.getByTestId("more").click();
  await expect(page.getByTestId("more-numbers")).toBeVisible();
  expect((await boxOf(page.getByTestId("scene"))).height).toBeGreaterThanOrEqual(270);
  const bar = await boxOf(page.locator("header").first());
  // the scene's controls and labels stay under the top bar
  const labels = page.getByTestId("scene").locator("button[data-part]");
  expect(await labels.count()).toBeGreaterThan(0);
  for (const l of [page.getByTestId("scale-toggle"), ...(await labels.all())]) {
    const b = await l.boundingBox();
    if (b && b.height > 0 && b.width > 0) expect(overlap(b, bar)).toBe(false);
  }
  const toggle = await boxOf(page.getByTestId("scale-toggle"));
  expect(toggle.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  // the drawer gave way, but still shows its controls
  await expect(page.getByTestId("sweep-run")).toBeVisible();
  await shot(page, "more-with-drawer-desktop-light");
});
