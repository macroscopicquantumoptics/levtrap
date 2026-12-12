/**
 * "How levtrap is checked" (#224): the panel from the top bar's Checks button, the Checked / Differs tag in the
 * results strip, and Open this setup.
 */
import { expect, test } from "@playwright/test";
import { expectNoSidewaysScroll, open, selectPart, setField, settled, shot } from "./helpers";

test("the Checks button opens the panel: the papers, the numbers, the differences, how to repeat, the full page", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.getByTestId("checks-button").click();
  const panel = page.getByTestId("checks");
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("checks-summary")).toContainText(/compared with 3 papers: 1 agrees, 2 differ/);
  // the two Jain et al. spheres are one paper with two tables
  const jain = page.getByTestId("checks-paper").filter({ hasText: "Jain et al." });
  await expect(jain).toHaveCount(1);
  await expect(jain.getByTestId("checks-table")).toHaveCount(2);
  // a difference is shown, with its explanation and a ✗
  await expect(jain.getByTestId("checks-note")).toContainText("issue #61");
  await expect(jain.locator('td[data-agrees="false"]').first()).toHaveText("✗");
  // the paper that agrees: ✓, and no explanation
  const illetschek = page.getByTestId("checks-paper").filter({ hasText: "Illetschek et al." });
  await expect(illetschek.locator('td[data-agrees="true"]').first()).toHaveText("✓");
  await expect(illetschek.getByTestId("checks-note")).toHaveCount(0);
  // values in lab units, as the strip shows them
  await expect(illetschek.getByTestId("checks-table")).toContainText("10.4 kHz");
  // the citation is a link
  await expect(jain.getByRole("link", { name: /Jain et al\./ })).toHaveAttribute("href", /doi\.org/);
  // how to repeat a check, and the full page
  await expect(page.getByTestId("checks-how")).toContainText("More numbers");
  await expect(page.getByTestId("checks-how")).toContainText("Copy as Python");
  await expect(page.getByTestId("checks-page")).toHaveAttribute("href", /\/validation\/?$/);
  await shot(page, "checks-panel-desktop-light");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
});

test("Open this setup for the Illetschek paper loads its preset: Checked on the strip, f_x of about 10.4 kHz", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.getByTestId("checks-button").click();
  await page.getByTestId("checks-paper").filter({ hasText: "Illetschek et al." }).getByTestId("checks-open").click();
  await expect(page.getByTestId("checks")).toBeHidden();
  await settled(page);
  await expect(page.getByTestId("check-tag")).toHaveText("Checked");
  await expect(page.getByTestId("freq-x")).toContainText("10.4 kHz");
  await shot(page, "checks-checked-desktop-light");
});

test("the tag: Checked, Differs (on the tweezer too), none once edited or with no comparison; a click opens the panel", async ({ page }) => {
  await open(page, "preset=ws2-bottle");
  await expect(page.getByTestId("check-tag")).toHaveText("Checked");
  await expect(page.getByTestId("check-tag")).toHaveAttribute("title", /whose numbers levtrap reproduces/);
  await open(page, "preset=tweezer");
  await expect(page.getByTestId("check-tag")).toHaveText("Differs");
  await expect(page.getByTestId("check-tag")).toHaveAttribute("title", /differ from a paper/);
  await page.getByTestId("check-tag").click();
  await expect(page.getByTestId("checks")).toBeVisible();
  await page.keyboard.press("Escape");
  // a preset with no comparison yet: no tag
  await open(page, "preset=paul-linear");
  await expect(page.getByTestId("check-tag")).toHaveCount(0);
  // edited: no tag
  await open(page, "preset=ws2-bottle");
  await expect(page.getByTestId("check-tag")).toHaveCount(1);
  await selectPart(page, "field:0");
  await setField(page, "beam0-power", "150 mW");
  await expect(page.getByTestId("check-tag")).toHaveCount(0);
});

test("on a phone the Checks button and the panel fit", async ({ page }) => {
  await open(page, "preset=ws2-bottle", "phone");
  await expectNoSidewaysScroll(page);
  await expect(page.getByTestId("checks-button")).toBeInViewport({ ratio: 1 });
  await page.getByTestId("checks-button").click();
  await expect(page.getByTestId("checks")).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, "checks-panel-phone-light");
});
