/**
 * #111, the internal release: a number can be traced to the build that
 * computed it (Help, the CSV's first line, the JSON's engine and time), "Copy
 * as Python" installs that commit, Help links the Validation page, and
 * "Report a problem" opens a new issue with the setup's link and the build.
 */
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { RECORDED } from "../../src/screen/recorded.ts";
import { expectedBuild, expectNoSidewaysScroll, open, selectPart, setField, settled, shot, VIEWS, type Scheme, type View } from "./helpers";

const REPO = "https://github.com/macroscopicquantumoptics/levtrap";
const ISO = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/;

async function saved(page: Page, item: string): Promise<string> {
  await page.getByTestId("file-menu").click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId(item).click()]);
  return readFileSync((await file.path())!, "utf8");
}

/** The report's address, split into its title and body. */
function report(href: string) {
  const url = new URL(href);
  expect(`${url.origin}${url.pathname}`).toBe(`${REPO}/issues/new`);
  return { title: url.searchParams.get("title")!, body: url.searchParams.get("body")! };
}

for (const [view, scheme] of [
  ["desktop", "light"],
  ["desktop", "dark"],
  ["phone", "light"],
  ["phone", "dark"],
  ["narrow", "light"],
  ["narrow", "dark"],
] as [View, Scheme][]) {
  test.describe(`${view}, ${scheme}`, () => {
    test.use({ viewport: VIEWS[view], colorScheme: scheme });

    test("Help names the build and links Validation and Report a problem", async ({ page }) => {
      await open(page, "preset=tweezer", view, scheme);
      const build = await expectedBuild(page);
      await page.getByTestId("help").click();
      await expect(page.getByTestId("help-version")).toContainText(build.label);
      const validation = page.getByTestId("help-validation");
      await expect(validation).toHaveText("Validation");
      await expect(validation).toHaveAttribute("href", /\/validation\/$/);
      await expect(validation).toHaveAttribute("target", "_blank");
      const tutorials = page.getByTestId("help-tutorials");
      await expect(tutorials).toHaveText("Tutorials");
      await expect(tutorials).toHaveAttribute("href", `${REPO}/blob/main/docs/tutorials/README.md`);
      await expect(tutorials).toHaveAttribute("target", "_blank");
      // the old Roadmap link (#6, closed) is gone
      await expect(page.getByRole("dialog", { name: "Help" })).not.toContainText("Roadmap");
      const link = page.getByTestId("help-report");
      await expect(link).toHaveText("Report a problem");
      await expect(link).toHaveAttribute("target", "_blank");
      const { title, body } = report((await link.getAttribute("href"))!);
      expect(title).toMatch(/^Problem/);
      expect(body).toMatch(/Setup \(Optical tweezer\): http\S+#setup=\S+/);
      expect(body).toMatch(new RegExp(`Version: (?:${build.label.source})`));
      await expect(page.getByRole("dialog", { name: "Help" })).toBeInViewport({ ratio: 1 });
      await expectNoSidewaysScroll(page);
      await shot(page, `release-help-${view}-${scheme}`);
      // File → Report a problem is in reach too
      await page.keyboard.press("Escape");
      await page.getByTestId("file-menu").click();
      await expect(page.getByTestId("file-report")).toBeInViewport();
      await expectNoSidewaysScroll(page);
    });
  });
}

test("File → Report a problem opens a new issue in a new tab, with the setup's link and the build", async ({ page, context }) => {
  await open(page, "preset=tweezer");
  const build = await expectedBuild(page);
  // GitHub is not reached from the tests: the new tab's address is enough
  await context.route("https://github.com/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<p>issue form</p>" }));
  await page.getByTestId("file-menu").click();
  await expect(page.getByTestId("file-report")).toContainText("Report a problem");
  const [tab] = await Promise.all([context.waitForEvent("page"), page.getByTestId("file-report").click()]);
  const { body } = report(tab.url());
  const link = /Setup \(Optical tweezer\): (\S+)/.exec(body)![1];
  // the link opens this very setup
  expect(link).toContain("#setup=");
  await page.goto(link);
  await expect(page.getByTestId("setup-name")).toHaveText("Optical tweezer");
  expect(body).toMatch(new RegExp(`Version: (?:${build.label.source})`));
  if (build.manifest?.commit) expect(body).toContain(`(commit ${build.manifest.commit})`);
  await tab.close();
});

test("Copy as Python installs the commit the page runs, from GitHub", async ({ page }) => {
  await open(page, "preset=tweezer");
  const build = await expectedBuild(page);
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-python").click();
  const code = page.getByTestId("python-code");
  await expect(code).toContainText("exact code this page runs");
  await expect(code).toContainText(new RegExp(`# pip install "git\\+https://github\\.com/macroscopicquantumoptics/levtrap${build.commit.source}`));
  await expect(code).not.toContainText("pip install levtrap");
});

test("the results files say which levtrap computed them and when, or that they were recorded", async ({ page }) => {
  await open(page, "preset=tweezer");
  const build = await expectedBuild(page);
  // the preset's recorded numbers: recorded, with their version, and no time
  expect((await saved(page, "file-results-csv")).split("\n")[0]).toBe(`# levtrap ${RECORDED.tweezer!.engine}, recorded with the preset (the time of the recording is not kept)`);
  const recorded = JSON.parse(await saved(page, "file-results-json"));
  expect(recorded.result.recorded).toBe(true);
  expect(recorded.result.engine).toBe(RECORDED.tweezer!.engine);
  expect(recorded.result.computed).toBeUndefined();

  // computed on the page: the engine and the time, ISO 8601
  const before = Date.now();
  await selectPart(page, "field:0");
  await setField(page, "beam0-power", "120 mW");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await settled(page);
  const first = (await saved(page, "file-results-csv")).split("\n")[0];
  expect(first).toMatch(new RegExp(`^# levtrap \\S.*, computed ${ISO.source}$`));
  const json = JSON.parse(await saved(page, "file-results-json"));
  expect(json.result.recorded).toBeUndefined();
  expect(json.result.computed).toMatch(ISO);
  expect(Date.parse(json.result.computed)).toBeGreaterThanOrEqual(before - 1000);
  expect(first.endsWith(json.result.computed)).toBe(true);
  // these tests run the local Python engine, which has no build string: its package version, named as local.
  // In the Pyodide worker it is the wheel's build string (engine.spec.ts checks that under E2E_PYODIDE=1).
  expect(json.result.engine).toMatch(/^\d+\.\d+\.\d+ \(local Python engine\)$/);
  // the page that exported it
  expect(json.levtrap ?? "").toMatch(build.version);
});
