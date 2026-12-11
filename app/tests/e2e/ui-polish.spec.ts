/** #81: UI polish found while building multi-beam traps. */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { open, selectPart, shot, VIEWS, type Scheme, openPlot, showLabels } from "./helpers";

type Rect = { x: number; y: number; width: number; height: number };

const overlap = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The boxes of the visible elements a locator finds. */
async function boxes(list: Locator): Promise<{ name: string; box: Rect }[]> {
  const out: { name: string; box: Rect }[] = [];
  for (const el of await list.all()) {
    const box = await el.boundingBox();
    if (box) out.push({ name: (await el.textContent()) ?? "", box });
  }
  return out;
}

async function expectNoOverlap(list: Locator) {
  const all = await boxes(list);
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) expect(overlap(all[i].box, all[j].box), `"${all[i].name}" covers "${all[j].name}"`).toBe(false);
  return all.length;
}

const sceneLabels = (page: Page) => page.getByTestId("scene").locator("button[data-part]");

for (const scheme of ["light", "dark"] as Scheme[]) {
  test(`two coherent beams on one axis: every scene label readable (${scheme})`, async ({ page }) => {
    await open(page, "preset=ws2-bottle", "desktop", scheme);
    // the labels are off by default (#222): Show → Labels
    await showLabels(page);
    await expect(page.getByTestId("scene").locator('button[data-part="field:1"]')).toBeVisible();
    expect(await expectNoOverlap(sceneLabels(page))).toBeGreaterThanOrEqual(4);
    await shot(page, `ui-polish-labels-desktop-${scheme}`);
  });
}

test("tabs that cannot compute are hidden (#221); one opened anyway says why at once on hover (#200)", async ({ page }) => {
  // counter-propagating beams have a pattern since #76: a Paul trap without light has none
  await open(page, "preset=paul-linear");
  // not in the row, and not under More
  await page.getByTestId("tab-more").click();
  const menu = page.getByRole("menu", { name: "More plots" });
  await expect(menu.getByRole("menuitem", { name: /Stability/ })).toBeVisible();
  for (const id of ["radiation", "heating", "temperature", "spectrum", "wavefront"]) await expect(page.getByTestId(`tab-${id}`)).toHaveCount(0);
  // under More each plot says what it draws, as now
  await expect(page.getByTestId("tab-stability")).toContainText("a and q on the stability diagram");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("tab-forces")).not.toHaveAttribute("data-unavailable");
  // an available tab says what it plots, as its tooltip; its name is its label alone, no icon
  await expect(page.getByTestId("tab-forces")).toHaveAttribute("title", /force on the particle/);
  await expect(page.getByRole("tab", { name: "Forces", exact: true })).toBeVisible();
  await expect(page.getByTestId("tab-forces").locator("svg")).toHaveCount(0);
  await shot(page, "ui-polish-tabs-desktop-light");
  // opened anyway (from Search), the tab stays in the row while it is open, and says why at once on hover
  await page.keyboard.press("Control+k");
  await page.getByTestId("search-input").fill("radiation pattern");
  await page.getByTestId("search-results").getByRole("option", { name: /Radiation pattern/ }).click();
  await expect(page.getByTestId("drawer")).toHaveAttribute("data-tab", "radiation");
  const radiation = page.getByTestId("tab-radiation");
  await expect(radiation).toHaveAttribute("data-unavailable", "");
  await expect(radiation).toHaveAccessibleDescription(/no light/);
  await radiation.hover();
  await expect(page.getByTestId("tab-why")).toHaveText(/no light/);
  // closed, it goes
  await radiation.click();
  await expect(page.getByTestId("drawer")).toHaveCount(0);
  await expect(radiation).toHaveCount(0);
});

test("the Forces tab's line labels sit off each other, and the spectrum's peak labels too", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.getByTestId("tab-forces").click();
  const labels = page.getByTestId("plot-forces-label");
  await expect(labels.first()).toBeVisible();
  await expectNoOverlap(labels);
  await shot(page, "ui-polish-forces-desktop-light");

  await openPlot(page, "spectrum");
  await expect(page.getByTestId("plot-spectrum-marker")).toHaveCount(3);
  await expectNoOverlap(page.getByTestId("plot-spectrum").locator("[data-testid=plot-spectrum-marker] text"));
  await shot(page, "ui-polish-spectrum-desktop-light");
});

test.describe("at 375 px", () => {
  test.use({ viewport: VIEWS.phone });

  test("the parts row stays while a part is selected, so the next part is one tap away", async ({ page }) => {
    await open(page, "preset=counter", "phone");
    await selectPart(page, "field:0");
    const parts = page.getByTestId("parts");
    await expect(parts).toBeVisible();
    await expect(parts.locator('button[data-part="field:0"]')).toHaveAttribute("aria-pressed", "true");
    // the row sits above the settings
    const row = (await parts.boundingBox())!;
    const inspector = (await page.getByTestId("inspector").boundingBox())!;
    expect(row.y + row.height).toBeLessThanOrEqual(inspector.y + 1);
    await shot(page, "ui-polish-parts-phone-light");
    await parts.locator('button[data-part="lens:1"]').click();
    await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", "lens:1");
  });
});
