"""Compare levtrap with a theory or simulation paper's digitised curves (#151).

    pip install -e .
    python examples/validation/run.py maia_neto_mazolli        # one entry
    python examples/validation/run.py --all                    # every theory entry
    python examples/validation/run.py lepeshov2023 --record    # and write pass/fail to references.json

An entry of ``docs/validation/references.json`` → ``theory`` names its
folder under ``docs/validation/digitised/``. The folder holds ``case.json``,
the paper's case read off the paper with a source for every input, and one
CSV of digitised points per curve (docs/validation/digitised/README.md gives
the format). Without ``case.json`` the entry is not read yet: the script says
what is still to be read and stops; it never guesses an input.

Every curve carries its tolerance in ``case.json``, set before computing from
how precisely the figure can be read (#151, step 3). A point agrees when
|levtrap / paper - 1| <= tolerance_rel; the curve passes when every point
does. The tolerance is never widened to make levtrap pass: a mismatch gets an
issue (step 5).
"""

from __future__ import annotations

import argparse
import copy
import csv
import datetime
import json
import pathlib
import sys

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))

from levtrap.solve import solve  # noqa: E402
from levtrap.validation import (  # noqa: E402
    SETUP_QUANTITIES, at_focus, axis_force, cavity_shift, quantity, setup_quantity, without_cavity,
)

REFERENCES = ROOT / "docs" / "validation" / "references.json"
DIGITISED = ROOT / "docs" / "validation" / "digitised"


def theory_entries() -> list[dict]:
    return json.loads(REFERENCES.read_text())["theory"]


def read_points(path: pathlib.Path) -> list[tuple[float, float]]:
    """The digitised points: two columns, x and y, in the figure's units; a header row and # comments are skipped."""
    rows = []
    with path.open() as f:
        for row in csv.reader(line for line in f if not line.lstrip().startswith("#")):
            try:
                rows.append((float(row[0]), float(row[1])))
            except (ValueError, IndexError):
                continue  # the header
    return rows


def set_path(setup: dict, path: str, value) -> dict:
    """The setup with the value at a dotted path, e.g. ``particle.radius`` or ``trap.fields.0.power``."""
    out = copy.deepcopy(setup)
    keys = path.split(".")
    node = out
    for k in keys[:-1]:
        node = node[int(k)] if isinstance(node, list) else node[k]
    last = keys[-1]
    if isinstance(node, list):
        node[int(last)] = value
    else:
        node[last] = value
    return out


def unit_vector(angle: float, axes: list[str]) -> list[float]:
    """The unit vector at ``angle`` [rad] from the first of ``axes`` toward the second, e.g.
    ``["y", "x"]``: [sin a, cos a, 0], a cavity axis at angle a to y in the x-y plane."""
    v = [0.0, 0.0, 0.0]
    v["xyz".index(axes[0])] = float(np.cos(angle))
    v["xyz".index(axes[1])] = float(np.sin(angle))
    return v


def curve_setup(setup: dict, curve: dict) -> dict:
    """The setup with the curve's ``set`` applied (dotted path -> value), e.g. another
    material's n, k and density, the curve's own NA, the two beams of a standing
    wave, or another phase, power or detuning: one case can hold several curves."""
    for path, value in (curve.get("set") or {}).items():
        setup = set_path(setup, path, value)
    return setup


def _wants(q: str) -> tuple[str, ...]:
    """What :func:`levtrap.validation.at_focus` computes for a quantity."""
    if q.startswith("detection_efficiency."):
        return ("detection",)
    if q.startswith("focus."):
        return ("waist",)
    return ()


