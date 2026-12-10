import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "js-yaml";
import { getMaterial } from "../engine/materials.ts";
import { NK_MAX_ROWS } from "../engine/validate.ts";
import { catalogPages, nkAt, pageIndex, pageRows, parseMeasured, rangeText, riFormula, searchPages, trimRows, type NkRow } from "./nk.ts";

const close = (a: number, b: number, rel = 1e-9) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${a} vs ${b}`);

test("the table is linear between rows and refuses a wavelength outside it, as levtrap.setup.nk_at", () => {
  const rows: NkRow[] = [[1000e-9, 1.46, 0], [1100e-9, 1.44, 2e-6], [1600e-9, 1.4, 1e-6]];
  const at = nkAt(rows, 1050e-9)!;
  close(at.n, 1.45);
  close(at.k, 1e-6);
  assert.deepEqual(nkAt(rows, 1600e-9), { n: 1.4, k: 1e-6 });
  assert.equal(nkAt(rows, 1700e-9), null);
  assert.equal(nkAt([[1064e-9, 1.45, 0]], 1550e-9), null);
  assert.equal(rangeText(rows), "1000–1600 nm");
  assert.equal(rangeText([[1064e-9, 1.45, 0]]), "1064 nm");
});

test("a measurement pasted: any separator, a header skipped, k optional, sorted, in the unit chosen", () => {
  const rows = parseMeasured("# my ellipsometry\nlambda n k\n1550, 1.44, 1e-6\n1064\t1.45\n\n532;1.46;0\n", "nm");
  const want = [[532e-9, 1.46, 0], [1064e-9, 1.45, 0], [1550e-9, 1.44, 1e-6]];
  assert.equal(rows.length, 3);
  rows.forEach((r, i) => r.forEach((v, j) => (want[i][j] ? close(v, want[i][j], 1e-12) : assert.equal(v, 0))));
  close(parseMeasured("1.064 1.45 0", "um")[0][0], 1.064e-6, 1e-12);
});

test("a bad measurement says which line", () => {
  assert.throws(() => parseMeasured("1064 1.45 0\n1550 abc 0", "nm"), /Line 2/);
  assert.throws(() => parseMeasured("1064 -1.45", "nm"), /Line 1: n must be positive/);
  assert.throws(() => parseMeasured("1064 1.45 -0.1", "nm"), /k must not be negative/);
  assert.throws(() => parseMeasured("1064 1.45\n1064 1.46", "nm"), /appears twice/);
  assert.throws(() => parseMeasured("lambda n k", "nm"), /No rows/);
  assert.throws(() => parseMeasured("1064 1.45", "m"), /above 1 mm: is the unit right/);
});

test("refractiveindex.info's formulas, against values worked out by hand", () => {
  // Malitson 1965, fused silica (formula 1): levtrap.materials gives 1.4496309898590634 at 1064 nm
  const malitson = [0, 0.6961663, 0.0684043, 0.4079426, 0.1162414, 0.8974794, 9.896161];
  close(riFormula(1, malitson, 1.064), 1.4496309898590634, 1e-12);
  close(riFormula(1, malitson, 1.55), 1.444023621703261, 1e-12);
  // the same silica as formula 2 (the poles squared)
  const two = [0, 0.6961663, 0.0684043 ** 2, 0.4079426, 0.1162414 ** 2, 0.8974794, 9.896161 ** 2];
  close(riFormula(2, two, 1.064), 1.4496309898590634, 1e-12);
  // and as formula 4, its first two terms the first two poles (C3 = 2, C5 = 2), the third not needed at 1 um to 1e-3
  close(riFormula(4, [1, 0.6961663, 2, 0.0684043, 2, 0.4079426, 2, 0.1162414, 2], 1.064), Math.sqrt(1 + 0.6961663 / (1 - (0.0684043 / 1.064) ** 2) + 0.4079426 / (1 - (0.1162414 / 1.064) ** 2)), 1e-12);
  // polynomial (3) and Cauchy (5)
  close(riFormula(3, [2, -0.01, 2], 1.5), Math.sqrt(2 - 0.0225), 1e-12);
  close(riFormula(5, [1.5, 0.004, -2], 0.5), 1.516, 1e-12);
  // gases (6): air, Ciddor's two-term form 1 + 0.05792105/(238.0185 − λ⁻²) + 0.00167917/(57.362 − λ⁻²)
  close(riFormula(6, [0, 0.05792105, 238.0185, 0.00167917, 57.362], 1.064), 1 + 0.05792105 / (238.0185 - 1 / 1.064 ** 2) + 0.00167917 / (57.362 - 1 / 1.064 ** 2), 1e-12);
  // Herzberger (7), retro (8) and exotic (9) by their definitions
  const d = 1 / (1.2 ** 2 - 0.028);
  close(riFormula(7, [1.5, 0.01, 0.001, -0.002, 1e-5, 1e-7], 1.2), 1.5 + 0.01 * d + 0.001 * d * d - 0.002 * 1.44 + 1e-5 * 1.44 ** 2 + 1e-7 * 1.44 ** 3, 1e-12);
  const r = 0.2 + (0.05 * 1.44) / (1.44 - 0.01) + 0.001 * 1.44;
  close(riFormula(8, [0.2, 0.05, 0.01, 0.001], 1.2), Math.sqrt((1 + 2 * r) / (1 - r)), 1e-12);
  close(riFormula(9, [2, 0.1, 0.02, 0.3, 0.5, 0.04], 1.2), Math.sqrt(2 + 0.1 / (1.44 - 0.02) + (0.3 * 0.7) / (0.49 + 0.04)), 1e-12);
  assert.throws(() => riFormula(12, [], 1), /not one levtrap reads/);
});

const GREEN = `
DATA:
  - type: tabulated nk
    data: |
        1.0500e+00 3.5560e+00 1.3620e-04
        1.0600e+00 3.5530e+00 9.3631e-05
        1.0700e+00 3.5500e+00 6.8118e-05
        1.5000e+00 3.4850e+00 0
        1.6000e+00 3.4780e+00 0
