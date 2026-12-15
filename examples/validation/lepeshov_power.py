"""Lepeshov et al. 2023, Fig. 3 at 50 and 100 mW per beam (#233): does the power split the misses?

    python examples/validation/lepeshov_power.py

Runs every Fig. 3 curve of docs/validation/digitised/lepeshov2023 with both beams'
power set to each value and prints, per curve, the range of levtrap / paper and how
many points agree within the curve's own tolerance (unchanged). Nothing is fitted.
"""

from __future__ import annotations

import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from run import DIGITISED, compare_curve, set_path  # noqa: E402

POWERS = (0.05, 0.10)


def main() -> None:
    folder = DIGITISED / "lepeshov2023"
    case = json.loads((folder / "case.json").read_text())
    curves = [c for c in case["curves"] if c["file"].startswith("fig3")]
    for p in POWERS:
        setup = set_path(set_path(case["setup"], "trap.fields.0.power", p), "trap.fields.1.power", p)
        cache: dict = {}
        print(f"== {1e3 * p:g} mW per beam")
        for c in curves:
            out = compare_curve(setup, c, folder, cache)
            ratios = [r["ratio"] for r in out["points"] if r["ratio"] is not None]
            ok = sum(r["ok"] for r in out["points"])
            lo, hi = (min(ratios), max(ratios)) if ratios else (float("nan"),) * 2
            print(f"  {c['file']:<32} {c['quantity']:<18} ratio {lo:7.3f} to {hi:7.3f}   {ok:>2}/{len(out['points'])} within ±{100 * c['tolerance_rel']:g} %")


if __name__ == "__main__":
    main()
