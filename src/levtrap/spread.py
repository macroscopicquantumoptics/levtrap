"""How sure is a number: each output's range as each uncertain input moves alone (#159).

An input is never exact: a sphere sold as 300 nm is 300 +- 15 nm, a power at
the focus is a guess, a TMD's k is often only an upper bound. :func:`spread`
solves the setup again with each input at the low and then the high end of
its range, the others as given, and reports for every headline output its
range and which input moves it most. It is one-at-a-time, not a joint
distribution: the ranges say how sensitive a number is, not a confidence
interval, and two inputs that each move a number by 5 % can move it by 10 %
together.

``solve(setup, spread=True)`` puts the table in ``result["spread"]``; a dict
chooses the inputs and their ranges::

    solve(setup, spread={"radius": 0.10, "power": 0.05, "density": None})

Values: a fraction for ``radius``, ``density`` and ``power`` (+-10 %, +-5 %),
an absolute step for ``n`` (+-0.01), a factor for ``k`` (x10 either way), a
``[low, high]`` pair for ``filling``, and for ``lens`` the fillings of the
ideal objective that bracket a Gaussian-NA focus (#273: the lens model, when
the lens is not stated); ``None`` (or ``False``) leaves the input
out, ``True`` takes its default (:data:`DEFAULTS`). Inputs not named are
left out, unless ``spread`` is ``True``, which takes every default but the
lens model (:data:`OPT_IN`: only asked for by name, ``{"lens": True}``).

Costs two solves per input. Outputs: the verdict (``stable``), each mode's
frequency, the frequency ratios f_y/f_x, f_y/f_z and f_x/f_z (which do not
depend on the power), the depth in kT and, in a gas, the particle's temperature.
"""

from __future__ import annotations

import copy
import json
import math
from typing import Any

from .materials import get_material

#: the default range of each input: (how it is varied, by how much)
DEFAULTS: dict[str, tuple[str, Any]] = {
    "radius": ("relative", 0.05),
    "density": ("relative", 0.03),
    "n": ("absolute", 0.01),
    "k": ("factor", 10.0),  # by default only when the material's source says k is an upper bound
    "power": ("relative", 0.10),  # each beam alone
    "filling": ("range", (0.7, 1.0)),  # each filled objective alone
    # each beam focused as a Gaussian of its NA (the default lens, no filling given) against the ideal
    # objective of that NA filled from low to high: real lenses fall between the two models (#273)
    "lens": ("range", (0.7, 1.0)),
}

#: what the lens model's two ends mean, in a line (#273)
LENS_NOTE = "Real lenses fall between these two models; the axial frequency depends most on how the lens's edge focuses."

#: the frequency ratios followed, as f_<top>/f_<bottom>: they do not depend on the power (#273)
RATIOS = (("y", "x"), ("y", "z"), ("x", "z"))

#: the outputs, in order: id -> (label, unit)
OUTPUTS = {"depth": ("Trap depth", "kT"), "temperature": ("Particle temperature", "K")}


def _read(setup: dict | str) -> tuple[dict, dict]:
    """The setup as given (a copy) and as the engine reads it (particle filled in)."""
    from .solve import read_setup  # solve imports this module lazily: no cycle at import

    raw = json.loads(setup) if isinstance(setup, str) else copy.deepcopy(setup)
    s, _, _ = read_setup(raw)
    return raw, s


def _first_wavelength(s: dict) -> float | None:
    for f in s["trap"]["fields"]:
        if f["kind"] == "beam":
            return float(f["wavelength"])
    return None


def _pct(x: float) -> str:
    return f"{x * 100:.3g} %"


#: inputs only varied when asked for by name: the lens model is for a lens that is not stated (#273)
OPT_IN = {"lens"}


def _choose(spec, name: str):
    """The range asked for ``name``: None to leave it out."""
    kind, default = DEFAULTS[name]
    if spec is True:
        return None if name in OPT_IN else default
    value = spec.get(name)
    if value is None or value is False:
        return None
    if value is True:
        return default
    if kind == "range":
        lo, hi = value
        if not 0 < lo <= hi:
            raise ValueError(f"spread.{name}: a [low, high] pair with 0 < low <= high")
        return float(lo), float(hi)
    value = float(value)
    if not (value > 0 and (kind != "relative" or value < 1) and (kind != "factor" or value > 1)):
        raise ValueError(f"spread.{name}: {'a fraction between 0 and 1' if kind == 'relative' else 'a factor above 1' if kind == 'factor' else 'a positive step'}")
    return value


