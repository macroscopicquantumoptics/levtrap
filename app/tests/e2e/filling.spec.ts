/** #243: the filling of an objective, from the default lens and from search. */
import { expect, test } from "@playwright/test";
import { open, setField, settled } from "./helpers";

test("searching 'filling' opens the lens's Advanced, and typing it there makes a filled objective", async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, "preset=tweezer");
  await settled(page);
  await page.getByTestId("search-open").click();
  await page.getByTestId("search-input").fill("filling");
  await page.getByTestId("search-result-input:lens:0:filling").click();
  // the default lens is a Gaussian of an NA: its filling is in Advanced, opened for it
  const field = page.getByTestId("field-lens0-filling");
  await expect(field).toBeVisible();
  await expect(field).toHaveValue("0");
  await expect(page.getByTestId("field-lens0-model")).toHaveValue("gaussian");

  // one step: the filling typed makes the lens a filled objective of the same NA
  await setField(page, "lens0-filling", "0.7");
  await expect(page.getByTestId("field-lens0-model")).toHaveValue("objective");
  await expect(page.getByTestId("advanced").locator("summary")).toContainText("objective, filling 0.7");
  await expect(page.getByTestId("field-lens0-NA")).toHaveValue("0.8");
  await settled(page);
});
