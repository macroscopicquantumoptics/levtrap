"""Compare two timing records (#165): fail when a solve grew by more than 20 %.

    python3 scripts/timing_gate.py previous.json now.json [--summary FILE]

Each record (scripts/timings.py --json, scripts/pyodide_check.mjs --json)
holds solve times and the time of a fixed workload measured beside them
(scripts/calibration.py). CI times the base commit and this one on the same
runner (scripts/ci_base.sh), since hosted runners differ by up to 2x: in
Pyodide the solves slowed 38 % from one runner to another where the workload
slowed 10 %. A solve fails when it grew by more than 20 % both as measured
and scaled by the workload (on one runner the two agree), and by more than
0.3 s. --summary appends a Markdown table (the CI job's summary). With no
previous record it only reports.
"""

from __future__ import annotations

import json
import pathlib
import sys

GROWTH = 0.20
FLOOR = 0.3  # s


def main(argv: list[str]) -> int:
    summary = pathlib.Path(argv[argv.index("--summary") + 1]) if "--summary" in argv else None
    paths = [a for a in argv if not a.startswith("--") and (summary is None or a != str(summary))]
    prev_path, now_path = map(pathlib.Path, paths[:2])
    now = json.loads(now_path.read_text())
    prev = json.loads(prev_path.read_text()) if prev_path.exists() else None
    rows, slower = [], []
    for name, t in now["times"].items():
        if prev and name in prev["times"]:
            # the previous time, as it would have taken on this machine
            was = prev["times"][name] * now["calibration"] / prev["calibration"]
            change, raw = t / was - 1, t / prev["times"][name] - 1
            if change > GROWTH and raw > GROWTH and t - was > FLOOR:
                slower.append(f"{name}: {t:.2f} s, was {prev['times'][name]:.2f} s ({raw:+.0%}), "
                              f"{was:.2f} s scaled to this machine ({change:+.0%})")
            rows.append(f"| {name} | {t:.2f} | {prev['times'][name]:.2f} ({raw:+.0%}) | {was:.2f} ({change:+.0%}) |")
        else:
            rows.append(f"| {name} | {t:.2f} | | |")
    head = (f"### Solve times, {now['runtime']} (commit {now.get('commit', '?')})\n\n"
            f"Calibration workload {now['calibration']:.3f} s"
            + (f", previous {prev['calibration']:.3f} s (commit {prev.get('commit', '?')})" if prev else ", no previous record") +
            ".\n\n| Solve | Now [s] | Previous [s] | Previous, scaled [s] |\n|---|---|---|---|\n")
    table = head + "\n".join(rows) + "\n"
    print(table)
    if summary:
        with summary.open("a", encoding="utf-8") as f:
            f.write(table + ("\n**Slower by more than 20 %, as measured and scaled:** " + "; ".join(slower) + "\n" if slower else "") + "\n")
    for line in slower:
        print("slower:", line)
    return 1 if slower else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