def levtrap_value(setup: dict, curve: dict, x: float, cache: dict) -> float | None:
    """levtrap's value of the curve's quantity at the figure's x (in SI after ``x_scale``).

    The curve's ``set`` is applied first. ``sweep`` is a dotted path into the
    setup, or one of three that solve once: ``"position"`` (a force against the
    offset from the focus), ``"collection_NA"`` (a ``pattern.`` quantity read at
    x = the collection NA, on the pattern's NA ladder) and ``"none"`` (one
    number; x is only the CSV's label). With ``"at": "focus"`` the particle is
    held at the beams' common focus (:func:`levtrap.validation.at_focus`)
    instead of at its equilibrium, and ``collection_NA`` is the NA a
    ``detection_efficiency`` quantity collects with. ``sweep_angle: [a, b]``
    makes the swept path a unit vector at angle x from axis a toward axis b
    (:func:`unit_vector`). The quantity ``cavity_shift.<axis>`` is how far the
    cavity moves the equilibrium (:func:`levtrap.validation.cavity_shift`): the
    case is also solved without it."""
    setup = curve_setup(setup, curve)
    xs = x * curve.get("x_scale", 1.0)
    q = curve["quantity"]
    want = ("pattern",) if q.startswith("pattern.") else ()
    # the cache is shared by the entry's curves: a solve is keyed by the setup it solved and what it
    # computed, so curves of the same case (depth, frequencies, recoil; x, y, z; left and right lens) reuse it
    tag = json.dumps(setup, sort_keys=True)
    head = q.partition(".")[0]
    if curve["sweep"] == "position" and head == "force_on_axis":
        # the force with the sphere centred at x on the axis, evaluated there (no interpolation, no box)
        key = (tag, "axis_force", q)
        if key not in cache:
            cache[key] = axis_force(setup, q.partition(".")[2])  # the fields built once per setup
        return float(cache[key]([xs])[0])
    if head in SETUP_QUANTITIES:
        return setup_quantity(set_path(setup, curve["sweep"], xs), q)
    if curve["sweep"] in ("collection_NA", "none"):
        key = (tag, "once", want)
        if key not in cache:
            cache[key] = solve(setup, want=list(want))
        return quantity(cache[key], q, NA=xs if curve["sweep"] == "collection_NA" else None)
    if curve["sweep"] == "position":
        # a force along an axis against the offset from the focus: one solve with the force curves
        axis = q.removeprefix("force.")
        key = (tag, "curves", json.dumps(curve.get("start", [0, 0, 0])))
        if key not in cache:
            cache[key] = solve(setup, want=["curves"], start=curve.get("start", [0, 0, 0]))["curves"]
        cut = cache[key][axis]
        return float(np.interp(xs, cut["position"], cut["force"]))
    at = curve.get("at")
    if at not in (None, "focus"):
        raise ValueError(f"{curve['file']}: 'at' must be 'focus' or absent, not {at!r}")
    if at == "focus":
        want = _wants(q)
    angle = curve.get("sweep_angle")
    value = unit_vector(xs, angle) if angle else xs
    swept = set_path(setup, curve["sweep"], value)
    key = (tag, curve["sweep"], xs, tuple(angle or ()), at, want)
    if key not in cache:
        cache[key] = at_focus(swept, want=want) if at == "focus" else solve(swept, want=list(want))
    if q.startswith("cavity_shift."):
        bare = without_cavity(swept)
        bare_key = ("without cavity", json.dumps(bare, sort_keys=True))
        if bare_key not in cache:
            cache[bare_key] = solve(bare)
        return cavity_shift(cache[key], cache[bare_key], q.removeprefix("cavity_shift."))
    return quantity(cache[key], q, NA=curve.get("collection_NA"))


def compare_curve(setup: dict, curve: dict, folder: pathlib.Path, cache: dict | None = None) -> dict:
    points = read_points(folder / curve["file"])
    tol = curve["tolerance_rel"]
    cache = {} if cache is None else cache
    rows = []
    for x, y in points:
        paper = y * curve.get("y_scale", 1.0)
        ours = levtrap_value(setup, curve, x, cache)
        ratio = None if ours is None or paper == 0 else ours / paper
        rows.append(dict(x=x, paper=paper, levtrap=ours, ratio=ratio, ok=ratio is not None and abs(ratio - 1) <= tol))
    return dict(source=curve["source"], file=curve["file"], quantity=curve["quantity"], tolerance_rel=tol, points=rows,
                ok=all(r["ok"] for r in rows) and bool(rows))


def run(entry: dict) -> dict:
    folder = DIGITISED / entry["folder"]
    case_file = folder / "case.json"
    if not case_file.exists():
        return dict(id=entry["id"], status="not read", why=entry["why"], needed=entry.get("needed", []))
    case = json.loads(case_file.read_text())
    cache: dict = {}
    curves = [compare_curve(case["setup"], c, folder, cache) for c in case["curves"]]
    return dict(id=entry["id"], status="pass" if all(c["ok"] for c in curves) else "fail", curves=curves)


def report(out: dict) -> None:
    print(f"{out['id']}: {out['status']}")
    if out["status"] == "not read":
        print(f"  {out['why']}")
        for n in out["needed"]:
            print(f"  to read: {n}")
        return
    for c in out["curves"]:
        worst = max((abs(r["ratio"] - 1) for r in c["points"] if r["ratio"] is not None), default=None)
        dev = "—" if worst is None else f"{100 * worst:.3g} %"
        print(f"  {c['source']}: {c['quantity']}, tolerance ±{100 * c['tolerance_rel']:.3g} %, largest deviation {dev}: "
              f"{'agrees' if c['ok'] else 'DISAGREES'}")
        for r in c["points"]:
            ratio = "—" if r["ratio"] is None else f"{r['ratio']:.4f}"
            print(f"    x={r['x']:<10.4g} paper={r['paper']:<11.4g} levtrap={'—' if r['levtrap'] is None else format(r['levtrap'], '<11.4g')} ratio={ratio} {'ok' if r['ok'] else 'OUT'}")


def record(out: dict) -> None:
    """Write the result into references.json (step 4), as the file is written: indent 2, UTF-8.
    An entry checked only by its digitised curves takes it as its ``status``. One that also names a
    test of the numbers its paper prints (``script`` a list) takes it as ``digitised_status``: its
    ``status`` sums up both and is written by hand."""
    data = json.loads(REFERENCES.read_text())
    for e in data["theory"]:
        if e["id"] == out["id"]:
            both = not isinstance(e.get("script", ""), str)
            e["digitised_status" if both else "status"] = out["status"]
            e["checked"] = datetime.date.today().isoformat()
    REFERENCES.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("ids", nargs="*")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--record", action="store_true", help="write pass or fail into references.json")
    args = ap.parse_args(argv)
    entries = [e for e in theory_entries() if e.get("folder") and (args.all or e["id"] in args.ids)]
    if not entries:
        ap.error("name an entry of references.json → theory that has a folder, or --all")
    failed = False
    for e in entries:
        out = run(e)
        report(out)
        if args.record and out["status"] in ("pass", "fail"):
            record(out)
        failed |= out["status"] == "fail"
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
