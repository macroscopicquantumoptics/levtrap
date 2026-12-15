"""Lepeshov et al. 2023: Omega_rho / Omega_z against the lens (#233), a ratio the power does not move.

    python examples/validation/lepeshov_filling.py

For each lens (OTT's Gaussian of NA 0.6-0.8, the ideal objective of NA 0.8 filled
0.5-2), levtrap's Omega_rho / Omega_z for SiO2 and Si bright at the radii where both
of the paper's Fig. 3(b) curves were read, against the paper's ratio. The tolerance,
±6 %, was set before running (docs/validation/diagnostics/lepeshov2023_filling.md).
Nothing is fitted.
"""

from __future__ import annotations

import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from run import DIGITISED, curve_setup, read_points, set_path  # noqa: E402

from levtrap.solve import solve  # noqa: E402
from levtrap.validation import quantity  # noqa: E402

TOL = 0.06
LENSES = {
    "Gaussian NA 0.6": dict(kind="lens", NA=0.6),
    "Gaussian NA 0.7": dict(kind="lens", NA=0.7),
    "Gaussian NA 0.8 (the case)": dict(kind="lens", NA=0.8),
    "objective NA 0.8, filling 0.5": dict(kind="lens", NA=0.8, filling=0.5),
    "objective NA 0.8, filling 0.7": dict(kind="lens", NA=0.8, filling=0.7),
    "objective NA 0.8, filling 1.0": dict(kind="lens", NA=0.8, filling=1.0),
    "objective NA 0.8, filling 2.0": dict(kind="lens", NA=0.8, filling=2.0),
}
PAIRS = {  # material: (rho curve, z curve, radii [nm])
    "SiO2": ("fig3b_sio2_omega_rho.csv", "fig3b_sio2_omega_z.csv", (150, 200, 300, 400)),
    "Si bright": ("fig3b_si_omega_rho_bright.csv", "fig3b_si_omega_z_bright.csv", (153, 159, 165, 354, 372)),
}


def nearest(points, x):
    return min(points, key=lambda p: abs(p[0] - x))


def main() -> None:
    folder = DIGITISED / "lepeshov2023"
    case = json.loads((folder / "case.json").read_text())
    by_file = {c["file"]: c for c in case["curves"]}
    for lens_name, lens in LENSES.items():
        base = set_path(set_path(case["setup"], "trap.fields.0.focus", lens), "trap.fields.1.focus", lens)
        ok = total = 0
        cells = []
        for material, (frho, fz, radii) in PAIRS.items():
            rho_pts, z_pts = read_points(folder / frho), read_points(folder / fz)
            setup_m = curve_setup(base, by_file[frho])
            for R in radii:
                pr, pz = nearest(rho_pts, R), nearest(z_pts, R)
                assert abs(pr[0] - pz[0]) <= 1.01 and abs(pr[0] - R) <= 1.01, (material, R, pr, pz)
                paper = pr[1] / pz[1]
                res = solve(set_path(setup_m, "particle.radius", pr[0] * 1e-9))
                fx, fzv = quantity(res, "frequency.x"), quantity(res, "frequency.z")
                if not fx or not fzv:
                    cells.append(f"{material} {R}: no trap")
                    total += 1
                    continue
                r = (fx / fzv) / paper
                good = abs(r - 1) <= TOL
                ok += good
                total += 1
                cells.append(f"{material} {R}: {r:.3f}{'' if good else '*'}")
        print(f"{lens_name:<32} {ok}/{total} within ±6 %   " + "  ".join(cells), flush=True)


if __name__ == "__main__":
    main()