def inputs(setup: dict | str, spec: bool | dict = True) -> list[dict]:
    """The inputs :func:`spread` varies for this setup, each with the setup
    at its low and high end: ``{"id", "label", "low", "high", "unit",
    "setups": (low, high), "words": (low, high), "note"?}``."""
    if spec is not True and not isinstance(spec, dict):
        raise ValueError("spread: True (every default) or a dict of inputs")
    if isinstance(spec, dict):
        unknown = sorted(set(spec) - set(DEFAULTS))
        if unknown:
            raise ValueError(f"spread: unknown input {unknown[0]!r}; known: {', '.join(DEFAULTS)}")
    raw, s = _read(setup)
    p, given = s["particle"], raw["particle"]
    out = []

    def particle(key: str, value: float) -> dict:
        new = copy.deepcopy(raw)
        new["particle"][key] = value
        return new

    def add(id_, label, unit, low, high, setups, words, note=None):
        entry = dict(id=id_, label=label, unit=unit, value=None, low=low, high=high, setups=setups, words=words)
        if note:
            entry["note"] = note
        out.append(entry)
        return entry

    r = _choose(spec, "radius")
    if r is not None:
        R = float(p["radius"])
        add("radius", "Radius", "m", R * (1 - r), R * (1 + r),
            (particle("radius", R * (1 - r)), particle("radius", R * (1 + r))),
            (f"a {_pct(r)} smaller sphere", f"a {_pct(r)} larger sphere"))["value"] = R
    rho_step = _choose(spec, "density")
    has_light = _first_wavelength(s) is not None
    if rho_step is not None and p.get("density") is not None:
        rho = float(p["density"])
        add("density", "Density", "kg/m^3", rho * (1 - rho_step), rho * (1 + rho_step),
            (particle("density", rho * (1 - rho_step)), particle("density", rho * (1 + rho_step))),
            (f"a {_pct(rho_step)} less dense particle", f"a {_pct(rho_step)} denser particle"))["value"] = rho
    several = len({f["wavelength"] for f in s["trap"]["fields"] if f["kind"] == "beam"}) > 1
    note = ("the material's n and k are set at the first beam's wavelength and used at every wavelength"
            if several and given.get("material") is not None else None)
    dn = _choose(spec, "n")
    if dn is not None and has_light:
        n = float(p["n"])
        e = add("n", "Refractive index n", "", n - dn, n + dn,
                (particle("n", n - dn), particle("n", n + dn)), (f"n lower by {dn:g}", f"n higher by {dn:g}"), note)
        e["value"] = n
    k = float(p.get("k") or 0.0)
    upper = False
    if given.get("material") is not None and has_light:
        upper = "upper bound" in get_material(given["material"], _first_wavelength(s)).get("source", "")
    if has_light and k > 0 and (upper or (isinstance(spec, dict) and spec.get("k") not in (None, False))):
        f = _choose(spec, "k")
        if f is not None:
            e = add("k", "Absorption k", "", k / f, k * f, (particle("k", k / f), particle("k", k * f)),
                    (f"k {f:g} times lower", f"k {f:g} times higher"),
                    ("the source gives k as an upper bound" if upper else None) or note)
            e["value"] = k
    dp = _choose(spec, "power")
    fill = _choose(spec, "filling")
    lens = _choose(spec, "lens")
    beams = [(i, f) for i, f in enumerate(s["trap"]["fields"]) if f["kind"] == "beam"]
    for i, f in beams:
        name = f.get("id") or f"beam {beams.index((i, f)) + 1}"
        which = f" of {name}" if len(beams) > 1 else ""
        if dp is not None:
            P = float(f["power"])

            def with_power(v, i=i):
                new = copy.deepcopy(raw)
                new["trap"]["fields"][i]["power"] = v
                return new
            add(f"power:{name}", f"Power{which}", "W", P * (1 - dp), P * (1 + dp),
                (with_power(P * (1 - dp)), with_power(P * (1 + dp))),
                (f"{_pct(dp)} less power{which}", f"{_pct(dp)} more power{which}"))["value"] = P
        if fill is not None and f["focus"].get("filling") is not None:
            lo, hi = fill

            def with_fill(v, i=i):
                new = copy.deepcopy(raw)
                new["trap"]["fields"][i]["focus"]["filling"] = v
                return new
            add(f"filling:{name}", f"Filling{which}", "", lo, hi, (with_fill(lo), with_fill(hi)),
                (f"a filling of {lo:g}{which}", f"a filling of {hi:g}{which}"))["value"] = float(f["focus"]["filling"])
        if lens is not None and gaussian_na(f["focus"]):
            lo, hi = lens

            def as_objective(v, i=i):
                new = copy.deepcopy(raw)
                new["trap"]["fields"][i]["focus"]["filling"] = v
                return new
            # value None: the setup's own lens is the Gaussian of the NA, not a filling
            add(f"lens:{name}", f"Lens model{which}", "", lo, hi, (as_objective(lo), as_objective(hi)),
                (f"the ideal objective filled to {lo:g}{which}", f"the ideal objective filled to {hi:g}{which}"),
                LENS_NOTE)
    return out


