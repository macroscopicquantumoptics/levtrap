/**
 * The particle's index from a table: a page of the refractiveindex.info database, or a measurement
 * pasted or opened from a file (levtrap.setup's particle.nk). The table is interpolated at each
 * beam's wavelength; the dialog shows what that gives before it is applied.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { BeamField, Setup } from "../engine/types.ts";
import { formatNumber } from "../lib/format.ts";
import { catalogPages, nkAt, pageIndex, pageRows, parseMeasured, rangeText, RI_BASE, RI_CATALOG, riPageUrl, searchPages, trimRows, type LengthUnit, type NkRow, type RiPage } from "./nk.ts";
import { wavelengthText } from "./model.ts";
import { Icon } from "./ui/Icon.tsx";
import ui from "./ui/ui.module.css";
import styles from "./NkImport.module.css";

export interface NkTable {
  nk: NkRow[];
  nk_source: string;
}

interface Props {
  open: boolean;
  setup: Setup;
  onClose(): void;
  onApply(table: NkTable): void;
}

/** The beams' wavelengths, shortest first; 1064 nm for a trap with no beam (the index is then unused). */
const beamWavelengths = (setup: Setup) => {
  const w = [...new Set(setup.trap.fields.filter((f): f is BeamField => f.kind === "beam").map((b) => b.wavelength))].sort((a, b) => a - b);
  return w.length ? w : [1.064e-6];
};

export function NkImport({ open, setup, onClose, onApply }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`${ui.island} ${styles.dialog}`}
      aria-labelledby="nk-title"
      data-testid="nk-import"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open && <Body setup={setup} onClose={onClose} onApply={onApply} />}
    </dialog>
  );
}

function Body({ setup, onClose, onApply }: Omit<Props, "open">) {
  const [tab, setTab] = useState<"ri" | "measured">("ri");
  const wavelengths = beamWavelengths(setup);
  return (
    <div className={styles.body}>
      <header className={styles.head}>
        <div>
          <h2 id="nk-title" className={styles.title}>
            The particle&apos;s n and k from a table
          </h2>
          <p className={styles.lead}>
            From the refractiveindex.info database, or your own measurement. levtrap interpolates it at each beam&apos;s wavelength ({wavelengths.map(wavelengthText).join(", ")}); the density stays as it is.
          </p>
        </div>
        <button type="button" className={ui.iconButton} aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div className={styles.tabs} role="tablist" aria-label="Where the index comes from">
        <button type="button" role="tab" aria-selected={tab === "ri"} className={styles.tab} onClick={() => setTab("ri")} data-testid="nk-tab-ri">
          refractiveindex.info
        </button>
        <button type="button" role="tab" aria-selected={tab === "measured"} className={styles.tab} onClick={() => setTab("measured")} data-testid="nk-tab-measured">
          My measurement
        </button>
      </div>
      {tab === "ri" ? <FromDatabase wavelengths={wavelengths} onApply={onApply} /> : <FromMeasurement wavelengths={wavelengths} onApply={onApply} />}
    </div>
  );
}

