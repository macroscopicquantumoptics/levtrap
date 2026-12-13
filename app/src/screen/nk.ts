/**
 * A particle's index as a table (levtrap.setup's particle.nk): rows [wavelength (m), n, k], typed
 * from a measurement or taken from the refractiveindex.info database (CC0; its files are read from
 * GitHub, where the database lives: github.com/polyanskiy/refractiveindex.info-database).
 *
 * The engine interpolates the table linearly at each beam's wavelength and refuses one outside it
 * (levtrap.setup.nk_at, mirrored by nkAt). A table travels in every share link, so the rows kept are
 * those about the beams' wavelengths (trimRows), at most NK_MAX_ROWS.
 */
import { NK_MAX_ROWS } from "../engine/validate.ts";

export type NkRow = [number, number, number];

/** The database as served from GitHub: the catalog and each page's YAML file. */
export const RI_BASE = "https://raw.githubusercontent.com/polyanskiy/refractiveindex.info-database/master/database";
export const RI_CATALOG = `${RI_BASE}/catalog-nk.yml`;
/** A page on the refractiveindex.info site, for the source line and the link. */
export const riPageUrl = (shelf: string, book: string, page: string) =>
  `https://refractiveindex.info/?shelf=${encodeURIComponent(shelf)}&book=${encodeURIComponent(book)}&page=${encodeURIComponent(page)}`;

/** n and k at a wavelength, linear between rows; null outside the table (levtrap.setup.nk_at). */
export function nkAt(rows: NkRow[], wavelength: number): { n: number; k: number } | null {
  if (!rows.length) return null;
  const lo = rows[0][0];
  const hi = rows[rows.length - 1][0];
  if (wavelength < lo * (1 - 1e-9) - 1e-12 || wavelength > hi * (1 + 1e-9) + 1e-12) return null;
  for (let i = 1; i < rows.length; i++) {
    const [w0, n0, k0] = rows[i - 1];
    const [w1, n1, k1] = rows[i];
    if (wavelength <= w1) {
      const t = Math.min(Math.max((wavelength - w0) / (w1 - w0), 0), 1);
      return { n: n0 + t * (n1 - n0), k: k0 + t * (k1 - k0) };
    }
  }
  const last = rows[rows.length - 1];
  return { n: last[1], k: last[2] };
}

/** "532–1550 nm", or "1064 nm" for one row. */
export function rangeText(rows: NkRow[]): string {
  const nm = (w: number) => `${+(w * 1e9).toPrecision(4)}`;
  if (!rows.length) return "no rows";
  return rows.length === 1 ? `${nm(rows[0][0])} nm` : `${nm(rows[0][0])}–${nm(rows[rows.length - 1][0])} nm`;
}

export type LengthUnit = "nm" | "um" | "m";
const UNIT: Record<LengthUnit, number> = { nm: 1e-9, um: 1e-6, m: 1 };

/**
 * Rows typed or pasted from a measurement: wavelength, n and k per line, separated by spaces, tabs,
 * commas or semicolons; k may be left out (0). Lines that do not start with a number (a header, a
 * comment) are skipped. Throws, saying which line, when a line starts with a number but is not a row.
 * The rows are sorted by wavelength; a wavelength twice is an error.
 */
export function parseMeasured(text: string, unit: LengthUnit): NkRow[] {
  const rows: NkRow[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    if (!t || !/^[+\-.\d]/.test(t)) return;
    const parts = t.split(/[\s,;]+/).filter(Boolean).map(Number);
    if (parts.length < 2 || parts.length > 3 || parts.some((v) => !Number.isFinite(v)))
      throw new Error(`Line ${i + 1}: expected wavelength, n and k (k may be left out), got "${t}"`);
    const [w, n, k = 0] = parts;
    if (!(w > 0)) throw new Error(`Line ${i + 1}: the wavelength must be positive`);
    if (!(n > 0)) throw new Error(`Line ${i + 1}: n must be positive`);
    if (k < 0) throw new Error(`Line ${i + 1}: k must not be negative`);
    rows.push([w * UNIT[unit], n, k]);
  });
  if (!rows.length) throw new Error("No rows: paste lines of wavelength, n and k");
  rows.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < rows.length; i++)
    if (rows[i][0] === rows[i - 1][0]) throw new Error(`The wavelength ${+(rows[i][0] / UNIT[unit]).toPrecision(6)} ${unit} appears twice`);
  const top = rows[rows.length - 1][0];
  if (top > 1e-3) throw new Error(`A wavelength of ${+(top / UNIT[unit]).toPrecision(4)} ${unit} is above 1 mm: is the unit right?`);
  return rows;
}

