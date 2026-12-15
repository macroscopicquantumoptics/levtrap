/**
 * "How levtrap is checked" (#224): the panel from the top bar's Checks button, the Checked tag in the results strip,
 * and Open this setup. The app shows only what levtrap reproduces (#281); the differences are on the validation page.
 */
import { expect, test } from "@playwright/test";
import { expectNoSidewaysScroll, open, selectPart, setField, settled, shot } from "./helpers";
import { REPORT } from "../../src/validation/report.ts";

test("the Checks button opens the panel: what levtrap reproduces, the numbers, a count of the rest, how to repeat, the full page", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.getByTestId("checks-button").click();
  const panel = page.getByTestId("checks");
  await expect(panel).toBeVisible();
  // the summary counts only what levtrap reproduces (#281)
  await expect(page.getByTestId("checks-summary")).toHaveText("levtrap reproduces 4 theory papers and 2 experiments.");
  // what to expect from a paper, under the summary (#265)
  await expect(page.getByTestId("checks-expect")).toContainText("What to expect from a paper: levtrap predicts the shape of a trap (the frequency ratios) within a few %.");
  await expect(page.getByTestId("checks-expect")).toContainText("File → My trap → Calibrate");
  // the exact checks first, each group linked to the validation page
  await expect(page.getByTestId("checks-exact").getByRole("link", { name: "Against other codes" })).toHaveAttribute("href", /\/validation\/#codes$/);
  // the theory and simulation papers that agree, each linked to its row of the validation page (#265); none that partly agrees
  const theory = page.getByTestId("checks-theory-paper");
  await expect(theory).toHaveCount(REPORT.theory.filter((t) => t.status === "agrees").length);
  await expect(theory.filter({ hasText: "Maurer et al." })).toHaveCount(0);
  const first = await page.evaluate(() => {
    const t = document.querySelector('[data-testid="checks-theory"]')!;
    const e = document.querySelector('[data-testid="checks-experiments"]')!;
    return Boolean(t.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(first).toBe(true);
  // the Paul trap agrees, and says neutrally where the paper's approximation parts from the exact solution (#271)
  const gupta = theory.filter({ hasText: "Gupta et al." });
  await expect(gupta).toHaveAttribute("data-status", "agrees");
  await expect(gupta.getByTestId("checks-theory-aside")).toHaveText("levtrap's exact Floquet solution differs from the paper's approximation by 4 % at q = 0.57.");
  await expect(gupta.getByTestId("checks-theory-link")).toHaveAttribute("href", /\/validation\/#theory-gupta2026_paul$/);
  // the experiments reproduced: Tebbenjohanns et al. with its power calibrated on f_x, and Illetschek et al.
  const papers = page.getByTestId("checks-paper");
  await expect(papers).toHaveCount(2);
  const teb = papers.filter({ hasText: "Tebbenjohanns et al." });
  await expect(teb.getByTestId("checks-calibrated")).toContainText("Power not stated (where the 1.2 W was measured, and how the asphere is filled): calibrated on fx, the other frequencies predicted.");
  await expect(teb.locator('tr[data-calibrated="true"]')).toContainText("202 kHz");
  await expect(teb.locator('tr[data-calibrated="true"] td').last()).toHaveText("calibrated");
  await expect(teb.locator('tr[data-calibrated="false"]')).toHaveCount(2);
  const illetschek = papers.filter({ hasText: "Illetschek et al." });
  await expect(illetschek.locator('td[data-agrees="true"]').first()).toHaveText("✓");
  await expect(illetschek.getByTestId("checks-calibrated")).toHaveCount(0);
  // values in lab units, as the strip shows them
  await expect(illetschek.getByTestId("checks-table")).toContainText("10.4 kHz");
  // no paper with a difference by name, no ✗, no "Differs": one line counts them, with the validation page
  await expect(panel).not.toContainText("Jain");
  await expect(panel).not.toContainText("Zheng");
  await expect(panel).not.toContainText("Differs");
  await expect(panel.locator('td[data-agrees="false"]')).toHaveCount(0);
  await expect(page.getByTestId("checks-also")).toHaveText("Also compared: 6 papers with an open difference, each with its reason, on the validation page.");
  await expect(page.getByTestId("checks-also-link")).toHaveAttribute("href", /\/validation\/?$/);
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

test("the tag: Checked, naming what agrees and never what differs (#281); none once edited or with nothing reproduced; a click opens the panel", async ({ page }) => {
  await open(page, "preset=ws2-bottle");
  await expect(page.getByTestId("check-tag")).toHaveText("Checked");
  await expect(page.getByTestId("check-tag")).toHaveAttribute("title", /whose numbers levtrap reproduces/);
  await open(page, "preset=tweezer");
  // OTT, the analytic limits and Tebbenjohanns et al. agree on the tweezer: the hover names them (#281)
  await expect(page.getByTestId("check-tag")).toHaveText("Checked");
  await expect(page.getByTestId("check-tag")).toHaveAttribute("title", "Checked against OTT, the analytic limits and Tebbenjohanns et al. 2021.");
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
