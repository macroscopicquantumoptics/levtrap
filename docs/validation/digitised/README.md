# Digitised points

One folder per theory entry of [`../references.json`](../references.json)
(`theory[].folder`). It holds the paper's case and the points read off its
figures ([`../theory.md`](../theory.md), steps 1 to 3).

```
digitised/<entry>/
  case.json        the case, its sources and every curve's tolerance
  fig2a.csv        one curve: x, y in the figure's own units
  ...
```

## `<curve>.csv`

Two columns, x and y, in the units printed on the figure's axes. A header row
is allowed, and lines that start with `#` are comments. Write in the comments
the figure, the digitiser, its version and who read the points:

```
# Fig. 2(a), the transverse stiffness of polystyrene in water; WebPlotDigitizer 4.6, manual mode
radius_um,kappa_pN_per_um_per_mW
0.25,0.112
0.50,0.318
```

## `case.json`

```json
{
  "setup": { "version": 1, "particle": { ... }, "environment": { ... }, "trap": { ... } },
  "provenance": {
    "particle.radius": { "value": "swept", "source": "Fig. 2", "flag": "stated" },
    "trap.fields.0.wavelength": { "value": 1.064e-6, "source": "p. 3, Sec. II", "flag": "stated" }
  },
  "curves": [
    {
      "source": "Fig. 2(a)",
      "file": "fig2a.csv",
      "quantity": "stiffness.x",
      "sweep": "particle.radius",
      "x_scale": 1e-6,
      "y_scale": 1e-3,
      "tolerance_rel": 0.05,
      "tolerance_why": "the figure's line is 0.5 mm wide on a 100 mm axis: ±2 %, doubled for the log scale"
    }
  ]
}
```

`x_scale` and `y_scale` take the figure's units to SI (µm to m: `1e-6`).
`tolerance_rel` is written **before** the first run and is never widened
afterwards. A curve that does not agree gets an issue, and the entry's status
in `references.json` becomes `fail` until the cause is found (for an entry
whose printed numbers a test also checks, its `digitised_status`; its
`status` then sums up both).
