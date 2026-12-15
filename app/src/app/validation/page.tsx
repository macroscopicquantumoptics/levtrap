import type { Metadata } from "next";
import Link from "next/link";
import { REPO_URL, SITE_NAME } from "@/lib/site";
import { g, paperTone, PARTLY_GROUPS, pieces, REPORT, subscripts, theoryTone, type CheckGroup, type Paper, type TheoryRow } from "@/validation/report";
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

function Group({ group }: { group: CheckGroup }) {
  return (
    <section id={group.id} className={styles.section} aria-labelledby={`${group.id}-title`}>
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
  );
}

function TheoryTable({ rows, testid }: { rows: TheoryRow[]; testid: string }) {
  return (
    <div className={styles.scroll}>
      <table className={styles.table} data-testid={testid}>
        <thead>
          <tr>
            <th>Paper</th>
            <th>Compares</th>
            <th>Tolerance</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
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
  );
}

export default function ValidationPage() {
  const { groups, papers, comparisons, theory } = REPORT;
  const tested = papers.filter((p) => p.tested);
  // the page's order (#281): the exact checks, what levtrap reproduces, what partly agrees, the open differences
  const exact = groups.filter((x) => !PARTLY_GROUPS.includes(x.id));
  const partlyGroups = groups.filter((x) => PARTLY_GROUPS.includes(x.id));
  const reproduced = tested.filter((p) => p.classification !== "differs");
  const differing = tested.filter((p) => p.classification === "differs");
  const agreeingTheory = theory.filter((t) => t.status === "agrees");
  const partlyTheory = theory.filter((t) => t.status === "partly agrees");
  // what has been found about each difference (#282): the experiments, then the theory papers
  const causes = [
    ...tested.flatMap((p) => (p.cause ? [{ paper: p.citation, id: p.id, cause: p.cause }] : [])),
    ...theory.flatMap((t) => (t.cause ? [{ paper: t.paper, id: t.id, cause: t.cause }] : [])),
  ];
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
          {exact.map((x) => (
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
            <dt>Theory and simulation papers</dt>
            <dd>
              <a href="#theory">{agreeingTheory.length} agree</a>
              <span className={styles.statNote}>{partlyTheory.length} partly</span>
            </dd>
          </div>
          <div>
            <dt>Published experiments</dt>
            <dd>
              <a href="#experiments">{reproduced.length} reproduced</a>
              <span className={styles.statNote}>
                {differing.length} with an open difference, {papers.length - tested.length} more to compare
              </span>
            </dd>
          </div>
        </dl>

        {exact.map((group) => (
          <Group key={group.id} group={group} />
        ))}

        <section id="theory" className={styles.section} aria-labelledby="theory-title">
          <h2 id="theory-title">Theory and simulation papers that agree</h2>
          <p className={styles.intro}>
            <Prose text={REPORT.theory_intro} />
          </p>
          <TheoryTable rows={agreeingTheory} testid="validation-theory" />
        </section>

        <section id="experiments" className={styles.section} aria-labelledby="experiments-title">
          <h2 id="experiments-title">Experiments reproduced</h2>
          <p className={styles.intro}>
            <Prose text={REPORT.references_intro} />
          </p>
          <p className={styles.intro}>
            <Prose text={REPORT.replication_intro} />
          </p>
          <div className={styles.scroll}>
            <table className={styles.table} data-testid="validation-reproduced">
              <thead>
                <tr>
                  <th>Paper</th>
                  <th>How</th>
                </tr>
              </thead>
              <tbody>
                {reproduced.map((p) => (
                  <tr key={p.id} data-id={p.id}>
                    <td className={styles.paper}>{p.url ? <a href={p.url}>{p.citation}</a> : p.citation}</td>
                    <td>
                      <span className={styles.badge} data-tone="agrees">
                        {p.classification}
                      </span>{" "}
                      {p.calibrated_on && (
                        <span className={styles.status}>
                          on <Sub text={p.calibrated_on} /> (not stated: {p.unstated})
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className={styles.subhead}>The power calibrated on one frequency, the others predicted</h3>
          <div className={styles.scroll}>
            <table className={`${styles.table} ${styles.numbers}`} data-testid="validation-replication">
              <thead>
                <tr>
                  <th>Entry</th>
                  <th>Quantity</th>
                  <th>Paper</th>
                  <th>levtrap</th>
                  <th>Ratio</th>
                  <th>Tolerance</th>
                  <th>Agrees</th>
                </tr>
              </thead>
              <tbody>
                {tested.flatMap((p) =>
                  (p.replication ?? []).map((r) => (
                    <tr key={`${p.id}-${r.quantity}`} data-agrees={r.agrees}>
                      <td>{p.id}</td>
                      <td>{r.quantity}</td>
                      <td>{g(r.paper)} Hz</td>
                      <td>{g(r.levtrap)} Hz</td>
                      <td>{g(r.ratio)}</td>
                      <td>±{g(100 * r.tolerance, 2)} %</td>
                      <td>{r.calibrated ? "calibrated" : r.agrees ? "yes" : "no"}</td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section id="partly" className={styles.section} aria-labelledby="partly-title">
          <h2 id="partly-title">Theory and simulation papers that partly agree</h2>
          <TheoryTable rows={partlyTheory} testid="validation-theory-partly" />
        </section>
        {partlyGroups.map((group) => (
          <Group key={group.id} group={group} />
        ))}

        <section id="differences" className={styles.section} aria-labelledby="differences-title">
          <h2 id="differences-title">Open differences</h2>
          <p className={styles.intro}>
            <Prose text={REPORT.differences_intro} />
          </p>
          <ul className={styles.checks} data-testid="validation-differences">
            {differing.map((p) => (
              <li key={p.id} className={styles.check} data-id={p.id}>
                <p>
                  <b>{p.url ? <a href={p.url}>{p.citation}</a> : p.citation}</b> ({p.id}): <Sub text={p.reason ?? ""} />.
                </p>
              </li>
            ))}
            {theory
              .filter((t) => t.status === "disagrees")
              .map((t) => (
                <li key={t.id} className={styles.check} data-id={t.id}>
                  <p>
                    <b>{t.paper}</b> ({t.id}): {t.status} (<a href={issueUrl(t.issue)}>#{t.issue}</a>).
                  </p>
                </li>
              ))}
          </ul>
          <p className={styles.intro} data-testid="validation-axial-pattern">
            <Prose text={REPORT.axial_pattern} />
          </p>
          {causes.length > 0 && (
            <>
              <h3 id="causes-title">What has been found</h3>
              <p className={styles.intro}>
                <Prose text={REPORT.causes_intro} />
              </p>
              <ul className={styles.checks} data-testid="validation-causes" aria-labelledby="causes-title">
                {causes.map(({ paper, id, cause }) => (
                  <li key={id} className={styles.check} data-id={id} data-outcome={cause.outcome}>
                    <p>
                      <b>{paper}</b> ({id}): <b>{REPORT.cause_outcomes[cause.outcome]}.</b> <Sub text={cause.text} />
                      {cause.diagnostics.length > 0 && (
                        <>
                          {" "}
                          Notes:{" "}
                          {cause.diagnostics.map((n, i) => (
                            <span key={n}>
                              {i > 0 && ", "}
                              <a href={`${REPO_URL}/blob/main/${n}`} className={styles.code}>
                                {n.split("/").pop()}
                              </a>
                            </span>
                          ))}
                          .
                        </>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section id="untested" className={styles.section} aria-labelledby="untested-title">
          <h2 id="untested-title">Not compared yet</h2>
          <div className={styles.scroll}>
            <table className={styles.table} data-testid="validation-papers">
              <thead>
                <tr>
                  <th>Paper</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {papers
                  .filter((p) => !p.tested)
                  .map((p) => (
                    <tr key={p.id}>
                      <td className={styles.paper}>{p.url ? <a href={p.url}>{p.citation}</a> : p.citation}</td>
                      <td>
                        <Status paper={p} />
                      </td>
                    </tr>
                  ))}
                {theory
                  .filter((t) => t.status === "not read")
                  .map((t) => (
                    <tr key={t.id}>
                      <td className={styles.paper}>{t.paper}</td>
                      <td>not read (#{t.issue})</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="comparisons" className={styles.section} aria-labelledby="comparisons-title">
          <h2 id="comparisons-title">Every comparison</h2>
          <p className={styles.intro}>Each experiment&apos;s numbers as its paper states them, nothing calibrated; the status is the entry&apos;s at its own tolerances.</p>
          <div className={styles.scroll}>
            <table className={styles.table} data-testid="validation-tested">
              <thead>
                <tr>
                  <th>Paper</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {tested.map((p) => (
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
