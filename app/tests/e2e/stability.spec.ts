/**
 * #120: a Paul trap's stability map: the first stability region of the
 * Mathieu equation, with each axis of the trap on it; the tab is greyed for a
 * trap without a Paul trap. src/screen/plots/stability.test.ts checks the
 * region's edges.
 */
import { expect, test } from "@playwright/test";
import { open, selectPart, setField, settled, shot, type Scheme, type View, openPlot } from "./helpers";

for (const [view, scheme] of [
  ["desktop", "light"],
  ["desktop", "dark"],
  ["phone", "light"],
] as [View, Scheme][]) {
  test(`the linear Paul trap at 5 kHz sits inside the region, at 35 % of its edge (${view}, ${scheme})`, async ({ page }) => {
    await open(page, "preset=paul-linear", view, scheme);
    // a Paul trap can draw its map: Stability is under More (#221)
    await page.getByTestId("tab-more").click();
    const tab = page.getByTestId("tab-stability");
    await expect(tab).toBeVisible();
    await tab.click();
    const plot = page.getByTestId("plot-stability");
    await expect(plot).toContainText("Mathieu a against |q|");
    await expect(page.getByTestId("plot-stability-region")).toContainText("stable");
    // x and y at the same |q| (one on the other), z on the a axis
    await expect(page.getByTestId("plot-stability-dot")).toHaveCount(3);
    const axes = page.getByTestId("stability-axes");
    // the end caps pull a little outward across the rods: a slightly below 0
    // x and y sit at one point: one sentence for both
    await expect(axes).toContainText("x and y: q = 0.317, a = −7.93e−4, inside; at this a the edge is at q = 0.909, so q is 35 % of the way there.");
    await expect(axes).toContainText("z: q = 0, a = 0.00159");
    await expect(axes).toContainText("no RF along z; the static well holds it.");
    // on a phone the sentences scroll into view under the map, which keeps its height (#120)
    const box = (await page.getByTestId("plot-stability-chart").boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(140);
    const under = (await axes.boundingBox())!;
    expect(under.y).toBeGreaterThanOrEqual(box.y + box.height - 1);
    await shot(page, `stability-paul-linear-${view}-${scheme}`);
  });
}

test("at 2.5 kHz q is four times larger: x and y outside, the map wider", async ({ page }) => {
  await open(page, "preset=paul-linear");
  await selectPart(page, "field:0");
  await setField(page, "paul0-rf_frequency", "2.5 kHz");
  await settled(page);
  await page.keyboard.press("Escape");
  await openPlot(page, "stability");
  const axes = page.getByTestId("stability-axes");
  await expect(axes).toContainText("x and y: q = 1.27, a = −0.00317, outside the region: no stable motion along x and y.");
  await expect(page.getByTestId("plot-stability-dot")).toHaveCount(3);
  await shot(page, "stability-paul-unstable-desktop-light");
  // the table lists the points with the edges
  await page.getByTestId("plot-stability-table-toggle").click();
  await expect(page.getByTestId("plot-stability-table")).toContainText("along x");
});

test("strong end caps: z above the region's a = 1, still held by its static well, as the verdict says", async ({ page }) => {
  await open(page, "preset=paul-linear");
  await selectPart(page, "field:0");
  await setField(page, "paul0-endcap_voltage", "3800 V");
  await setField(page, "paul0-rf_voltage", "1180 V");
  await settled(page);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("verdict")).toContainText("Stable trap");
  await openPlot(page, "stability");
  const axes = page.getByTestId("stability-axes");
  await expect(axes).toContainText("no RF along z; the static well holds it.");
  await expect(axes).toContainText("x and y: q = 1.25");
  await expect(axes).not.toContainText("no stable motion");
});

test("with light the sentence follows the verdict: the RF's own point outside the region, the trap stable", async ({ page }) => {
  await open(page, "preset=paul-linear");
  await selectPart(page, "field:0");
  await setField(page, "paul0-rf_frequency", "2.5 kHz");
  await settled(page);
  await page.keyboard.press("Escape");
  await page.getByTestId("add-field").click();
  await page.getByTestId("add-beam").click();
  await settled(page);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("verdict")).toContainText("Stable trap");
  await openPlot(page, "stability");
  const axes = page.getByTestId("stability-axes");
  await expect(axes).toContainText("x and y: q = 1.27, a = −0.00317 from the RF alone; with the light's static force the full a is");
  await expect(axes).toContainText("By the full Floquet criterion the motion is stable along x and y.");
  await expect(axes).toContainText("the verdict judges each axis by its full a.");
  await expect(axes).not.toContainText("no stable motion");
  await expect(axes).not.toContainText("outside the region");
  await shot(page, "stability-paul-light-desktop-light");
});

test("a trap without a Paul trap has no map: the tab is hidden; opened from Search it says why (#221)", async ({ page }) => {
  await open(page, "preset=tweezer");
  const tab = page.getByTestId("tab-stability");
  await expect(tab).toHaveCount(0);
  await page.getByTestId("tab-more").click();
  await expect(page.getByRole("menu", { name: "More plots" })).toBeVisible();
  await expect(tab).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await page.getByTestId("search-input").fill("stability diagram");
  await page.getByTestId("search-results").getByRole("option", { name: /Stability diagram/ }).click();
  await expect(page.getByTestId("drawer")).toHaveAttribute("data-tab", "stability");
  // the open tab stays in the row, with its reason
  await expect(tab).toHaveAttribute("data-unavailable", "");
  await expect(tab).toHaveAttribute("data-why", /for Paul traps/);
  await expect(page.getByTestId("tab-note")).toContainText("This trap has no Paul trap.");
});