/** What the table gives at each beam's wavelength, and the button that applies it. */
function Preview({ rows, source, wavelengths, onApply, note }: { rows: NkRow[]; source: string; wavelengths: number[]; onApply(t: NkTable): void; note?: string }) {
  const kept = trimRows(rows, wavelengths);
  const at = wavelengths.map((w) => [w, nkAt(kept, w)] as const);
  const missing = at.filter(([, v]) => !v).map(([w]) => wavelengthText(w));
  return (
    <div className={styles.preview} data-testid="nk-preview">
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Wavelength</th>
            <th scope="col">n</th>
            <th scope="col">k</th>
          </tr>
        </thead>
        <tbody>
          {at.map(([w, v]) => (
            <tr key={w}>
              <th scope="row">{wavelengthText(w)}</th>
              <td>{v ? formatNumber(v.n, 5) : "—"}</td>
              <td>{v ? formatNumber(v.k, 3) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={styles.note}>
        {kept.length} rows kept, {rangeText(kept)}
        {kept.length < rows.length ? ` (of ${rows.length}: a share link carries the table)` : ""}. Source: {source}.{note ? ` ${note}` : ""}
      </p>
      {missing.length > 0 ? (
        <p className={styles.status} data-error="" role="alert">
          The table has no index at {missing.join(", ")}: add rows there.
        </p>
      ) : (
        <button type="button" className={`${ui.button} ${styles.primary}`} onClick={() => onApply({ nk: kept, nk_source: source })} data-testid="nk-apply">
          Use this index
        </button>
      )}
    </div>
  );
}

// the catalog, fetched once per page
let catalog: Promise<RiPage[]> | null = null;
const yaml = () => import("js-yaml");
async function fetchYaml(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
  const { load } = await yaml();
  return load(await r.text());
}
const loadCatalog = () => (catalog ??= fetchYaml(RI_CATALOG).then(catalogPages).catch((e) => ((catalog = null), Promise.reject(e))));

/** The references of a page, as text (the database writes them as HTML). */
const plain = (html: unknown) =>
  String(html ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();

function FromDatabase({ wavelengths, onApply }: { wavelengths: number[]; onApply(t: NkTable): void }) {
  const [pages, setPages] = useState<RiPage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<{ page: RiPage; rows: NkRow[] | null; error: string | null; refs: string } | null>(null);
  useEffect(() => {
    let live = true;
    loadCatalog().then(
      (p) => live && setPages(p),
      (e) => live && setError(String(e?.message ?? e)),
    );
    return () => {
      live = false;
    };
  }, []);
  const found = useMemo(() => (pages ? searchPages(pages, query) : []), [pages, query]);
  const choose = async (page: RiPage) => {
    setChosen({ page, rows: null, error: null, refs: "" });
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a page's YAML, read by pageIndex
      const doc: any = await fetchYaml(`${RI_BASE}/data/${page.data}`);
      const refs = plain(doc?.REFERENCES);
      try {
        setChosen({ page, rows: pageRows(pageIndex(doc), wavelengths), error: null, refs });
      } catch (e) {
        setChosen({ page, rows: null, error: `${page.bookName}, ${page.name}: ${(e as Error).message}.`, refs });
      }
    } catch (e) {
      setChosen({ page, rows: null, error: `Could not read the page (${(e as Error).message}).`, refs: "" });
    }
  };
  const source = chosen ? `refractiveindex.info: ${chosen.page.shelf}/${chosen.page.book}/${chosen.page.page}` : "";
  return (
    <section className={styles.section} aria-label="From refractiveindex.info">
      <p className={styles.note}>
        Search the database by material or author (&quot;Si Green&quot;, &quot;polystyrene&quot;, &quot;TiO2 Devore&quot;). Its data are in the public domain (CC0), read from{" "}
        <a href="https://github.com/polyanskiy/refractiveindex.info-database" target="_blank" rel="noreferrer">
          its GitHub copy
        </a>
        .
      </p>
      {error ? (
        <p className={styles.status} data-error="" role="alert">
          Could not reach the database ({error}). Paste a measurement instead, under My measurement.
        </p>
      ) : !pages ? (
        <p className={styles.status} role="status">
          Loading the catalog…
        </p>
      ) : (
        <>
          <label className={ui.field}>
            <span className={ui.fieldLabel}>Material</span>
            <span className={ui.control}>
              <input className={`${ui.input} ${styles.textInput}`} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. SiO2 Malitson" data-testid="nk-search" />
            </span>
          </label>
          {query.trim() && (
            <ul className={styles.results} data-testid="nk-results">
              {found.length === 0 && <li className={styles.note}>Nothing found for &quot;{query}&quot;.</li>}
              {found.map((p) => (
                <li key={p.data}>
                  <button type="button" className={styles.result} aria-pressed={chosen?.page.data === p.data} onClick={() => void choose(p)}>
                    <span className={styles.resultBook}>{p.bookName}</span> <span className={styles.resultName}>{p.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {chosen && (
        <div className={styles.chosen}>
          <p className={styles.note}>
            <a href={riPageUrl(chosen.page.shelf, chosen.page.book, chosen.page.page)} target="_blank" rel="noreferrer">
              {chosen.page.bookName}, {chosen.page.name}
            </a>
            {chosen.refs ? ` — ${chosen.refs}` : ""}
          </p>
          {chosen.error ? (
            <p className={styles.status} data-error="" role="alert">
              {chosen.error}
            </p>
          ) : chosen.rows ? (
            <Preview rows={chosen.rows} source={source} wavelengths={wavelengths} onApply={onApply} />
          ) : (
            <p className={styles.status} role="status">
              Reading the page…
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function FromMeasurement({ wavelengths, onApply }: { wavelengths: number[]; onApply(t: NkTable): void }) {
  const [text, setText] = useState("");
  const [unit, setUnit] = useState<LengthUnit>("nm");
  const [source, setSource] = useState("measured");
  const parsed = useMemo(() => {
    if (!text.trim()) return null;
    try {
      return { rows: parseMeasured(text, unit), error: null };
    } catch (e) {
      return { rows: null, error: (e as Error).message };
    }
  }, [text, unit]);
  return (
    <section className={styles.section} aria-label="From a measurement">
      <p className={styles.note}>One row per line: the wavelength, n and k (k may be left out). Spaces, tabs, commas or semicolons between them; a header line is skipped. Or open a .csv or .txt file.</p>
      <textarea
        className={styles.text}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={7}
        spellCheck={false}
        placeholder={"wavelength  n       k\n532         1.4607  0\n1064        1.4496  0\n1550        1.4440  1e-6"}
        aria-label="n and k rows"
        data-testid="nk-text"
      />
      <div className={styles.row}>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>Wavelength in</span>
          <span className={ui.control}>
            <select className={ui.select} value={unit} onChange={(e) => setUnit(e.target.value as LengthUnit)} data-testid="nk-unit">
              <option value="nm">nm</option>
              <option value="um">µm</option>
            </select>
          </span>
        </label>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>Source</span>
          <span className={ui.control}>
            <input className={`${ui.input} ${styles.textInput}`} value={source} onChange={(e) => setSource(e.target.value)} data-testid="nk-source" />
          </span>
        </label>
        <label className={`${ui.button} ${styles.file}`}>
          Open a file…
          <input
            type="file"
            accept=".csv,.txt,.tsv,.dat,text/plain,text/csv"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                setText(await f.text());
                if (source === "measured") setSource(`measured (${f.name})`);
              }
            }}
          />
        </label>
      </div>
      {parsed?.error && (
        <p className={styles.status} data-error="" role="alert">
          {parsed.error}
        </p>
      )}
      {parsed?.rows && <Preview rows={parsed.rows} source={source.trim() || "measured"} wavelengths={wavelengths} onApply={onApply} />}
    </section>
  );
}
