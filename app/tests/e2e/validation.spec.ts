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
  const tested = report.papers.filter((p) => p.tested);
  await expect(page.getByTestId("validation-papers").locator("tbody tr")).toHaveCount(report.papers.length - tested.length + report.theory.filter((t) => t.status === "not read").length);
  await expect(page.getByTestId("validation-tested").locator("tbody tr")).toHaveCount(tested.length);
  await expect(page.getByTestId("validation-comparisons").locator("tbody tr")).toHaveCount(report.comparisons.length);
  // the theory and simulation papers (#151), each with the script that compares it: those that agree, then those that partly agree (#281)
  const theory = page.getByTestId("validation-theory");
  await expect(theory.locator("tbody tr")).toHaveCount(report.theory.filter((t) => t.status === "agrees").length);
  await expect(page.getByTestId("validation-theory-partly").locator("tbody tr")).toHaveCount(report.theory.filter((t) => t.status === "partly agrees").length);
  await expect(theory.getByRole("link", { name: "tests/test_mie_published.py" })).toHaveAttribute("href", `${REPO}/blob/main/tests/test_mie_published.py`);
  await theory.screenshot({ path: `${SHOTS}/validation-theory.png` });
  // a check leads to its test on GitHub
  const mie = page.getByTestId("validation-check").filter({ hasText: "An independent Mie code" });
  await expect(mie.getByRole("link", { name: "test_tmatrix_mie.py" })).toHaveAttribute("href", `${REPO}/blob/main/tests/test_tmatrix_mie.py`);
  // a disagreement names its issue
  await expect(page.getByTestId("validation-tested").getByRole("link", { name: "issue #61" }).first()).toHaveAttribute("href", `${REPO}/issues/61`);
  await page.screenshot({ path: `${SHOTS}/validation-page-desktop.png`, fullPage: true });
  // back to the app
  await page.getByTestId("validation-open-app").click();
  await expect(page.getByTestId("screen")).toBeVisible();
});

test("the page leads with what levtrap reproduces; the differences come last, each with its reason (#281)", async ({ page }) => {
  await page.goto("./validation/");
  const order = ["Theory and simulation papers that agree", "Experiments reproduced", "Theory and simulation papers that partly agree", "Open differences", "Every comparison"];
  const tops = [];
  for (const name of order) tops.push((await page.getByRole("heading", { level: 2, name, exact: true }).boundingBox())!.y);
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  const reproduced = page.getByTestId("validation-reproduced");
  await expect(reproduced.locator("tbody tr")).toHaveCount(report.papers.filter((p) => p.tested && p.classification !== "differs").length);
  await expect(reproduced.locator('tr[data-id="tebbenjohanns2021_ratios"]')).toContainText("agrees after calibrating the unstated power on fx");
  const differences = page.getByTestId("validation-differences");
  await expect(differences.locator("li")).toHaveCount(report.papers.filter((p) => p.classification === "differs").length);
  await expect(differences.locator('li[data-id="zheng2020_ratios"]')).toContainText("after calibrating the power on fx, fz is 10 % high (issue #70)");
  // what has been found for each difference (#282): every recorded cause, with its outcome and its notes
  const causes = page.getByTestId("validation-causes");
  const recorded = report.papers.filter((p) => p.tested && p.cause).length + report.theory.filter((t) => t.cause).length;
  await expect(causes.locator("li")).toHaveCount(recorded);
  await expect(causes.locator('li[data-id="gonzalez_ballestero2019"]')).toHaveAttribute("data-outcome", "paper");
  await expect(causes.locator('li[data-id="lepeshov2023"] a')).toHaveCount(2);
  // the replication's numbers: Tebbenjohanns et al. calibrated on f_x
  const rep = page.getByTestId("validation-replication");
  await expect(rep.locator("tbody tr").filter({ hasText: "tebbenjohanns2021_ratios" })).toHaveCount(3);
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
