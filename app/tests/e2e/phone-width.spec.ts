/** #103: at phone width the results strip fits, and the tab and parts rows show that they scroll. */
import { expect, test, type Page } from "@playwright/test";
import { expectNoSidewaysScroll, open, rendered, settled, shot, VIEWS, type Scheme, type View } from "./helpers";

const PRESETS = ["tweezer", "counter", "paul-linear", "paul-ring", "ws2-bottle", "ws2-counter-bottle"];

/**
 * Every element of the results strip inside the window, no tile's text running past its own box,
 * and each frequency on one line ("96.8 kHz", not "96.8" over "kHz").
 */
async function expectStripFits(page: Page) {
  const out = await page.getByTestId("results").evaluate((strip) => {
    const width = window.innerWidth;
    const bad: string[] = [];
    for (const el of strip.querySelectorAll("*")) {
      const box = el.getBoundingClientRect();
      if (box.width > 0 && (box.left < -0.5 || box.right > width + 0.5))
        bad.push(`"${el.textContent?.trim().slice(0, 24)}" spans ${box.left.toFixed(0)}–${box.right.toFixed(0)} px`);
    }
    for (const el of strip.querySelectorAll("button")) {
      if (el.scrollWidth > el.clientWidth + 1) bad.push(`"${el.textContent?.trim().slice(0, 24)}" is ${el.scrollWidth} px in a ${el.clientWidth} px tile`);
    }
    for (const el of strip.querySelectorAll('[data-testid^="freq-"]')) {
      // the value is the figure then the unit: the unit starts above the figure's bottom, so on its line
      const value = el.children[1] as HTMLElement;
      const figure = value.children[0].getBoundingClientRect();
      const unit = value.children[1].getBoundingClientRect();
      if (unit.top >= figure.bottom - 1) bad.push(`"${value.textContent?.trim()}" wraps: its unit is under its figure`);
    }
    return bad;
  });
  expect(out, out.join("\n")).toEqual([]);
}

for (const [view, width] of [
  ["phone", 375],
  ["narrow", 320],
] as [View, number][]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: VIEWS[view] });

    test("every preset's results strip fits the window", async ({ page }) => {
      test.setTimeout(360_000);
      for (const preset of PRESETS) {
        await open(page, `preset=${preset}`, view);
        await settled(page);
        await expectStripFits(page);
        await expectNoSidewaysScroll(page);
      }
    });

    test("the dark trap's depth keeps its kelvin figure, in the Trap depth row (#220)", async ({ page }) => {
      await open(page, "preset=ws2-bottle", view);
      await settled(page);
      const also = page.getByTestId("depth-also");
      await expect(also).toBeVisible();
      await expect(also).toHaveText(/K$/);
      const box = (await also.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      // in the depth's row of the table, at its right (since #220 the depth is a row, not a tile)
      const row = (await page.getByTestId("depth").boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(row.y - 1);
      expect(box.y + box.height).toBeLessThanOrEqual(row.y + row.height + 1);
      await shot(page, `phone-width-strip-${view}-light`);
    });
  });
}

// between the phone and the desktop the four numbers still share the width, up to the 900 px switch
test("every preset's results strip fits from 540 to 900 px", async ({ page }) => {
  test.setTimeout(360_000);
  for (const preset of PRESETS) {
    await open(page, `preset=${preset}`);
    await settled(page);
    for (const width of [540, 600, 660, 720, 800, 900]) {
      await page.setViewportSize({ width, height: 760 });
      await rendered(page);
      await expectStripFits(page);
      await expectNoSidewaysScroll(page);
    }
  }
});

test.describe("at 375 px", () => {
  test.use({ viewport: VIEWS.phone });

  // four tabs and More fit at 375 px since #221: the row neither scrolls nor fades
  test("the tab row fits: four tabs and More, nothing fades", async ({ page }) => {
    await open(page, "preset=ws2-bottle", "phone");
    const row = page.getByTestId("tabs-scroll");
    await expect(page.getByTestId("tab-more")).toBeInViewport({ ratio: 1 });
    await expect(row).not.toHaveAttribute("data-more-start");
    await expect(row).not.toHaveAttribute("data-more-end");
    await expect(row.locator("button[data-side]")).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  });

  test("the parts row fades where more parts are, the same way as the tab row at 320 px", async ({ page }) => {
    await open(page, "preset=ws2-bottle", "phone");
    const row = page.getByTestId("parts-scroll");
    await expect(row).toHaveAttribute("data-more-end", "");
    await expect(row).not.toHaveAttribute("data-more-start");
    await row.locator('button[data-side="end"]').click();
    await expect(row).toHaveAttribute("data-more-start", "");
    await page.getByTestId("parts").evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
    await expect(row).not.toHaveAttribute("data-more-end");
    await shot(page, "phone-width-parts-end-phone-light");
  });
});

