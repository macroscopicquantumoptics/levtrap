/**
 * #220: the results strip as a small table. "Oscillation frequencies" ("Stiffness" in a liquid)
 * with x, y, z as columns, then the trap depth and the particle's temperature as rows. A calm
 * verdict is a "Stable" tag in the title row; a warning says its sentences under the table,
 * folded after the first. Pin and More numbers are in one ⋯ menu. On a desktop with no plot
 * open the strip floats over the scene's lower left, as wide as its table.
 */
import { expect, test, type Page } from "@playwright/test";
import { expectNoSidewaysScroll, fromStripMenu, open, settled, shot, VIEWS } from "./helpers";

/** The strip is as wide as its table, about 420 px, not the window. */
async function expectTableWidth(page: Page) {
  const box = (await page.getByTestId("results").boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(380);
  expect(box.width).toBeLessThanOrEqual(480);
  // it floats in the scene's lower left
  expect(box.x).toBeLessThan(40);
  return box;
}

test("a calm verdict is a Stable tag by the title; every number opens its explanation", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await expect(page.getByTestId("results-title")).toHaveText("Oscillation frequencies");
  const verdict = page.getByTestId("verdict");
  await expect(verdict).toHaveAttribute("data-calm", "");
  await expect(verdict).toHaveAttribute("data-tone", "ok");
  // the full sentence is the hover text, and what a screen reader reads
  await expect(verdict).toHaveAttribute("title", "Stable trap.");
  await expect(verdict).toContainText("Stable trap.");
  await expect(page.getByTestId("verdict-details")).toHaveCount(0);
  // the tag sits in the title row, above the numbers
  const title = (await page.getByTestId("results-title").boundingBox())!;
  const tag = (await verdict.boundingBox())!;
  expect(Math.abs(tag.y + tag.height / 2 - (title.y + title.height / 2))).toBeLessThan(6);
  expect(tag.y).toBeLessThan((await page.getByTestId("freq-x").boundingBox())!.y);

  // the depth and the temperature are rows under the columns
  await expect(page.getByTestId("depth")).toContainText("Trap depth");
  await expect(page.getByTestId("depth-scale")).toBeVisible();
  await expect(page.getByTestId("particle-temperature")).toContainText("Particle temperature");
  for (const id of ["freq-x", "freq-y", "freq-z", "depth", "particle-temperature"]) {
    await page.getByTestId(id).click();
    await expect(page.getByTestId("explain"), id).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("explain")).toHaveCount(0);
  }
  await expectTableWidth(page);
  await shot(page, "strip-tweezer-desktop-light");

  // where the particle rests: only under More numbers → Position
  await expect(page.getByTestId("results")).not.toContainText("rests");
  await fromStripMenu(page, "more");
  await expect(page.getByTestId("more-numbers")).toBeVisible();
  await expect(page.getByTestId("more-numbers")).not.toContainText("Particle temperature");
  await page.getByTestId("more-position").click();
  await expect(page.getByTestId("explain-where")).toHaveText("The particle rests 216 nm downstream of the focus.");
  await page.keyboard.press("Escape");
  // the menu says Fewer numbers now, and closes them
  await page.getByTestId("strip-menu").click();
  await expect(page.getByRole("menu").getByTestId("more")).toContainText("Fewer numbers");
  await expect(page.getByRole("menu").getByTestId("pin")).toContainText("Pin to compare");
  await page.getByRole("menu").getByTestId("more").click();
  await expect(page.getByTestId("more-numbers")).toHaveCount(0);
});

