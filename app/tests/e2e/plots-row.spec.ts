/**
 * The plots row (#221): text tabs, four in the row and the rest under More, only
 * those that can compute; the engine's status is a tag in the results strip only
 * when it failed.
 */
import { expect, test } from "@playwright/test";
import { PYODIDE_URL } from "../../src/engine/protocol";
import { collectErrors, open, openTab, settled, shot } from "./helpers";

test("the row is four text tabs and More; the others are in More, in order", async ({ page }) => {
  await open(page, "preset=tweezer");
  const row = page.getByRole("tablist", { name: "Plots" });
  await expect(row.getByRole("tab")).toHaveText(["Forces", "Potential", "Sweep", "How sure?"]);
  await expect(row.locator("svg")).toHaveCount(0);
  await expect(page.getByTestId("tabs-more")).toHaveText("More");
  await page.getByTestId("tabs-more").click();
  await expect(page.getByRole("menuitem")).toContainText([/Find inputs/, /Radiation/, /Heating/, /Spectrum/]);
  // a tab in the menu says what it plots
  await expect(page.getByTestId("tab-heating")).toContainText("How fast the gas and the light heat the motion");
  await shot(page, "plots-row-more-desktop-light");
});

test("a tab chosen from More opens its plot and joins the row, and Escape closes the menu", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.getByTestId("tabs-more").click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("tab-heating")).toHaveCount(0);
  await openTab(page, "heating");
  await expect(page.getByTestId("drawer")).toHaveAttribute("data-tab", "heating");
  await expect(page.getByRole("tab", { name: "Heating" })).toHaveAttribute("aria-selected", "true");
  // closing the plot puts it back under More
  await page.getByRole("button", { name: "Close the plots" }).click();
  await expect(page.getByTestId("tab-heating")).toHaveCount(0);
});

test("a tab that cannot compute is hidden, not greyed; the open plot stays visible", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await page.getByTestId("tabs-more").click();
  await expect(page.getByTestId("tab-stability")).toHaveCount(0);
  await expect(page.getByTestId("tab-wavefront")).toHaveCount(0);
  await expect(page.locator("[data-unavailable]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  // a trap with no light: Heating is hidden too
  await open(page, "preset=paul-linear");
  await settled(page);
  await page.getByTestId("tabs-more").click();
  await expect(page.getByTestId("tab-heating")).toHaveCount(0);
  await expect(page.getByTestId("tab-stability")).toBeVisible();
});

test("the island is no wider than the results strip with the plots closed", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  const strip = (await page.getByTestId("results").boundingBox())!;
  const dock = (await page.getByRole("region", { name: "Results" }).boundingBox())!;
  expect(dock.width).toBeLessThanOrEqual(strip.width + 2);
});

test("a working engine says nothing; a failed one is a tag in the strip with the message as its hover text", async ({ page }) => {
  const errors = collectErrors(page);
  await open(page, "preset=tweezer");
  await settled(page);
  await expect(page.getByTestId("engine-status")).toHaveCount(0);

  // the browser's engine cannot start: Pyodide is not there
  await page.context().route(`${PYODIDE_URL}**`, (route) => route.fulfill({ status: 404, body: "" }));
  await page.goto("./?preset=tweezer&recorded=0");
  const tag = page.getByTestId("engine-status");
  await expect(tag).toHaveText(/Engine/, { timeout: 60_000 });
  await expect(tag).toHaveAttribute("data-state", "failed");
  await expect(tag).toHaveAttribute("title", /^The engine did not start: /);
  await shot(page, "plots-row-engine-failed-desktop-light");
  expect(errors.filter((e) => !/Failed to load|404|pyodide/i.test(e))).toEqual([]);
});
