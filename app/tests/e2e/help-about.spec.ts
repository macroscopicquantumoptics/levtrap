/**
 * Help → About names who made levtrap and where to read how to cite it
 * (#112), beside the credit to the Optical Tweezers Toolbox.
 */
import { expect, test } from "@playwright/test";
import { CITE_URL as CITE } from "../../src/lib/site";
import { expectNoSidewaysScroll, open, shot } from "./helpers";

for (const [view, scheme] of [
  ["desktop", "light"],
  ["phone", "dark"],
] as const) {
  test(`Help → About credits the authors and links to How to cite (${view}, ${scheme})`, async ({ page }) => {
    await open(page, "preset=tweezer", view, scheme);
    await page.getByTestId("help").click();
    const authors = page.getByTestId("help-authors");
    await expect(authors).toBeVisible();
    await expect(authors).toContainText("Hoàng Nguyễn and Kelvin Ho");
    await expect(authors).toContainText("Macroscopic Quantum Optics, Aalto University");
    const cite = page.getByTestId("help-cite");
    await expect(cite).toHaveText("How to cite");
    await expect(cite).toHaveAttribute("href", CITE);
    expect(CITE).toBe("https://github.com/macroscopicquantumoptics/levtrap/blob/main/README.md#how-to-cite");
    // the credit to OTT stays
    await expect(page.getByRole("dialog", { name: "Help" }).getByRole("link", { name: "Optical Tweezers Toolbox v1" })).toBeVisible();
    await authors.scrollIntoViewIfNeeded();
    await expectNoSidewaysScroll(page);
    await shot(page, `help-about-${view}-${scheme}`);
  });
}
