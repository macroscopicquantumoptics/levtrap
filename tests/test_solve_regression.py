"""``solve_json`` still gives what it gave before the engine was reorganised (#122).

``fixtures/solve_regression.json`` holds the app's presets and setups that
reach every step of :func:`levtrap.solve.solve` (every ``want`` block, the
asphere, the mirror, a followed start, a Paul trap alone and with light, two
wavelengths, refusals), each with its full output, recorded by
``fixtures/record_solve_regression.py`` from the engine before #122 split
``solve()`` into its steps and gave it one entry point. The numbers must agree
to rounding (1e-9 relative: the same arithmetic on another machine's NumPy,
or in another order); a number below 1e-15 of the largest one beside it is
round-off (the scattered power of a multipole a dark focus does not excite
is 1e-33 W beside 1e-4 W) and only has to stay as small. Everything else
(keys, flags, warnings, errors) must agree exactly.
"""

from __future__ import annotations

import json
import math
import pathlib
import sys

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).parent / "fixtures"))

from record_solve_regression import FIXTURE, run  # noqa: E402

CASES = json.loads(FIXTURE.read_text())["cases"]
REL, ROUNDOFF = 1e-9, 1e-15


def largest(x) -> float:
    """The largest magnitude of the numbers in ``x``, at any depth."""
    if isinstance(x, dict):
        x = list(x.values())
    if isinstance(x, list):
        return max((largest(v) for v in x), default=0.0)
    return abs(x) if isinstance(x, (int, float)) and not isinstance(x, bool) else 0.0


def same(got, want, path="result", scale=0.0):
    """Assert ``got`` equals ``want``: numbers to :data:`REL` (or both below
    :data:`ROUNDOFF` of ``scale``, the largest number beside them), the rest exactly."""
    if isinstance(want, bool) or want is None or isinstance(want, str):
        assert got == want, path
    elif isinstance(want, (int, float)):
        assert isinstance(got, (int, float)) and not isinstance(got, bool), path
        floor = ROUNDOFF * scale
        assert (math.isclose(got, want, rel_tol=REL) or (abs(got) <= floor and abs(want) <= floor)), \
            f"{path}: {got!r} != {want!r}"
    elif isinstance(want, list):
        assert isinstance(got, list) and len(got) == len(want), f"{path}: length"
        for i, (g, w) in enumerate(zip(got, want, strict=True)):
            same(g, w, f"{path}[{i}]", largest(want))
    elif isinstance(want, dict):
        assert isinstance(got, dict) and sorted(got) == sorted(want), f"{path}: keys {sorted(got)} != {sorted(want)}"
        for k in want:
            same(got[k], want[k], f"{path}.{k}", largest(want))
    else:  # pragma: no cover - JSON has no other types
        raise TypeError(path)


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_solve_gives_what_it_gave(case):
    same(run(case), case["output"], case["name"])
