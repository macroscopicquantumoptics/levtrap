# Solve times

How long each preset takes to solve natively, from empty caches (a fresh
page's first solve), the median of 3 (#165). Measured by
`python3 scripts/timings.py`; `--check` fails if one grows by more than
20% on the same machine. In the browser, Pyodide is several times
slower; the app's "Computing, about N s" calibrates itself against the
page's own solves.

Machine: `x86_64 | Intel(R) Xeon(R) Processor @ 2.10GHz x4 | numpy 2.5.3 | threads -,-`
Commit: `0197cb8`

| Preset | ka | Beams | Solve [s] |
|---|---|---|---|
| tweezer | 0.59 | 1 | 1.98 |
| counter | 0.59 | 2 | 1.72 |
| paul-linear | 0.00 | 0 | 0.01 |
| paul-ring | 0.00 | 0 | 0.02 |
| ws2-bottle | 1.22 | 2 | 2.84 |
| ws2-counter-bottle | 1.22 | 4 | 2.63 |
