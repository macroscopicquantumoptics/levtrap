/**
 * #221: the plots row. Text tabs (Forces, Potential, Sweep, How sure?) and
 * More for the rest; a plot that cannot compute for the setup is hidden, and
 * the one open stays. No engine line: a failed engine is a tag in the strip
 * (engine-robustness.spec.ts), loading is the busy note. The row never makes
 * the dock wider than the strip, and each plot's caption stays.
 */
import { expect, test } from "@playwright/test";
import { open, openPlot, settled, shot } from "./helpers";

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
