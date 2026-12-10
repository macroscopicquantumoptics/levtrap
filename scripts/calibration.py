"""A fixed workload timed beside the solves (#165), so times from different
machines and runtimes compare: a solve's time divided by this one moves with
the code, not with the computer. Numpy-bound like a solve (matrix products,
special functions, a Python loop), about 0.3 s natively. Run as is by
scripts/timings.py and, inside Pyodide, by scripts/pyodide_check.mjs."""

import time

import numpy as np


def calibration_seconds(repeats: int = 3) -> float:
    rng = np.random.default_rng(0)
    a = rng.standard_normal((160, 160)) + 1j * rng.standard_normal((160, 160))
    best = float("inf")
    for _ in range(repeats):
        t0 = time.perf_counter()
        m = a
        for _ in range(200):
            m = (m @ a) / np.linalg.norm(m)
        x = np.linspace(0.1, 20, 20000)
        s = 0.0
        for k in range(120):
            s += float(np.sum(np.sin(k * x) / x * np.exp(-x / (k + 1))))
        np.linalg.eig(a[:120, :120])
        best = min(best, time.perf_counter() - t0)
    return best