`;

const SCHOTT = `
DATA:
  - type: formula 2
    wavelength_range: 0.37 2.5
    coefficients: 0 0.6961663 0.00467914826 0.4079426 0.0135120631 0.8974794 97.9340025
  - type: tabulated k
    data: |
        0.370 4.6e-06
        1.000 1.0e-08
        2.500 2.0e-06
`;

test("a tabulated page keeps its rows about the beam, and the beam's own wavelength", () => {
  const rows = pageRows(pageIndex(load(GREEN)), [1064e-9]);
  assert.deepEqual(rows.map((r) => +(r[0] * 1e9).toFixed(3)), [1050, 1060, 1064, 1070, 1330]);
  const at = nkAt(rows, 1064e-9)!;
  close(at.n, 3.553 - 0.4 * 0.003, 1e-12);
  close(at.k, 9.3631e-5 + 0.4 * (6.8118e-5 - 9.3631e-5), 1e-9);
  assert.throws(() => pageRows(pageIndex(load(GREEN)), [532e-9]), /1050–1600 nm, not at 532 nm/);
});

test("a formula page is sampled every 10 nm, its k from its own table where it has one", () => {
  const rows = pageRows(pageIndex(load(SCHOTT)), [1064e-9, 1550e-9]);
  close(rows[0][0], 1064e-9 * 0.8, 1e-12);
  close(rows[rows.length - 1][0], 1550e-9 * 1.25, 1e-12);
  const at = nkAt(rows, 1064e-9)!;
  close(at.n, 1.4496309898590634, 1e-6); // the silica poles squared, as above
  assert.ok(at.k > 0 && at.k < 1e-6);
  assert.ok(rows.length < NK_MAX_ROWS);
});

test("a page levtrap cannot read says so", () => {
  assert.throws(() => pageIndex(load("DATA:\n  - type: tabulated k\n    data: '1 0.1'\n")), /no refractive index n/);
  assert.throws(() => pageIndex(load("DATA:\n  - type: formula 12\n    wavelength_range: 1 2\n    coefficients: 1\n")), /not one levtrap reads/);
});

test("the catalog's pages, and the search that finds them", () => {
  const catalog = load(`
- DIVIDER: "Research data"
- SHELF: main
  name: "MAIN"
  content:
    - DIVIDER: "Si"
    - BOOK: Si
      name: "Si (Silicon)"
      content:
        - DIVIDER: "Experimental"
        - PAGE: Green-2008
          name: "Green 2008: n,k 0.25–1.45 µm"
          data: main/Si/nk/Green-2008.yml
    - BOOK: SiO2
      name: "SiO2 (Silicon dioxide, Silica, Quartz)"
      content:
        - PAGE: Malitson
          name: "Malitson 1965: n 0.21–6.7 µm"
          data: main/SiO2/nk/Malitson.yml
- SHELF: glass
  name: "GLASS"
  content:
    - BOOK: fused_silica
      name: "Fused silica"
      content:
        - PAGE: Malitson
          name: "Malitson 1965"
          data: glass/fused_silica/nk/Malitson.yml
`);
  const pages = catalogPages(catalog);
  assert.equal(pages.length, 3);
  assert.deepEqual(searchPages(pages, "si").map((p) => p.data)[0], "main/Si/nk/Green-2008.yml");
  assert.deepEqual(searchPages(pages, "silica malitson").map((p) => p.data), ["main/SiO2/nk/Malitson.yml", "glass/fused_silica/nk/Malitson.yml"]);
  assert.deepEqual(searchPages(pages, ""), []);
});

test("a long table is cut to the share link's limit, keeping the rows about each beam", () => {
  const rows: NkRow[] = Array.from({ length: 1000 }, (_, i) => [300e-9 + i * 1e-9, 1.5 + i * 1e-4, 0]);
  const cut = trimRows(rows, [1064.5e-9]);
  assert.ok(cut.length <= NK_MAX_ROWS);
  assert.deepEqual(nkAt(cut, 1064.5e-9), nkAt(rows, 1064.5e-9));
  assert.equal(trimRows(rows.slice(0, 10), [305e-9]).length, 10);
});

test("silicon from refractiveindex.info is levtrap's silicon (#171): the page the preset cites, read as the picker reads it", () => {
  // the database's main/Si/nk/Green-2008.yml, verbatim (CC0); getMaterial is held to levtrap.materials in materials.test.ts
  const page = readFileSync(new URL("../../../tests/data/refractiveindex/main/Si/nk/Green-2008.yml", import.meta.url), "utf8");
  for (const wl of [400e-9, 532e-9, 780e-9, 976e-9, 1064e-9, 1300e-9, 1450e-9]) {
    const at = nkAt(pageRows(pageIndex(load(page)), [wl]), wl)!;
    const si = getMaterial("Si", wl);
    close(at.n, si.n, 1e-12);
    close(at.k, si.k, 1e-9);
  }
});