test("a warning says its sentences under the table, folded after the first", async ({ page }) => {
  await open(page, "preset=ws2-bottle");
  await settled(page);
  const verdict = page.getByTestId("verdict");
  await expect(verdict).toHaveAttribute("data-tone", "bad");
  await expect(verdict).not.toHaveAttribute("data-calm", "");
  await expect(verdict).toContainText("at this pressure it spirals out");
  // under the table, not beside it, and no wider than it
  const strip = await expectTableWidth(page);
  const box = (await verdict.boundingBox())!;
  const depth = (await page.getByTestId("depth").boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(depth.y + depth.height - 1);
  expect(box.x + box.width).toBeLessThanOrEqual(strip.x + strip.width + 1);
  // folded: the hint behind Details
  await expect(page.getByTestId("verdict-hint")).toBeHidden();
  await shot(page, "strip-ws2-desktop-light");
  await page.getByTestId("verdict-details").click();
  await expect(page.getByTestId("verdict-hint")).toBeVisible();
  await expect(page.getByTestId("verdict-hint")).toContainText("It holds with gas above");
  expect((await page.getByTestId("results").boundingBox())!.width).toBeCloseTo(strip.width, 0);
  await shot(page, "strip-ws2-unfolded-desktop-light");
});

test("in water: Stiffness, the corner frequency under each, and the heating of the bead", async ({ page }) => {
  await open(page, "preset=water-bead");
  await settled(page);
  await expect(page.getByTestId("results-title")).toHaveText("Stiffness");
  for (const axis of ["x", "y", "z"]) {
    const value = (await page.getByTestId(`stiffness-${axis}`).locator("[class*=value]").boundingBox())!;
    const under = (await page.getByTestId(`stiffness-${axis}-under`).boundingBox())!;
    expect(under.y, axis).toBeGreaterThanOrEqual(value.y + value.height - 1);
  }
  await expect(page.getByTestId("particle-temperature")).toContainText("Heating of the bead");
  await page.getByTestId("particle-temperature").click();
  await expect(page.getByTestId("explain")).toContainText("Heating of the bead");
  await page.keyboard.press("Escape");
  await expectTableWidth(page);
  await shot(page, "strip-water-desktop-light");
});

test("the strip floats over the scene; a plot open makes the dock a full-width row", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  const scene = (await page.getByTestId("scene").boundingBox())!;
  const strip = (await page.getByTestId("results").boundingBox())!;
  // the scene runs behind the strip, to the bottom of the window
  expect(scene.y + scene.height).toBeGreaterThanOrEqual(VIEWS.desktop.height - 1);
  expect(strip.y + strip.height).toBeLessThanOrEqual(VIEWS.desktop.height);
  // the model keeps clear of it: the particle is drawn above the strip
  const particle = page.getByTestId("scene-anchors").locator('li[data-part="particle"]');
  expect(scene.y + Number(await particle.getAttribute("data-y"))).toBeLessThan(strip.y);
  // the corner (Play, Add field) sits above the strip, not under it
  const add = (await page.getByTestId("add-field").boundingBox())!;
  expect(add.y + add.height).toBeLessThanOrEqual(strip.y);

  await page.getByTestId("tab-forces").click();
  await expect(page.getByTestId("drawer")).toBeVisible();
  const wide = (await page.getByTestId("results").boundingBox())!;
  expect(wide.width).toBeGreaterThan(VIEWS.desktop.width - 60);
  const shorter = (await page.getByTestId("scene").boundingBox())!;
  expect(shorter.y + shorter.height).toBeLessThanOrEqual(wide.y + 1);
  await shot(page, "strip-drawer-desktop-light");
});

test.describe("at 320 px", () => {
  test.use({ viewport: VIEWS.narrow });
  test("the table fits, the strip under the scene", async ({ page }) => {
    for (const preset of ["tweezer", "ws2-bottle", "water-bead"]) {
      await open(page, `preset=${preset}`, "narrow");
      await settled(page);
      await expect(page.getByTestId("strip-menu")).toBeInViewport();
      await expectNoSidewaysScroll(page);
    }
  });

  test("in water each corner frequency stays in its column, inside the strip", async ({ page }) => {
    await open(page, "preset=water-bead", "narrow");
    await settled(page);
    const strip = (await page.getByTestId("results").boundingBox())!;
    for (const axis of ["x", "y", "z"]) {
      const cell = (await page.getByTestId(`stiffness-${axis}`).boundingBox())!;
      const under = page.getByTestId(`stiffness-${axis}-under`);
      await expect(under).toHaveText(/^corner [\d.]+ k?Hz$/);
      const box = (await under.boundingBox())!;
      expect(box.x, axis).toBeGreaterThanOrEqual(cell.x - 1);
      expect(box.x + box.width, axis).toBeLessThanOrEqual(cell.x + cell.width + 1);
      expect(box.x + box.width, axis).toBeLessThanOrEqual(strip.x + strip.width);
      // the value itself is never broken across lines
      const value = (await under.locator("span").boundingBox())!;
      expect(value.height, axis).toBeLessThan(20);
    }
    await expectNoSidewaysScroll(page);
    await shot(page, "strip-water-narrow-light");
  });
});

// on a phone the strip sits under the scene in a dock that scrolls: its ⋯ menu must be on top,
// whole, every item the thing under the finger (the scene's canvas once hid it, #220)
for (const view of ["phone", "narrow"] as const) {
  test(`the ⋯ menu can be used at ${VIEWS[view].width} px`, async ({ page }) => {
    for (const preset of ["tweezer", "water-bead", "ws2-bottle"]) {
      await open(page, `preset=${preset}`, view);
      await settled(page);
      for (const id of ["pin", "more"]) {
        await page.getByTestId("strip-menu").click();
        const item = page.getByRole("menu").getByTestId(id);
        await expect(item).toBeInViewport({ ratio: 1 });
        const box = (await item.boundingBox())!;
        const onTop = await page.evaluate(
          ([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest('[role="menu"]')),
          [box.x + box.width / 2, box.y + box.height / 2],
        );
        expect(onTop, `${preset} ${id}`).toBe(true);
        await item.click();
      }
      await expect(page.getByTestId("compare")).toBeVisible();
      await expect(page.getByTestId("more-numbers")).toBeVisible();
      // and with More numbers open the menu still works: Unpin, Fewer numbers
      await fromStripMenu(page, "unpin");
      await expect(page.getByTestId("compare")).toHaveCount(0);
      await fromStripMenu(page, "more");
      await expect(page.getByTestId("more-numbers")).toHaveCount(0);
    }
  });
}
