"""Records ``solve_regression.json``: the full ``solve_json`` output of the
app's presets and of setups that reach every step of :func:`levtrap.solve.solve`
(every ``want`` block, the asphere, the mirror, a followed start, a Paul trap
alone and with light, two wavelengths, an unknown key, a refusal).
``tests/test_solve_regression.py`` checks that the engine still gives these.

The cases live in the fixture (``setup``, ``want``, ``start``); this script
re-records their outputs. Run it only when a result is meant to change, and
say why in the commit:

    PYTHONPATH=src python tests/fixtures/record_solve_regression.py
"""

from __future__ import annotations

import importlib
import json
import os
import pathlib
import platform

import numpy as np

from levtrap.bsc import clear_caches
from levtrap.solve import solve_json

FIXTURE = pathlib.Path(__file__).with_name("solve_regression.json")
#: lists longer than LONG (the pattern's and the field's grids, the lens's
#: wavefront) keep every SAMPLE-th entry, so the file stays small; the force
#: curves (61 points) are kept whole
LONG, SAMPLE = 64, 6


def thin(x):
    """``x`` with every list longer than :data:`LONG` sampled, at every depth."""
    if isinstance(x, dict):
        return {k: thin(v) for k, v in x.items()}
    if isinstance(x, list):
        return [thin(v) for v in (x[::SAMPLE] if len(x) > LONG else x)]
    return x


def reduce(response: dict) -> dict:
    """The output as kept: no ``time`` (it is the wall clock), and long lists sampled (:func:`thin`)."""
    if not response.get("ok"):
        return response
    result = dict(response["result"])
    result.pop("time", None)
    return dict(response, result=thin(result))


def machine() -> str:
    """What the last digits of a solve depend on besides the code: the CPU, NumPy and the BLAS thread count.
    Where it matches the recording's, the outputs must be bit-identical (test_solve_regression.py)."""
    cpu = ""
    try:
        with open("/proc/cpuinfo") as f:
            cpu = next((line.split(":", 1)[1].strip() for line in f if line.startswith("model name")), "")
    except OSError:
        pass
    threads = ",".join(os.environ.get(v, "-") for v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS"))
    return f"{platform.machine()} | {cpu} x{os.cpu_count()} | numpy {np.__version__} | threads {threads}"


def fresh() -> None:
    """Empty the engine's caches, so a case gives what it gives in a fresh
    process: a cached translation or rotation is keyed on its distance or
    matrix rounded to 12 digits, so one cached by an earlier solve can move
    the last digits."""
    clear_caches()
    for name, caches in (("levtrap.beams", ("_BEAM_CACHE",)), ("levtrap.focusing", ("_LENS_BEAMS", "_MIRROR_BEAMS")),
                         ("levtrap.api", ("_BEAM_CACHE", "_LENS_BEAMS", "_MIRROR_BEAMS"))):
        try:
            module = importlib.import_module(name)
        except ImportError:
            continue
        for cache in caches:
            getattr(module, cache, {}).clear()


def run(case: dict) -> dict:
    fresh()
    out = json.loads(solve_json(json.dumps(case["setup"]), json.dumps(case.get("want", [])),
                                json.dumps(case.get("start"))))
    return reduce(out)


def main() -> None:
    cases = json.loads(FIXTURE.read_text())["cases"]
    for case in cases:
        case["output"] = run(case)
        print(case["name"], "ok" if case["output"]["ok"] else case["output"]["error"])
    FIXTURE.write_text(json.dumps(dict(machine=machine(), cases=cases)) + "\n")


if __name__ == "__main__":
    main()
