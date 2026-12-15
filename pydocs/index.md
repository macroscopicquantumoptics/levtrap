# levtrap for Python

Optical forces on spheres in focused beams (a Python port of the Optical
Tweezers Toolbox's Mie T-matrix core), Paul traps and cavities: give a
setup, get whether the particle is held, where, its trap frequencies, depth,
heating and temperature. The same engine runs the
[web page](https://macroscopicquantumoptics.github.io/levtrap/).

## Install

```bash
pip install levtrap
```

or, for the code on `main` (or any commit, as File → Copy as Python on the
web page gives it):

```bash
pip install "git+https://github.com/macroscopicquantumoptics/levtrap@main"
```

## Ten lines

```python
from levtrap.solve import solve

setup = {
    "particle": {"radius": 100e-9, "material": "SiO2"},
    "trap": {"fields": [{"kind": "beam", "wavelength": 1064e-9, "power": 0.2,
                         "focus": {"NA": 0.8}, "polarisation": "x"}]},
}
r = solve(setup)                                  # SI in, SI out
print(r["stable"], [round(m["frequency"]) for m in r["modes"]], r["depth"]["kT"])
```

SI units throughout. Every key of the setup, its unit and default:
[The setup](setup.md), also as a JSON Schema,
[`setup.schema.json`](setup.schema.json). On the web page, File → Copy as
Python gives this code for the setup on screen.

- [`solve`](api/solve.md): setup in, result out; `spread=True` adds how sure
  each number is ([`spread`](api/spread.md)).
- [`calibrate`](api/calibrate.md): the power that gives a measured trap
  frequency, and the range a real objective allows.
- [`derived`](api/derived.md): Mie efficiencies, recoil rates and other
  quantities from a result.
- The notebooks, each with an "Open in Colab" link: the quick start, the
  dark trap of Illetschek et al. and cavity cooling.

The result's blocks are described in
[ARCHITECTURE.md](https://github.com/macroscopicquantumoptics/levtrap/blob/main/docs/ARCHITECTURE.md);
how each number is checked against papers and other codes in
[docs/validation](https://github.com/macroscopicquantumoptics/levtrap/blob/main/docs/validation/README.md).
