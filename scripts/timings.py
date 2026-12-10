"""How long each preset takes to solve natively (#165), as a table in docs/timings.md.

    python3 scripts/timings.py            # measure and write docs/timings.md
    python3 scripts/timings.py --check    # measure and compare with the table
    python3 scripts/timings.py --json t.json   # measure and write JSON for scripts/timing_gate.py (CI)

Each preset is solved three times from empty caches (a fresh page's first
solve) and the fastest kept. ``--check`` fails when a preset takes more than
20 % longer than the table says, and only on the machine the table was
measured on (its CPU, NumPy and thread count): elsewhere the times are not
comparable, so it reports them and passes. The browser (Pyodide) is several
times slower; the app calibrates its estimates against its own solves
(app/src/engine/estimate.ts).
"""

from __future__ import annotations

import json
import math
import os
import pathlib
import re
import subprocess
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parents[1]
# LEVTRAP_SRC: another levtrap's source to time (CI's base commit, scripts/ci_base.sh), else this one's
SRC = pathlib.Path(os.environ.get("LEVTRAP_SRC") or ROOT / "src").resolve()
sys.path[:0] = [str(SRC), str(ROOT / "tests" / "fixtures"), str(ROOT / "scripts")]

from calibration import calibration_seconds  # noqa: E402
from record_solve_regression import FIXTURE, fresh, machine  # noqa: E402

from levtrap.setup import parse, size_parameter  # noqa: E402
from levtrap.solve import solve  # noqa: E402

DOC = ROOT / "docs" / "timings.md"
GROWTH = 0.20
RUNS = 3


def presets() -> list[tuple[str, dict]]:
    cases = json.loads(FIXTURE.read_text())["cases"]
    return [(c["name"].removeprefix("preset "), c["setup"]) for c in cases if c["name"].startswith("preset ")]


def measure(setup: dict) -> float:
    times = []
    for _ in range(RUNS):
        fresh()
        t0 = time.perf_counter()
        solve(setup)
        times.append(time.perf_counter() - t0)
    return min(times)  # the fastest: noise only ever adds time


def commit() -> str:
    if os.environ.get("TIMINGS_COMMIT"):  # CI times the base commit's levtrap from this checkout
        return os.environ["TIMINGS_COMMIT"][:7]
    try:
        return subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True,
                              check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "unknown"


def table(rows: list[tuple[str, float, int, float]]) -> str:
    out = ["| Preset | ka | Beams | Solve [s] |", "|---|---|---|---|"]
    out += [f"| {name} | {ka:.2f} | {beams} | {t:.2f} |" for name, ka, beams, t in rows]
    return "\n".join(out)


def write(rows) -> None:
    DOC.write_text(f"""# Solve times

How long each preset takes to solve natively, from empty caches (a fresh
page's first solve), the fastest of {RUNS} (#165). Measured by
`python3 scripts/timings.py`; `--check` fails if one grows by more than
{GROWTH:.0%} on the same machine. CI times every commit, natively and in
Pyodide, beside the commit before it (a pull request's base), both on the
same runner: hosted runners differ in speed by up to 2x, more than any fixed
workload tracks. `scripts/timing_gate.py` fails a preset that grows by more
than 20 %, and again when both are measured once more; the job summary shows
the table. In the browser, Pyodide is several times
slower; the app's "Computing, about N s" calibrates itself against the
page's own solves.

Machine: `{machine()}`
Commit: `{commit()}`

{table(rows)}
""", encoding="utf-8")


def recorded() -> tuple[str | None, dict[str, float]]:
    if not DOC.exists():
        return None, {}
    text = DOC.read_text(encoding="utf-8")
    m = re.search(r"Machine: `([^`]*)`", text)
    times = {r[0]: float(r[1]) for r in re.findall(r"^\| ([\w-]+) \| [\d.]+ \| \d+ \| ([\d.]+) \|$", text, re.M)}
    return (m.group(1) if m else None), times


def main(argv: list[str]) -> int:
    rows = []
    for name, setup in presets():
        try:
            s = parse(setup)
            beams = sum(f["kind"] == "beam" for f in s["trap"]["fields"])
            t = measure(setup)
        except Exception as exc:  # an older levtrap (CI's base commit) may not know a newer preset
            if "--json" not in argv:
                raise
            print(f"{name:24s} skipped: {exc}", flush=True)
            continue
        rows.append((name, size_parameter(s), beams, t))
        print(f"{name:24s} {t:7.2f} s", flush=True)
    if "--json" in argv:
        out = pathlib.Path(argv[argv.index("--json") + 1])
        import levtrap

        if pathlib.Path(levtrap.__file__).resolve().parent != SRC / "levtrap":
            raise SystemExit(f"timed {levtrap.__file__}, not the levtrap in {SRC}")
        print(f"levtrap from {SRC}")
        out.write_text(json.dumps(dict(runtime="native", machine=machine(), commit=commit(),
                                       calibration=calibration_seconds(),
                                       times={n: t for n, _, _, t in rows}), indent=1) + "\n")
        print(f"wrote {out}")
        return 0
    if "--check" not in argv:
        write(rows)
        print(f"wrote {DOC}")
        return 0
    where, before = recorded()
    if where != machine():
        print(f"measured on another machine ({where}); not compared")
        return 0
    slower = [f"{n}: {t:.2f} s, was {before[n]:.2f} s" for n, _, _, t in rows
              if n in before and t > (1 + GROWTH) * before[n] and not math.isclose(t, before[n], abs_tol=0.2)]
    for line in slower:
        print("slower:", line)
    return 1 if slower else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
