import { expect, test } from "@playwright/test";
import { lookFrom, open } from "./helpers";

// The top bar after the declutter (#219): one island on the left, a centred search, one on the right.

test("undo and redo sit in the first island, and Start over is in the File menu only", async ({ page }) => {
  await open(page, "preset=tweezer");
  const first = page.locator("header > div").first();
  await expect(first.getByTestId("file-menu")).toBeVisible();
  await expect(first.getByTestId("undo")).toBeVisible();
  await expect(first.getByTestId("redo")).toBeVisible();
  await expect(page.getByTestId("start-over")).toHaveCount(0);
  await page.getByTestId("file-menu").click();
  await expect(page.getByTestId("open-presets")).toHaveText(/Start from a preset/);
});

test("the search bar is centred and says only Search; Show and Fit are on the right with the icon-only help buttons", async ({ page }) => {
  await open(page, "preset=tweezer");
  const bar = page.getByTestId("search-open");
  await expect(bar).toHaveText("Search");
  const [b, win] = [(await bar.boundingBox())!, page.viewportSize()!];
  expect(Math.abs(b.x + b.width / 2 - win.width / 2)).toBeLessThan(2);
  const right = await page.getByTestId("show-menu").boundingBox();
  expect(right!.x).toBeGreaterThan(b.x + b.width);
  for (const id of ["view-fit", "tutorials", "help", "theme-toggle"]) expect((await page.getByTestId(id).boundingBox())!.x).toBeGreaterThan(b.x + b.width);
  for (const id of ["tutorials", "help"]) await expect(page.getByTestId(id)).toHaveText("");
});

test("Along and Side are in the Show menu, and Fit is on the bar", async ({ page }) => {
  await open(page, "preset=tweezer");
  await expect(page.getByTestId("view-along")).toHaveCount(0);
  await lookFrom(page, "along");
  await page.getByTestId("show-menu").click();
  await expect(page.getByTestId("view-along")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await page.getByTestId("view-fit").click();
  await expect(page.getByTestId("view-fit")).toHaveAttribute("aria-pressed", "true");
});

test("the search box lists suggestions before anything is typed, with no descriptions", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.getByTestId("search-open").click();
  const results = page.getByTestId("search-results").getByRole("option");
  await expect(results).toHaveCount(8);
  await expect(page.getByTestId("search-input")).toHaveAttribute("placeholder", "Search");
  await expect(results.nth(3)).toContainText("Depth");
  await expect(results.nth(5)).toContainText("Forces plot");
  await expect(page.getByTestId("search-results")).not.toContainText("Results ·");
  await page.getByTestId("search-input").fill("internal temperature");
  await expect(page.getByTestId("search-results").getByRole("option").first()).toContainText(/temperature|Heating of the bead/i);
});

test.describe("a narrow window", () => {
  test.use({ viewport: { width: 1000, height: 760 } });
  test("the preset's name hides and the search bar shows its icon only", async ({ page }) => {
    await page.goto("./?preset=tweezer");
    await expect(page.getByTestId("screen")).toBeVisible();
    await expect(page.getByTestId("setup-name")).toBeHidden();
    await expect(page.getByTestId("search-open")).toBeVisible();
    expect((await page.getByTestId("search-open").boundingBox())!.width).toBeLessThan(60);
  });
});
