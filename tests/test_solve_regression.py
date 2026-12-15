"""``solve_json`` still gives what it gave before the engine was reorganised (#122).

``fixtures/solve_regression.json`` holds the app's presets and setups that
reach every step of :func:`levtrap.solve.solve` (every ``want`` block, the
asphere, the mirror, a followed start, a Paul trap alone and with light, two
wavelengths, refusals), each with its full output, recorded by
``fixtures/record_solve_regression.py`` from the engine before #122 split
``solve()`` into its steps and gave it one entry point.

Where the machine matches the recording's (CPU, NumPy, BLAS threads: the
fixture's ``machine``) the outputs must be the same to rounding: numbers to
1e-9 relative, a number below 1e-15 of the largest one beside it is
round-off (the scattered power of a multipole a dark focus does not excite is
1e-33 W beside 1e-4 W) and only has to stay as small. Elsewhere another BLAS
kernel or thread count moves the last digits, and the equilibrium search
(which stops at 1e-7 of the trap's size) moves with them, so numbers must
agree to 1e-6 and round-off is anything below 1e-9 of its block (its list,
or the dict it sits in inside one of the result's blocks: the absorbed power
of a lossless sphere, 1e-18 W beside the light's 0.2 W), or an equilibrium
coordinate below a picometre. Everything else (keys, flags,
warnings, errors) must agree exactly on every machine.
"""

from __future__ import annotations

import json
import math
import pathlib
import sys

import pytest

import levtrap

sys.path.insert(0, str(pathlib.Path(__file__).parent / "fixtures"))

from record_solve_regression import FIXTURE, machine, run  # noqa: E402

RECORDED = json.loads(FIXTURE.read_text())
CASES = RECORDED["cases"]
#: (relative tolerance, round-off below this fraction of its block, an equilibrium coordinate [m] that is zero)
SAME_MACHINE = (1e-9, 1e-15, 0.0)
OTHER_MACHINE = (1e-6, 1e-9, 1e-12)


def largest(x) -> float:
    """The largest magnitude of the numbers in ``x``, at any depth."""
    if isinstance(x, dict):
        x = list(x.values())
    if isinstance(x, list):
        return max((largest(v) for v in x), default=0.0)
    return abs(x) if isinstance(x, (int, float)) and not isinstance(x, bool) else 0.0


def same(got, want, path="result", tol=SAME_MACHINE, scale=0.0, depth=0):
    """Assert ``got`` equals ``want``: numbers to ``tol``'s relative tolerance (or
    both below its round-off fraction of ``scale``, the largest number in
    their block: the list or dict they sit in), the rest exactly. Elsewhere
    than the recording's machine a list's block is also its dict's, inside one
    of the result's blocks (``depth`` >= 2: the result itself holds every
    quantity there is)."""
    rel, roundoff, zero = tol
    if isinstance(want, bool) or want is None or isinstance(want, str):
        assert got == want, path
    elif isinstance(want, (int, float)):
        assert isinstance(got, (int, float)) and not isinstance(got, bool), path
        floor = max(zero, roundoff * scale) if ".equilibrium[" in path else roundoff * scale
        assert (math.isclose(got, want, rel_tol=rel) or (abs(got) <= floor and abs(want) <= floor)), \
            f"{path}: {got!r} != {want!r}"
    elif isinstance(want, list):
        assert isinstance(got, list) and len(got) == len(want), f"{path}: length"
        inner = max(scale, largest(want)) if tol is not SAME_MACHINE else largest(want)
        for i, (g, w) in enumerate(zip(got, want, strict=True)):
            same(g, w, f"{path}[{i}]", tol, inner, depth + 1)
    elif isinstance(want, dict):
        assert isinstance(got, dict) and sorted(got) == sorted(want), f"{path}: keys {sorted(got)} != {sorted(want)}"
        inner = largest(want) if depth >= 2 or tol is SAME_MACHINE else 0.0
        for k in want:
            same(got[k], want[k], f"{path}.{k}", tol, inner, depth + 1)
    else:  # pragma: no cover - JSON has no other types
        raise TypeError(path)


def as_today(output):
    """The recording with ``result.engine`` set to today's package version.

    ``engine`` names the version that computed a result, not a number the
    engine computes: it follows ``levtrap.__version__`` (0.1.0 when the
    fixture was recorded), while everything else must stay as recorded."""
    out = json.loads(json.dumps(output))
    if isinstance(out.get("result"), dict) and "engine" in out["result"]:
        out["result"]["engine"] = levtrap.__version__
    return out


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_solve_gives_what_it_gave(case):
    same(run(case), as_today(case["output"]), case["name"],
         SAME_MACHINE if machine() == RECORDED["machine"] else OTHER_MACHINE)


def test_the_comparison_catches_a_change_and_lets_round_off_pass():
    want = next(c["output"] for c in CASES if c["name"] == "preset tweezer")
    got = json.loads(json.dumps(want))
    got["result"]["breakdown"][0]["force"][2] = -4.8e-26  # round-off beside a stiffness of 1e-5 N/m
    got["result"]["equilibrium"][0] = 3e-27
    same(got, want, "tweezer", OTHER_MACHINE)
    with pytest.raises(AssertionError):
        same(got, want, "tweezer", SAME_MACHINE)
    for edit in (lambda r: r["modes"][0].update(frequency=r["modes"][0]["frequency"] * (1 + 1e-5)),
                 lambda r: r["equilibrium"].__setitem__(0, 2e-12),
                 lambda r: r["breakdown"][0]["force"].__setitem__(2, 1e-12),  # 1 pN: a real force
                 lambda r: r["warnings"].append("new")):
        changed = json.loads(json.dumps(want))
        edit(changed["result"])
        for tol in (SAME_MACHINE, OTHER_MACHINE):
            with pytest.raises(AssertionError):
                same(changed, want, "tweezer", tol)
