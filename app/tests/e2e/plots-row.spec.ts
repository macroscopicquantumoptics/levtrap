/**
 * #221: the plots row. Text tabs (Forces, Potential, Sweep, How sure?) and
 * More for the rest; a plot that cannot compute for the setup is hidden, and
 * the one open stays. No engine line: a failed engine is a tag in the strip
 * (engine-robustness.spec.ts), loading is the busy note. The row never makes
 * the dock wider than the strip, and each plot's caption stays.
 */
import { expect, test } from "@playwright/test";
import { expectNoSidewaysScroll, open, openPlot, settled, shot, VIEWS } from "./helpers";

test("four text tabs and More; More lists the plots this setup can draw (#221)", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  const tabs = page.getByRole("tablist", { name: "Plots" }).getByRole("tab");
  await expect(tabs).toHaveText(["Forces", "Potential", "Sweep", "How sure?"]);
  // words only, no icons
  await expect(page.getByRole("tablist", { name: "Plots" }).locator("svg")).toHaveCount(0);
  // each keeps its tooltip
  await expect(page.getByTestId("tab-sweep")).toHaveAttribute("title", /Change one input over a range/);
  const more = page.getByTestId("tab-more");
  await expect(more).toHaveText("More");
  await expect(more).toHaveAttribute("title", "More plots");
  await more.click();
  const menu = page.getByRole("menu", { name: "More plots" });
  await expect(menu.getByRole("menuitem")).toHaveCount(5);
  for (const name of ["Design", "Radiation", "Heating", "Temperature", "Spectrum"]) await expect(menu.getByRole("menuitem", { name: new RegExp(`^${name}`) })).toBeVisible();
  // the tweezer has no asphere and no Paul trap
  await expect(page.getByTestId("tab-wavefront")).toHaveCount(0);
  await expect(page.getByTestId("tab-stability")).toHaveCount(0);
  await shot(page, "plots-row-more-desktop-light");
  await page.getByTestId("tab-heating").click();
  await expect(page.getByTestId("drawer")).toHaveAttribute("data-tab", "heating");
  // the open plot joins the row, and leaves the menu
  await expect(tabs).toHaveText(["Forces", "Potential", "Sweep", "How sure?", "Heating"]);
  await expect(page.getByTestId("tab-heating")).toHaveAttribute("aria-selected", "true");
  await more.click();
  await expect(menu.getByRole("menuitem")).toHaveCount(4);
  await page.keyboard.press("Escape");
  // closed, it goes back under More
  await page.getByTestId("tab-heating").click();
  await expect(page.getByTestId("drawer")).toHaveCount(0);
  await expect(tabs).toHaveCount(4);
});

test("no engine line: a working engine shows nothing under the results (#221)", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await expect(page.getByTestId("engine-status")).toHaveCount(0);
  await expect(page.getByTestId("engine-failed")).toHaveCount(0);
  await expect(page.getByTestId("plots-row")).not.toContainText(/Computed|Engine|Saved numbers/);
});

test("the plots row is never wider than the strip, and a plot's caption shows (#221)", async ({ page }) => {
  await open(page, "preset=ws2-bottle");
  await settled(page);
  const dock = page.getByRole("region", { name: "Results" });
  const strip = (await page.getByTestId("results").boundingBox())!;
  const row = (await page.getByTestId("plots-row").boundingBox())!;
  expect((await dock.boundingBox())!.width).toBeLessThanOrEqual(strip.width + 2);
  expect(row.width).toBeLessThanOrEqual(strip.width + 1);
  // More is inside the strip's width
  const more = (await page.getByTestId("tab-more").boundingBox())!;
  expect(more.x + more.width).toBeLessThanOrEqual(strip.x + strip.width + 1);
  await shot(page, "plots-row-desktop-light");

  // a plot open: its caption over it says how to read it
  await openPlot(page, "potential");
  const caption = page.getByTestId("plot-potential").locator("figcaption");
  await expect(caption).toBeVisible();
  await expect(caption).toContainText("Potential along each eigen-axis");
  // the drawer's handle still resizes it
  const drawer = page.getByTestId("drawer");
  const before = (await drawer.boundingBox())!.height;
  const handle = (await page.getByTestId("drawer-handle").boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 - 60, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await drawer.boundingBox())!.height).toBeGreaterThan(before + 40);
  await shot(page, "plots-row-potential-desktop-light");
});

// on a phone the dock scrolls under the scene: More's menu is placed in the window, whole, each item the thing
// under the finger; the plot chosen joins the row's end, which scrolls to show it, with the focus (#221)
for (const view of ["phone", "narrow"] as const) {
  test(`More can be used at ${VIEWS[view].width} px, and its plot shows in the row (#221)`, async ({ page }) => {
    await open(page, "preset=tweezer", view);
    await settled(page);
    await page.getByTestId("tab-more").click();
    const menu = page.getByRole("menu", { name: "More plots" });
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(VIEWS[view].width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    for (const name of ["Design", "Radiation", "Heating", "Temperature", "Spectrum"]) {
      const item = menu.getByRole("menuitem", { name: new RegExp(`^${name}`) });
      await expect(item, name).toBeInViewport({ ratio: 1 });
      const b = (await item.boundingBox())!;
      const onTop = await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest('[role="menu"]')), [b.x + b.width / 2, b.y + b.height / 2]);
      expect(onTop, name).toBe(true);
    }
    // words only: no empty icon column before them
    const title = (await menu.getByRole("menuitem").first().getByText("Design", { exact: true }).boundingBox())!;
    expect(title.x - box.x).toBeLessThan(24);
    await shot(page, `plots-row-more-${view}-light`);
    await menu.getByRole("menuitem", { name: /^Temperature/ }).click();
    await expect(page.getByTestId("drawer")).toHaveAttribute("data-tab", "temperature");
    // the new tab, last in the row, is scrolled into sight, clear of the fade, and has the focus
    const tab = page.getByTestId("tab-temperature");
    await expect(tab).toBeFocused();
    const row = (await page.getByTestId("tabs-scroll").boundingBox())!;
    await expect
      .poll(async () => {
        const t = (await tab.boundingBox())!;
        return t.x >= row.x - 1 && t.x + t.width <= row.x + row.width + 1;
      })
      .toBe(true);
    await expectNoSidewaysScroll(page);
    await shot(page, `plots-row-temperature-${view}-light`);
  });
}