// ---------------------------------------------------------------------------
// refractiveindex.info
// ---------------------------------------------------------------------------

/** One page of the catalog: a data set for one material. */
export interface RiPage {
  shelf: string;
  book: string;
  page: string;
  /** "Ag (Silver)" */
  bookName: string;
  /** "Johnson and Christy 1972: n,k 0.188–1.94 µm" */
  name: string;
  /** "main/Ag/nk/Johnson.yml" */
  data: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- YAML read freely, checked as it is read */
/** The catalog's pages, flattened (catalog-nk.yml: shelves of books of pages, with dividers between). */
export function catalogPages(catalog: any): RiPage[] {
  const out: RiPage[] = [];
  for (const shelf of Array.isArray(catalog) ? catalog : []) {
    if (!shelf?.SHELF) continue;
    for (const book of shelf.content ?? []) {
      if (!book?.BOOK) continue;
      for (const page of book.content ?? []) {
        if (!page?.PAGE || typeof page.data !== "string") continue;
        out.push({ shelf: String(shelf.SHELF), book: String(book.BOOK), page: String(page.PAGE), bookName: String(book.name ?? book.BOOK), name: String(page.name ?? page.PAGE), data: page.data });
      }
    }
  }
  return out;
}

/** The pages whose material or data set matches every word typed, the best first, at most `limit`. */
export function searchPages(pages: RiPage[], query: string, limit = 40): RiPage[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: [number, RiPage][] = [];
  for (const p of pages) {
    const book = `${p.book} ${p.bookName}`.toLowerCase();
    const hay = `${book} ${p.name} ${p.shelf}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) continue;
    // the book named exactly first ("Si" before "SiO2"), then the main shelf, then the rest
    const exact = words.some((w) => p.book.toLowerCase() === w) ? 0 : 1;
    scored.push([exact * 10 + (p.shelf === "main" ? 0 : 1), p]);
  }
  return scored.sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, p]) => p);
}

/** A dispersion formula of refractiveindex.info (types 1–9), λ in µm; returns n. */
export function riFormula(type: number, c: number[], um: number): number {
  const C = (i: number) => c[i] ?? 0;
  const L = um;
  const L2 = L * L;
  switch (type) {
    case 1: {
      // Sellmeier: n² − 1 = C1 + Σ C_i λ² / (λ² − C_{i+1}²)
      let s = 1 + C(0);
      for (let i = 1; i + 1 < c.length; i += 2) s += (C(i) * L2) / (L2 - C(i + 1) ** 2);
      return Math.sqrt(s);
    }
    case 2: {
      // Sellmeier-2: n² − 1 = C1 + Σ C_i λ² / (λ² − C_{i+1})
      let s = 1 + C(0);
      for (let i = 1; i + 1 < c.length; i += 2) s += (C(i) * L2) / (L2 - C(i + 1));
      return Math.sqrt(s);
    }
    case 3: {
      // polynomial: n² = C1 + Σ C_i λ^C_{i+1}
      let s = C(0);
      for (let i = 1; i + 1 < c.length; i += 2) s += C(i) * L ** C(i + 1);
      return Math.sqrt(s);
    }
    case 4: {
      // RefractiveIndex.INFO: n² = C1 + C2 λ^C3/(λ² − C4^C5) + C6 λ^C7/(λ² − C8^C9) + Σ_{i≥10} C_i λ^C_{i+1}
      let s = C(0);
      if (c.length > 1) s += (C(1) * L ** C(2)) / (L2 - C(3) ** C(4));
      if (c.length > 5) s += (C(5) * L ** C(6)) / (L2 - C(7) ** C(8));
      for (let i = 9; i + 1 < c.length; i += 2) s += C(i) * L ** C(i + 1);
      return Math.sqrt(s);
    }
    case 5: {
      // Cauchy: n = C1 + Σ C_i λ^C_{i+1}
      let s = C(0);
      for (let i = 1; i + 1 < c.length; i += 2) s += C(i) * L ** C(i + 1);
      return s;
    }
    case 6: {
      // gases: n − 1 = C1 + Σ C_i / (C_{i+1} − λ⁻²)
      let s = 1 + C(0);
      for (let i = 1; i + 1 < c.length; i += 2) s += C(i) / (C(i + 1) - 1 / L2);
      return s;
    }
    case 7: {
      // Herzberger: n = C1 + C2/(λ² − 0.028) + C3/(λ² − 0.028)² + C4 λ² + C5 λ⁴ + C6 λ⁶
      const d = 1 / (L2 - 0.028);
      return C(0) + C(1) * d + C(2) * d * d + C(3) * L2 + C(4) * L2 ** 2 + C(5) * L2 ** 3;
    }
    case 8: {
      // retro: (n² − 1)/(n² + 2) = C1 + C2 λ²/(λ² − C3) + C4 λ²
      const r = C(0) + (C(1) * L2) / (L2 - C(2)) + C(3) * L2;
      return Math.sqrt((1 + 2 * r) / (1 - r));
    }
    case 9: {
      // exotic: n² = C1 + C2/(λ² − C3) + C4 (λ − C5)/((λ − C5)² + C6)
      return Math.sqrt(C(0) + C(1) / (L2 - C(2)) + (C(3) * (L - C(4))) / ((L - C(4)) ** 2 + C(5)));
    }
    default:
      throw new Error(`formula ${type} is not one levtrap reads`);
  }
}

const numbers = (s: unknown): number[] =>
  String(s ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(Number);

/** n and k of one page, as functions of λ in µm over the range they hold. */
interface PageIndex {
  n: { from: number; to: number; at(um: number): number; grid: number[] } | null;
  k: { from: number; to: number; at(um: number): number; grid: number[] } | null;
}

function tabulated(rows: number[][], col: number) {
  const xs = rows.map((r) => r[0]);
  return {
    from: xs[0],
    to: xs[xs.length - 1],
    grid: xs,
    at(um: number) {
      for (let i = 1; i < rows.length; i++)
        if (um <= rows[i][0]) {
          const t = (um - rows[i - 1][0]) / (rows[i][0] - rows[i - 1][0]);
          return rows[i - 1][col] + t * (rows[i][col] - rows[i - 1][col]);
        }
      return rows[rows.length - 1][col];
    },
  };
}

function rowsOf(text: unknown): number[][] {
  return String(text ?? "")
    .trim()
    .split(/\r?\n/)
    .map((l) => numbers(l))
    .filter((r) => r.length >= 2 && r.every(Number.isFinite))
    .sort((a, b) => a[0] - b[0]);
}

/** A page's YAML (its DATA list) read into n(λ) and k(λ). Throws on what levtrap does not read. */
export function pageIndex(doc: any): PageIndex {
  const out: PageIndex = { n: null, k: null };
  for (const d of Array.isArray(doc?.DATA) ? doc.DATA : []) {
    const type = String(d?.type ?? "");
    if (type === "tabulated nk") {
      const rows = rowsOf(d.data);
      out.n = tabulated(rows, 1);
      out.k = tabulated(rows.map((r) => [r[0], r[2] ?? 0]), 1);
    } else if (type === "tabulated n") out.n = tabulated(rowsOf(d.data), 1);
    else if (type === "tabulated k") out.k = tabulated(rowsOf(d.data), 1);
    else if (type.startsWith("formula ")) {
      const f = Number(type.slice("formula ".length));
      const [from, to] = numbers(d.wavelength_range);
      const c = numbers(d.coefficients);
      riFormula(f, c, (from + to) / 2); // throws now on a formula levtrap does not read
      out.n = { from, to, grid: [], at: (um) => riFormula(f, c, um) };
    } else throw new Error(`this page's data ("${type}") is not a kind levtrap reads`);
  }
  if (!out.n) throw new Error("this page has no refractive index n");
  return out;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * The rows to keep from a page for beams at `wavelengths` (m): about them (0.8 to 1.25 times the
 * shortest and longest), where the page has n (and k, if it has k; k is 0 where it has none). A
 * tabulated page keeps its own rows there; a formula is sampled every 10 nm. Throws when a beam's
 * wavelength is outside the page's data.
 */
export function pageRows(index: PageIndex, wavelengths: number[]): NkRow[] {
  const n = index.n!;
  // a beam at the page's very end is inside it: 1450e-9 m is 1.4500000000000002 um, so the same slack as nkAt,
  // and then onto the end itself so that its row is the page's own
  const um = wavelengths.map((w) => {
    const x = w * 1e6;
    if (x < n.from * (1 - 1e-9) || x > n.to * (1 + 1e-9)) throw new Error(`it has n at ${+(n.from * 1e3).toPrecision(4)}–${+(n.to * 1e3).toPrecision(4)} nm, not at ${+(x * 1e3).toPrecision(4)} nm`);
    return Math.min(Math.max(x, n.from), n.to);
  });
  const lo = Math.min(...um);
  const hi = Math.max(...um);
  const from = Math.max(n.from, lo * 0.8);
  const to = Math.min(n.to, hi * 1.25);
  const grid = new Set<number>();
  for (const g of [...n.grid, ...(index.k?.grid ?? [])]) if (g >= from && g <= to) grid.add(g);
  if (!n.grid.length) for (let x = Math.ceil(from * 100) / 100; x <= to + 1e-12; x += 0.01) grid.add(+x.toFixed(6));
  for (const w of um) grid.add(w);
  grid.add(from);
  grid.add(to);
  let xs = [...grid].sort((a, b) => a - b);
  if (xs.length > NK_MAX_ROWS) xs = thin(xs, um, NK_MAX_ROWS);
  const k = index.k;
  return xs.map((x) => [x * 1e-6, n.at(x), k && x >= k.from && x <= k.to ? Math.max(k.at(x), 0) : 0]);
}

/** At most `max` of the sorted `xs`, evenly spread, always keeping the beams' wavelengths and the ends. */
function thin(xs: number[], keep: number[], max: number): number[] {
  const must = new Set([xs[0], xs[xs.length - 1], ...keep]);
  const step = (xs.length - 1) / (max - must.size - 1);
  const out = new Set(must);
  for (let i = 0; out.size < max && i * step < xs.length; i++) out.add(xs[Math.round(i * step)]);
  return [...out].sort((a, b) => a - b);
}

/** The table cut to the beams' wavelengths when it has more rows than a share link should carry. */
export function trimRows(rows: NkRow[], wavelengths: number[]): NkRow[] {
  if (rows.length <= NK_MAX_ROWS) return rows;
  const xs = thin(
    rows.map((r) => r[0]),
    wavelengths.flatMap((w) => {
      // the rows either side of each beam's wavelength, so its interpolated index is unchanged
      const i = rows.findIndex((r) => r[0] >= w);
      return i <= 0 ? [rows[Math.max(i, 0)][0]] : [rows[i - 1][0], rows[i][0]];
    }),
    NK_MAX_ROWS,
  );
  const keep = new Set(xs);
  return rows.filter((r) => keep.has(r[0]));
}
