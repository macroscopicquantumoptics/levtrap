# Solve times

How long each preset takes to solve natively, from empty caches (a fresh
page's first solve), the fastest of 3 (#165). Measured by
`python3 scripts/timings.py`; `--check` fails if one grows by more than
20% on the same machine. CI times every commit, natively and in
Pyodide, beside a fixed numpy workload (`scripts/calibration.py`), and
`scripts/timing_gate.py` fails a preset that grows by more than 20 % against
the branch's last record, both as measured and scaled by that workload, and
again when it measures once more (a shared runner's speed varies); the job
summary shows the table. In the browser, Pyodide is several times
slower; the app's "Computing, about N s" calibrates itself against the
page's own solves.

Machine: `x86_64 | Intel(R) Xeon(R) Processor @ 2.30GHz x4 | numpy 2.5.3 | threads -,-`
Commit: `2c0a377`

| Preset | ka | Beams | Solve [s] |
|---|---|---|---|
| tweezer | 0.59 | 1 | 2.13 |
| counter | 0.59 | 2 | 1.92 |
| paul-linear | 0.00 | 0 | 0.01 |
| paul-ring | 0.00 | 0 | 0.02 |
| ws2-bottle | 1.22 | 2 | 2.70 |
| ws2-counter-bottle | 1.22 | 4 | 2.87 |
