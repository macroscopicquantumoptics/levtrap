/**
 * "How levtrap is checked" (#224): the panel from the top bar's Checks button, the Checked / Differs tag in the
 * results strip, and Open this setup.
 */
import { expect, test } from "@playwright/test";
import { expectNoSidewaysScroll, open, selectPart, setField, settled, shot } from "./helpers";
import { REPORT } from "../../src/validation/report.ts";

test("the Checks button opens the panel: the papers, the numbers, the differences, how to repeat, the full page", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.getByTestId("checks-button").click();
  const panel = page.getByTestId("checks");
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("checks-summary")).toContainText(
    "Compared with 8 theory papers (4 agree, 4 partly) and 4 experiments (2 agree, 2 differ)",
  );
  // what to expect from a paper, under the summary (#265)
  await expect(page.getByTestId("checks-expect")).toContainText("What to expect from a paper: levtrap predicts the shape of a trap (the frequency ratios) within a few %.");
  await expect(page.getByTestId("checks-expect")).toContainText("File → My trap → Calibrate");
  // the theory and simulation papers come first, each linked to its row of the validation page (#265)
  const theory = page.getByTestId("checks-theory-paper");
  await expect(theory).toHaveCount(REPORT.theory.length);
  const first = await page.evaluate(() => {
    const t = document.querySelector('[data-testid="checks-theory"]')!;
    const e = document.querySelector('[data-testid="checks-experiments"]')!;
    return Boolean(t.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(first).toBe(true);
  const maurer = theory.filter({ hasText: "Maurer et al." });
  await expect(maurer).toHaveAttribute("data-status", "partly agrees");
  await expect(maurer).toContainText("Partly agrees");
  await expect(maurer.getByRole("link", { name: /Maurer et al\./ })).toHaveAttribute("href", "https://doi.org/10.1103/PhysRevA.108.033714");
  await expect(maurer.getByTestId("checks-theory-misses")).toContainText("Fabry–Perot extrema");
  await expect(maurer.getByTestId("checks-theory-link")).toHaveAttribute("href", /\/validation\/#theory-maurer2022$/);
  await expect(theory.filter({ hasText: "Wiscombe" }).getByTestId("checks-theory-misses")).toHaveCount(0);
  // the Paul trap agrees, and says neutrally where the paper's approximation parts from the exact solution (#271)
  const gupta = theory.filter({ hasText: "Gupta et al." });
  await expect(gupta).toHaveAttribute("data-status", "agrees");
  await expect(gupta.getByTestId("checks-theory-aside")).toHaveText("levtrap's exact Floquet solution differs from the paper's approximation by 4 % at q = 0.57.");
  // the axial pattern across the tweezer experiments, said once above them (#270)
  await expect(page.getByTestId("checks-axial-pattern")).toContainText("In all three tweezer experiments the axial frequency comes out too stiff");
  const teb = page.getByTestId("checks-paper").filter({ hasText: "Tebbenjohanns et al." });
  await expect(teb.getByTestId("checks-note")).toHaveCount(0);
  await expect(teb.getByTestId("checks-table")).toContainText("3.21");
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

test("the tag: Checked (on the tweezer too, which names the experiments that differ), none once edited or with no comparison; a click opens the panel", async ({ page }) => {
  await open(page, "preset=ws2-bottle");
  await expect(page.getByTestId("check-tag")).toHaveText("Checked");
  await expect(page.getByTestId("check-tag")).toHaveAttribute("title", /whose numbers levtrap reproduces/);
  await open(page, "preset=tweezer");
  // OTT and the analytic limits agree on the tweezer; the two experiments that differ are named on hover (#264)
  await expect(page.getByTestId("check-tag")).toHaveText("Checked");
  await expect(page.getByTestId("check-tag")).toHaveAttribute(
    "title",
    "Checked against OTT and the analytic limits. Two experiments differ: Jain et al. 2016 and Zheng et al. 2020 (see Checks).",
  );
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
