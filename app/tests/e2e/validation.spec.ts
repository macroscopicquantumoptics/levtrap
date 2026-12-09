/**
 * The site's /validation/ page (src/app/validation/page.tsx): every check with
 * the test behind it, every paper and every comparison, from report.json; Help
 * → Validation leads to it.
 */
import { expect, test } from "@playwright/test";
import report from "../../src/validation/report.json" with { type: "json" };
import { expectNoSidewaysScroll, open, SHOTS, VIEWS } from "./helpers";

const REPO = "https://github.com/macroscopicquantumoptics/levtrap";

test("the page lists every check, paper and comparison, and links each check's test", async ({ page }) => {
  await page.goto("./validation/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How levtrap is checked");
  const checks = report.groups.flatMap((g) => g.checks);
  await expect(page.getByTestId("validation-check")).toHaveCount(checks.length);
  for (const g of report.groups) await expect(page.getByRole("heading", { level: 2, name: g.title })).toBeVisible();
  await expect(page.getByTestId("validation-papers").locator("tbody tr")).toHaveCount(report.papers.length);
  await expect(page.getByTestId("validation-comparisons").locator("tbody tr")).toHaveCount(report.comparisons.length);
  // the theory and simulation papers (#151), each with the script that compares it
  const theory = page.getByTestId("validation-theory");
  await expect(theory.locator("tbody tr")).toHaveCount(report.theory.length);
  await expect(theory.getByRole("link", { name: "tests/test_mie_published.py" })).toHaveAttribute("href", `${REPO}/blob/main/tests/test_mie_published.py`);
  await theory.screenshot({ path: `${SHOTS}/validation-theory.png` });
  // a check leads to its test on GitHub
  const mie = page.getByTestId("validation-check").filter({ hasText: "An independent Mie code" });
  await expect(mie.getByRole("link", { name: "test_tmatrix_mie.py" })).toHaveAttribute("href", `${REPO}/blob/main/tests/test_tmatrix_mie.py`);
  // a disagreement names its issue
  await expect(page.getByTestId("validation-papers").getByRole("link", { name: "issue #61" }).first()).toHaveAttribute("href", `${REPO}/issues/61`);
  await page.screenshot({ path: `${SHOTS}/validation-page-desktop.png`, fullPage: true });
  // back to the app
  await page.getByTestId("validation-open-app").click();
  await expect(page.getByTestId("screen")).toBeVisible();
});

test("on a phone the page has no sideways scroll; the tables scroll inside their frames", async ({ page }) => {
  await page.setViewportSize(VIEWS.narrow);
  await page.goto("./validation/");
  await expect(page.getByTestId("validation-stats")).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: `${SHOTS}/validation-page-narrow.png` });
});

test("Help → Validation opens the page", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.getByTestId("help").click();
  const link = page.getByTestId("help-validation");
  await expect(link).toHaveAttribute("href", /\/validation\/$/);
  await page.goto(await link.evaluate((a) => (a as HTMLAnchorElement).href));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How levtrap is checked");
});
