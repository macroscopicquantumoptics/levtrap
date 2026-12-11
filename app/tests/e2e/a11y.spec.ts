/**
 * #164: an axe-core audit of the main screens, in light and dark: no serious
 * or critical violation. Each state is opened as a user would reach it.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { expectNoSidewaysScroll, open, partButton, settled, shot, type Scheme, openPlot } from "./helpers";

const STATES: [string, string, (page: Page) => Promise<void>][] = [
  ["start window", "", async (page) => void (await expect(page.getByTestId("presets")).toBeVisible())],
  ["editor", "preset=tweezer", async (page) => settled(page)],
  ["editor, particle selected", "preset=tweezer", async (page) => {
    await settled(page);
    await partButton(page, "particle").click();
  }],
  ["help", "preset=tweezer", async (page) => {
    await page.getByTestId("help").click();
    await expect(page.getByTestId("help-authors")).toBeVisible();
  }],
  ["sweep", "preset=tweezer", async (page) => {
    await settled(page);
    await page.getByTestId("tab-sweep").click();
    await expect(page.getByTestId("sweep-controls")).toBeVisible();
  }],
  ["how sure", "preset=tweezer", async (page) => {
    await settled(page);
    await page.getByTestId("tab-spread").click();
    await expect(page.getByTestId("spread-run")).toBeVisible();
  }],
  ...(["screen", "dark-trap", "cavity"] as const).map((id): [string, string, (page: Page) => Promise<void>] => [
    `tutorial ${id}`, `tour=${id}`, async (page) => void (await expect(page.getByTestId("tour-title")).toBeVisible()),
  ]),
];

for (const scheme of ["light", "dark"] as Scheme[]) {
  for (const [name, query, reach] of STATES) {
    test(`${name} (${scheme}): no serious accessibility violation`, async ({ page }) => {
      await open(page, query, "desktop", scheme);
      await reach(page);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      const serious = violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.slice(0, 6).map((n) => `    ${n.target.join(" ")} :: ${n.failureSummary?.split("\n").slice(1, 2).join("")}`).join("\n")}`);
      expect(serious, serious.join("\n")).toEqual([]);
    });
  }
}

test("the keyboard alone: search opens with Ctrl+K, the plot tabs move with the arrows, focus is visible", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await page.keyboard.press("Control+k");
  await expect(page.getByTestId("search-input")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("search-input")).toHaveCount(0);
  // the first plot tab, reached with Tab, shows a focus ring
  const forces = page.getByTestId("tab-forces");
  await forces.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(forces).toBeFocused();
  const ring = await forces.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(ring).not.toBe("none");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("tab-potential")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  // round the end: the row's last tab, How sure? (the others are under More, #221)
  await expect(page.getByTestId("tab-spread")).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("tab-spread")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("spread-run")).toBeVisible();
  await expect(page.getByTestId("tab-spread")).toHaveAttribute("aria-selected", "true");
});

// 1280×800 at 200 % browser zoom is a 640×400 layout; 320 px wide is WCAG's reflow width (1.4.10)
for (const [name, size] of [["200 % zoom", { width: 640, height: 400 }], ["320 px", { width: 320, height: 640 }]] as const) {
  test(`at ${name}: nothing scrolls sideways, and the verdict, the numbers, Help and a plot tab are reachable`, async ({ page }) => {
    await open(page, "preset=tweezer");
    await page.setViewportSize(size);
    await settled(page);
    await expectNoSidewaysScroll(page);
    await page.getByTestId("verdict").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("verdict")).toBeVisible();
    await expect(page.getByTestId("freq-x")).toBeVisible();
    await page.getByTestId("tab-more").scrollIntoViewIfNeeded();
    await openPlot(page, "heating");
    await expect(page.getByTestId("heating")).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.getByTestId("help").click();
    await expect(page.getByTestId("help-authors")).toBeVisible();
    await expectNoSidewaysScroll(page);
    await shot(page, `a11y-${size.width}px`);
  });
}
