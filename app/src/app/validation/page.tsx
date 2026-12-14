import type { Metadata } from "next";
import Link from "next/link";
import { REPO_URL, SITE_NAME } from "@/lib/site";
import { g, paperTone, pieces, REPORT, subscripts, theoryTone, type Paper } from "@/validation/report";
import styles from "@/validation/Validation.module.css";

/**
 * How levtrap is checked: every claim with the test that holds it, every paper
 * with its status and every comparison (src/levtrap/validation.py writes the
 * data, src/validation/report.json; docs/validation/README.md is the same as
 * markdown). A static page: no engine, nothing computed in the browser.
 */

export const metadata: Metadata = {
  title: `How ${SITE_NAME} is checked`,
  description:
    "Every check of levtrap's physics: against OTT, an independent Mie code, a Richards-Wolf focus, closed-form theory and published experiments, each with the test that runs it.",
};

const TONE_WORD = { agrees: "agrees", partly: "partly agrees", disagrees: "disagrees", untested: "not tested yet" } as const;
const issueUrl = (n: number) => `${REPO_URL}/issues/${n}`;

/** Text with its subscripts set as subscripts. */
function Sub({ text }: { text: string }) {
  return (
    <>
      {subscripts(text).map((s, i) => (
        <span key={i}>
          {s.base}
          {s.sub && <sub>{s.sub}</sub>}
        </span>
      ))}
    </>
  );
}

function Prose({ text }: { text: string }) {
  return (
    <>
      {pieces(text, REPO_URL).map((p, i) =>
        p.kind === "link" ? (
          <a key={i} href={p.href} className={styles.code}>
            {p.text}
          </a>
        ) : p.kind === "code" ? (
          // a test's name is the evidence, not the claim: quieter than the words round it
          <code key={i} className={styles.code} data-test={p.text.startsWith("test_") || undefined}>
            {p.text}
          </code>
        ) : p.kind === "em" ? (
          <em key={i}>{p.text}</em>
        ) : (
          <Sub key={i} text={p.text} />
        ),
      )}
    </>
  );
}

function Status({ paper }: { paper: Paper }) {
  const tone = paperTone(paper);
  // the status in words, each issue it names a link; "not tested:" is the badge's
  const detail = paper.status.replace(/^not tested: /, "");
  return (
    <>
      <span className={styles.badge} data-tone={tone}>
        {TONE_WORD[tone]}
      </span>{" "}
      <span className={styles.status}>
        {detail.split(/(issue #\d+)/).map((part, i) => {
          const n = /^issue #(\d+)$/.exec(part);
          return n ? (
            <a key={i} href={issueUrl(Number(n[1]))}>
              {part}
            </a>
          ) : (
            <span key={i}>{part}</span>
          );
        })}
      </span>
    </>
  );
}

const unitOf = (u: string) => (u === "kT" ? "k_BT" : u);