def gaussian_na(focus: dict) -> bool:
    """A focus that is the Gaussian of its NA (the default lens): no filling, no traced lens or mirror.
    The ideal objective of the same NA is the other model a stated lens could be (#273)."""
    return (focus.get("kind", "lens") == "lens" and focus.get("NA") is not None and focus.get("filling") is None
            and focus.get("aberration") is None)


def headline(result: dict) -> dict:
    """The numbers :func:`spread` follows: ``{"stable": bool, "f_x": Hz, …,
    "depth": kT, "temperature": K}``, a number absent where the result has none."""
    out: dict[str, Any] = {"stable": bool(result.get("stable"))}
    for m in result.get("modes") or []:
        if m.get("frequency") is not None:
            out[f"f_{m['name']}"] = float(m["frequency"])
    for top, bottom in RATIOS:
        a, b = out.get(f"f_{top}"), out.get(f"f_{bottom}")
        if a is not None and b:
            out[f"f_{top}/f_{bottom}"] = a / b
    depth = result.get("depth") or {}
    if result.get("stable") and depth.get("kT") is not None:
        out["depth"] = float(depth["kT"])
    th = result.get("thermal") or {}
    if th.get("temperature") is not None:
        out["temperature"] = float(th["temperature"])
    return out


def _label(key: str) -> tuple[str, str]:
    if "/" in key:
        return f"Ratio {key}", ""
    if key.startswith("f_"):
        return f"Frequency {key[2:]}", "Hz"
    return OUTPUTS[key]


def spread(setup: dict | str, spec: bool | dict = True, base: dict | None = None, solve_fn=None) -> dict:
    """Each output's range as each input in ``spec`` moves alone (see the module).

    Returns ``{"inputs": [{id, label, unit, value, low, high, note?}],
    "outputs": {key: {label, unit, value, low, high, by: [{input, low, high}]}},
    "flips": [{input, end, sentence}], "solves": n}``. ``by`` lists every input
    that moves the output, largest swing first (an input at whose end the
    output is gone, the trap lost, first of all); ``low`` and ``high`` there are
    the output at the input's low and high end (None where there was no
    trap). An output's ``low``/``high`` span every value seen, the base's
    included. ``flips`` names each end at which the verdict differs from the
    base's.
    """
    if solve_fn is None:
        from .solve import solve as solve_fn
    if base is None:
        base = solve_fn(setup)
    h0 = headline(base)
    table_inputs = inputs(setup, spec)
    rows: dict[str, dict] = {}
    for key, value in h0.items():
        if key == "stable":
            continue
        label, unit = _label(key)
        rows[key] = dict(label=label, unit=unit, value=value, low=value, high=value, by=[])
    flips = []
    solves = 0
    for inp in table_inputs:
        ends = []
        for end, (s_end, words) in enumerate(zip(inp["setups"], inp["words"], strict=True)):
            h = headline(solve_fn(s_end))
            solves += 1
            ends.append(h)
            if h["stable"] != h0["stable"]:
                verdict = "the particle is not held" if h0["stable"] else "the particle is held"
                flips.append(dict(input=inp["id"], end=("low", "high")[end],
                                  sentence=f"With {words} {verdict}."))
        for key, row in rows.items():
            lo, hi = ends[0].get(key), ends[1].get(key)
            seen = [v for v in (lo, hi) if v is not None]
            if seen:
                row["low"], row["high"] = min(row["low"], *seen), max(row["high"], *seen)
            # an end without the number (no trap there) moves it most of all
            swing = max((abs(v - row["value"]) for v in seen), default=0.0)
            if swing > 1e-6 * abs(row["value"]) or lo is None or hi is None:  # below a millionth: round-off or nothing
                row["by"].append(dict(input=inp["id"], low=lo, high=hi,
                                      swing=math.inf if None in (lo, hi) else swing))
    for row in rows.values():
        row["by"].sort(key=lambda b: -b["swing"])
        for b in row["by"]:
            b.pop("swing")
    public = [{k: v for k, v in i.items() if k not in ("setups", "words")} for i in table_inputs]
    return dict(inputs=public, outputs=rows, flips=flips, solves=solves,
                note="each input moved alone, the others as given: a sensitivity, not a confidence interval")


def range_words(table: dict, key: str, top: int = 2) -> str | None:
    """"210-245 kHz from radius and power": an output's range and the inputs
    that move it most, for a result strip; None if nothing moves it."""
    row = table["outputs"].get(key)
    if row is None or not row["by"]:
        return None
    labels = {i["id"]: i["label"].lower() for i in table["inputs"]}
    names = [labels[b["input"]] for b in row["by"][:top]]
    return f"{row['low']:.4g}-{row['high']:.4g} {row['unit']} from {' and '.join(names)}"