// at 320 px the four tabs and More do not fit, and the row scrolls
test.describe("at 320 px", () => {
  test.use({ viewport: VIEWS.narrow });

  for (const scheme of ["light", "dark"] as Scheme[]) {
    test(`the tab row fades and shows an arrow where more tabs are (${scheme})`, async ({ page }) => {
      await open(page, "preset=ws2-bottle", "narrow", scheme);
      const row = page.getByTestId("tabs-scroll");
      const tabs = row.getByRole("tablist");
      const end = row.locator('button[data-side="end"]');
      const start = row.locator('button[data-side="start"]');

      // at the start: more past the right edge only
      await expect(row).toHaveAttribute("data-more-end", "");
      await expect(row).not.toHaveAttribute("data-more-start");
      await expect(end).toBeVisible();
      await expect(start).toHaveCount(0);
      expect(await tabs.evaluate((el) => getComputedStyle(el).maskImage)).toContain("gradient");
      await expect(page.getByTestId("tab-spread")).not.toBeInViewport({ ratio: 0.9 });
      // More stays in sight at the end of the row
      await expect(page.getByTestId("tab-more")).toBeInViewport({ ratio: 1 });
      await shot(page, `phone-width-tabs-start-narrow-${scheme}`);

      // the arrow scrolls on: now there is more on the left too
      await end.click();
      await expect(row).toHaveAttribute("data-more-start", "");
      await expect(start).toBeVisible();

      // at the end: the right edge no longer fades, and the last tab is in sight
      await tabs.evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
      await expect(row).not.toHaveAttribute("data-more-end");
      await expect(end).toHaveCount(0);
      await expect(page.getByTestId("tab-spread")).toBeInViewport({ ratio: 0.99 });
      await shot(page, `phone-width-tabs-end-narrow-${scheme}`);

      // and back
      await start.click();
      await tabs.evaluate((el) => el.scrollTo({ left: 0 }));
      await expect(row).not.toHaveAttribute("data-more-start");
      await expect(row).toHaveAttribute("data-more-end", "");
    });
  }

  test("a tab reached with the Tab key scrolls clear of the fade", async ({ page }) => {
    await open(page, "preset=ws2-bottle", "narrow");
    const list = page.getByRole("tablist", { name: "Plots" });
    // the first tab that reaches into the right-hand fade (or past the edge), and the one before it
    const ids = await list.evaluate((el) => {
      const right = el.getBoundingClientRect().right - 40;
      const all = [...el.querySelectorAll<HTMLElement>('[role="tab"]')];
      const i = all.findIndex((t) => t.getBoundingClientRect().right > right);
      return i > 0 ? [all[i - 1].dataset.testid!, all[i].dataset.testid!] : [];
    });
    expect(ids).toHaveLength(2);
    const target = page.getByTestId(ids[1]);
    await page.getByTestId(ids[0]).focus();
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
    await expect(page.getByTestId("tabs-scroll")).toHaveAttribute("data-more-start", "");
    // the row's 40 px scroll padding keeps the focused tab out of either 40 px fade
    await expect(async () => {
      const tabs = (await list.boundingBox())!;
      const box = (await target.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(tabs.x + 39);
      expect(box.x + box.width).toBeLessThanOrEqual(tabs.x + tabs.width - 39);
    }).toPass({ timeout: 5_000 });
  });

});

// with no plot open the strip floats as wide as its table (#220) and its tabs scroll inside it;
// with a plot open the dock is the window's width again, and every tab fits
test("on a desktop with a plot open nothing fades: every tab fits", async ({ page }) => {
  await open(page, "preset=ws2-bottle");
  await page.getByTestId("tab-forces").click();
  const row = page.getByTestId("tabs-scroll");
  await expect(row).not.toHaveAttribute("data-more-start");
  await expect(row).not.toHaveAttribute("data-more-end");
  await expect(row.locator("button[data-side]")).toHaveCount(0);
  expect(await row.getByRole("tablist").evaluate((el) => getComputedStyle(el).maskImage)).toBe("none");
});