export default function ValidationPage() {
  const { groups, papers, comparisons, theory } = REPORT;
  const tested = papers.filter((p) => p.tested);
  const agreeing = tested.filter((p) => p.agrees);
  const checks = groups.flatMap((x) => x.checks).length;
  return (
    <div className={styles.page}>
      <header className={styles.bar}>
        <Link href="/" className={styles.wordmark}>
          lev<span>trap</span>
        </Link>
        <Link href="/" className={styles.open} data-testid="validation-open-app">
          Open the app
        </Link>
      </header>

      <main className={styles.main}>
        <h1 className={styles.title}>How levtrap is checked</h1>
        <p className={styles.lead}>
          Every claim on this page is a test in the{" "}
          <a href={`${REPO_URL}/tree/main/tests`}>repository</a>. The tests run on every push, and the site is published only when they
          pass, so what this page says is what the code does today.
        </p>

        <dl className={styles.stats} data-testid="validation-stats">
          {groups.map((x) => (
            <div key={x.id}>
              <dt>{x.title}</dt>
              <dd>
                <a href={`#${x.id}`}>
                  {x.checks.length} {x.checks.length === 1 ? "check" : "checks"}
                </a>
              </dd>
            </div>
          ))}
          <div>
            <dt>Published experiments</dt>
            <dd>
              <a href="#experiments">
                {agreeing.length} of {tested.length} agree
              </a>
              <span className={styles.statNote}>{papers.length - tested.length} more papers to compare</span>
            </dd>
          </div>
          <div>
            <dt>Theory and simulation papers</dt>
            <dd>
              <a href="#theory">
                {theory.filter((t) => t.status === "agrees").length} of {theory.length} agree
              </a>
              <span className={styles.statNote}>{theory.filter((t) => t.status === "not read").length} not read yet</span>
            </dd>
          </div>
        </dl>

        {groups.map((group) => (
          <section key={group.id} id={group.id} className={styles.section} aria-labelledby={`${group.id}-title`}>
            <h2 id={`${group.id}-title`}>{group.title}</h2>
            <p className={styles.intro}>
              <Sub text={group.intro} />
            </p>
            <ul className={styles.checks}>
              {group.checks.map((c) => (
                <li key={c.title} className={styles.check} data-testid="validation-check">
                  <h3>{c.title}</h3>
                  <p>
                    <Prose text={c.text} />
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <section id="experiments" className={styles.section} aria-labelledby="experiments-title">
          <h2 id="experiments-title">Published experiments</h2>
          <p className={styles.intro}>
            <Prose text={REPORT.references_intro} />
          </p>
          <div className={styles.scroll}>
            <table className={styles.table} data-testid="validation-papers">
              <thead>
                <tr>
                  <th>Paper</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {papers.map((p) => (
                  <tr key={p.id}>
                    <td className={styles.paper}>{p.url ? <a href={p.url}>{p.citation}</a> : p.citation}</td>
                    <td>
                      <Status paper={p} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className={styles.subhead}>Every comparison</h3>
          <div className={styles.scroll}>
            <table className={`${styles.table} ${styles.numbers}`} data-testid="validation-comparisons">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Quantity</th>
                  <th>Paper</th>
                  <th>levtrap</th>
                  <th>Ratio</th>
                  <th>Tolerance</th>
                  <th>Agrees</th>
                </tr>
              </thead>
              <tbody>
                {comparisons.map((c) => (
                  <tr key={`${c.reference}-${c.quantity}`} data-agrees={c.agrees}>
                    <td>{c.reference}</td>
                    <td>{c.quantity}</td>
                    <td>
                      {g(c.paper)} <Sub text={unitOf(c.unit)} />
                    </td>
                    <td>
                      {g(c.levtrap)} <Sub text={unitOf(c.unit)} />
                    </td>
                    <td>{g(c.ratio)}</td>
                    <td>±{g(100 * c.tolerance, 2)} %</td>
                    <td>{c.agrees ? "yes" : "no"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.intro} data-testid="validation-axial-pattern">
            <Prose text={REPORT.axial_pattern} />
          </p>
        </section>

        <section id="theory" className={styles.section} aria-labelledby="theory-title">
          <h2 id="theory-title">Theory and simulation papers</h2>
          <p className={styles.intro}>
            <Prose text={REPORT.theory_intro} />
          </p>
          <div className={styles.scroll}>
            <table className={styles.table} data-testid="validation-theory">
              <thead>
                <tr>
                  <th>Paper</th>
                  <th>Compares</th>
                  <th>Tolerance</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {theory.map((t) => (
                  <tr key={t.id} id={`theory-${t.id}`}>
                    <td className={styles.paper}>
                      {t.url ? <a href={t.url}>{t.paper}</a> : t.paper} (<a href={issueUrl(t.issue)}>#{t.issue}</a>)
                    </td>
                    <td>
                      <Sub text={t.compares} />
                    </td>
                    <td>{t.tolerance}</td>
                    <td>
                      <span className={styles.badge} data-tone={theoryTone(t)}>
                        {t.status}
                      </span>{" "}
                      <span className={styles.status}>
                        {t.why}{" "}
                        <a href={`${REPO_URL}/blob/main/${t.script_path}`} className={styles.code}>
                          {t.script}
                        </a>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="limits" className={styles.section} aria-labelledby="limits-title">
          <h2 id="limits-title">Where the approximations part</h2>
          <p className={styles.intro}>levtrap computes each trap two ways where it can, and switches to the exact one, with a warning, where the simple one fails.</p>

          <h3 className={styles.subhead}>Mie theory against the dipole approximation</h3>
          <p className={styles.intro}>
            <Sub text={REPORT.mie_vs_dipole_intro} />
          </p>
          <div className={styles.scroll}>
            <table className={`${styles.table} ${styles.numbers}`}>
              <caption>Dipole stiffness over Mie stiffness, per axis</caption>
              <thead>
                <tr>
                  <th>Radius</th>
                  <th>k a</th>
                  <th>x</th>
                  <th>y</th>
                  <th>z</th>
                </tr>
              </thead>
              <tbody>
                {REPORT.mie_vs_dipole.map((r) => (
                  <tr key={r.radius}>
                    <td>{g(r.radius * 1e9)} nm</td>
                    <td>{g(r.ka)}</td>
                    {r.stable ? (
                      <>
                        <td>{g(r.x)}</td>
                        <td>{g(r.y)}</td>
                        <td>{g(r.z)}</td>
                      </>
                    ) : (
                      <td colSpan={3}>no stable trap (Mie)</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className={styles.subhead}>Pseudopotential against the exact Mathieu solution</h3>
          <p className={styles.intro}>
            <Sub text={REPORT.pseudo_vs_exact_intro} />
          </p>
          <div className={styles.scroll}>
            <table className={`${styles.table} ${styles.numbers}`}>
              <thead>
                <tr>
                  <th>
                    <Sub text="q_r" />
                  </th>
                  <th>
                    <Sub text="q_z" />
                  </th>
                  <th>
                    <Sub text="Pseudopotential f_z" />
                  </th>
                  <th>
                    <Sub text="Exact f_z" />
                  </th>
                  <th>Exact / pseudo</th>
                  <th>Model used</th>
                </tr>
              </thead>
              <tbody>
                {REPORT.pseudo_vs_exact.map((r) => (
                  <tr key={r.q_r}>
                    <td>{g(r.q_r)}</td>
                    <td>{g(r.q_z)}</td>
                    <td>{r.pseudo === null ? "—" : `${g(r.pseudo)} Hz`}</td>
                    <td>{r.exact === null ? "—" : `${g(r.exact)} Hz`}</td>
                    <td>{g(r.ratio, 4)}</td>
                    <td>{r.model}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <footer className={styles.foot}>
          {checks} checks and {comparisons.length} comparisons, generated by <code className={styles.code}>python3 -m levtrap.validation</code>{" "}
          (<a href={`${REPO_URL}/blob/main/src/levtrap/validation.py`}>validation.py</a>). The same as markdown:{" "}
          <a href={`${REPO_URL}/blob/main/docs/validation/README.md`}>docs/validation</a>. Found something wrong?{" "}
          <a href={`${REPO_URL}/issues/new`}>Open an issue</a>.
        </footer>
      </main>
    </div>
  );
}
