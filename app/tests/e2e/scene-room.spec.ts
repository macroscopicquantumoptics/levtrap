/**
 * #217: opening More with a drawer open leaves the scene room to be read: it
 * keeps a minimum height, and its labels and controls stay clear of the top bar.
 */
import { expect, test } from "@playwright/test";
import { inStripMenu, local, sceneDrawn, settled, showLabels, shot } from "./helpers";

const overlap = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const [width, height] of [
  [1280, 800],
  [1050, 860],
]) {
  test(`at ${width} × ${height}, More with the Sweep drawer open keeps the scene readable`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(local("preset=tweezer"));
    await sceneDrawn(page);
    await settled(page);
    // the labels are off until Show → Labels (#222): on, they are what must stay clear of the top bar
    await showLabels(page, true);
    await page.getByTestId("tab-sweep").click();
    await inStripMenu(page, "more");
    await expect(page.getByTestId("more-numbers")).toBeVisible();

    const scene = (await page.getByTestId("scene").boundingBox())!;
    // SCENE_MIN (drawerSize.ts)
    expect(scene.height).toBeGreaterThanOrEqual(239);

    // the top bar's islands, then everything the scene draws over itself
    const bar = await page.locator("header > *").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height })));
    expect(bar.length).toBeGreaterThan(0);
    const labels = page.getByTestId("scene").locator("button[data-part]");
    await expect(labels.first()).toBeVisible();
    const parts = await labels.evaluateAll((els) => els.map((e) => ({ id: e.getAttribute("data-part"), ...JSON.parse(JSON.stringify(e.getBoundingClientRect())) })));
    const controls = [(await page.getByTestId("scale-toggle").boundingBox())!];
    for (const box of [...parts, ...controls]) for (const b of bar) expect(overlap(box, b), JSON.stringify(box)).toBe(false);

    // the drawer gave way but is still a drawer, and More's numbers are all reachable
    expect((await page.locator("#drawer").boundingBox())!.height).toBeGreaterThanOrEqual(159);
    await page.getByTestId("more-numbers").locator("dt").last().scrollIntoViewIfNeeded();
    await expect(page.getByTestId("more-numbers").locator("dt").last()).toBeInViewport();
    await shot(page, `scene-room-${width}x${height}`);
  });
}
