/**
 * The particle's n and k from a table: a measurement pasted, or a page of the refractiveindex.info
 * database (served here from fixtures, as GitHub serves the database to the page).
 */
import { expect, test } from "@playwright/test";
import { open, selectPart, settled } from "./helpers";

const CATALOG = `
- SHELF: main
  name: "MAIN"
  content:
    - BOOK: Si
      name: "Si (Silicon)"
      content:
        - PAGE: Green-2008
          name: "Green 2008: n,k 0.25–1.45 µm"
          data: main/Si/nk/Green-2008.yml
    - BOOK: SiO2
      name: "SiO2 (Silicon dioxide, Silica, Quartz)"
      content:
        - PAGE: Malitson
          name: "Malitson 1965: n 0.21–6.7 µm"
          data: main/SiO2/nk/Malitson.yml
`;
const MALITSON = `
REFERENCES: "I. H. Malitson. <i>J. Opt. Soc. Am.</i> <b>55</b>, 1205 (1965)"
DATA:
  - type: formula 1
    wavelength_range: 0.21 6.7
    coefficients: 0 0.6961663 0.0684043 0.4079426 0.1162414 0.8974794 9.896161
`;
const GREEN = `
DATA:
  - type: tabulated nk
    data: |
        1.0500e+00 3.5560e+00 1.3620e-04
        1.0600e+00 3.5530e+00 9.3631e-05
        1.0700e+00 3.5500e+00 6.8118e-05
`;

test("a measurement pasted becomes the particle's index at the beam's wavelength", async ({ page }) => {
  await open(page, "preset=tweezer");
  await selectPart(page, "particle");
  await page.getByTestId("particle-nk-import").click();
  const dialog = page.getByTestId("nk-import");
  await dialog.getByTestId("nk-tab-measured").click();
  await dialog.getByTestId("nk-text").fill("wavelength n k\n1000 1.46 0\n1100 1.44 2e-6");
  // the tweezer's beam is 1064 nm: 64 % of the way from 1000 to 1100 nm
  await expect(dialog.getByTestId("nk-preview")).toContainText("1.4472");
  await dialog.getByTestId("nk-source").fill("our ellipsometry, 2026");
  await dialog.getByTestId("nk-apply").click();
  await expect(dialog).toBeHidden();
  const note = page.getByTestId("particle-nk");
  await expect(note).toContainText("n = 1.447");
  await expect(note).toContainText("1000–1100 nm");
  await expect(note).toContainText("our ellipsometry, 2026");
  await settled(page);
  await expect(page.getByTestId("verdict")).not.toContainText(/error/i);
  // removed, the material's index is back
  await page.getByTestId("particle-nk-remove").click();
  await expect(page.getByTestId("particle-nk")).toHaveCount(0);
});

test("a bad line or a table that misses the beam says so, and cannot be applied", async ({ page }) => {
  await open(page, "preset=tweezer");
  await selectPart(page, "particle");
  await page.getByTestId("particle-nk-import").click();
  const dialog = page.getByTestId("nk-import");
  await dialog.getByTestId("nk-tab-measured").click();
  await dialog.getByTestId("nk-text").fill("1000 1.46 0\n1100 abc");
  await expect(dialog.getByRole("alert")).toContainText("Line 2");
  await dialog.getByTestId("nk-text").fill("1500 1.46 0\n1600 1.45 0");
  await expect(dialog.getByRole("alert")).toContainText("no index at 1064 nm");
  await expect(dialog.getByTestId("nk-apply")).toHaveCount(0);
});

test("a refractiveindex.info page: searched, read and applied with its source", async ({ page }) => {
  await page.route("https://raw.githubusercontent.com/polyanskiy/refractiveindex.info-database/**", (route) => {
    const url = route.request().url();
    const body = url.endsWith("catalog-nk.yml") ? CATALOG : url.endsWith("Malitson.yml") ? MALITSON : url.endsWith("Green-2008.yml") ? GREEN : null;
    return body ? route.fulfill({ body, contentType: "text/plain", headers: { "access-control-allow-origin": "*" } }) : route.abort();
  });
  await open(page, "preset=tweezer");
  await selectPart(page, "particle");
  await page.getByTestId("particle-nk-import").click();
  const dialog = page.getByTestId("nk-import");
  await dialog.getByTestId("nk-search").fill("silica malitson");
  await dialog.getByTestId("nk-results").getByRole("button").first().click();
  await expect(dialog.getByTestId("nk-preview")).toContainText("1.4496");
  await expect(dialog).toContainText("Malitson. J. Opt. Soc. Am. 55, 1205 (1965)");
  await dialog.getByTestId("nk-apply").click();
  await expect(page.getByTestId("particle-nk")).toContainText("refractiveindex.info: main/SiO2/Malitson");
  await expect(page.getByTestId("particle-nk")).toContainText("n = 1.450");
  // Green's silicon has data about 1064 nm only: fine here, and its k is kept
  await page.getByTestId("particle-nk-import").click();
  await dialog.getByTestId("nk-search").fill("si green");
  await dialog.getByTestId("nk-results").getByRole("button").first().click();
  await expect(dialog.getByTestId("nk-preview")).toContainText("3.5518");
  await dialog.getByTestId("nk-apply").click();
  await expect(page.getByTestId("particle-nk")).toContainText("n = 3.552");
});
