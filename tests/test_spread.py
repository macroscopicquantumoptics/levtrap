"""How sure is a number (#159): each output's range as each input moves alone."""

from __future__ import annotations

import json
import pathlib

import pytest

from levtrap.solve import solve, solve_json
from levtrap.spread import DEFAULTS, headline, inputs, range_words, spread

CASES = {c["name"]: c["setup"] for c in json.loads(
    (pathlib.Path(__file__).parent / "fixtures" / "solve_regression.json").read_text())["cases"]}
TWEEZER = CASES["preset tweezer"]
WS2 = CASES["preset ws2-bottle"]


@pytest.fixture(scope="module")
def tweezer():
    return solve(TWEEZER, spread=True)


@pytest.fixture(scope="module")
def ws2():
    return solve(WS2, spread=True)


def test_tweezer_inputs_take_the_issue_defaults(tweezer):
    table = tweezer["spread"]
    got = {i["id"]: (i["low"] / i["value"], i["high"] / i["value"]) for i in table["inputs"] if i["id"] != "n"}
    assert sorted(got) == ["density", "power:beam1", "radius"]
    for key, ends in {"radius": (0.95, 1.05), "density": (0.97, 1.03), "power:beam1": (0.9, 1.1)}.items():
        assert got[key] == pytest.approx(ends), key
    n = next(i for i in table["inputs"] if i["id"] == "n")
    assert (n["high"] - n["value"], n["value"] - n["low"]) == pytest.approx((0.01, 0.01))
    # fused silica's k is a measured value, not an upper bound: not varied by default
    assert "k" not in {i["id"] for i in table["inputs"]}
    assert table["solves"] == 8 and table["flips"] == []


def test_tweezer_ranges(tweezer):
    """The ranges, pinned (to 1e-4: another machine moves the last digits of a solve)."""
    out = tweezer["spread"]["outputs"]
    want = {"f_x": (215825.2, 238603.7), "f_y": (270167.1, 298681.0), "f_z": (91873.16, 101569.6),
            "depth": (347.627, 424.877)}
    for key, (lo, hi) in want.items():
        assert (out[key]["low"], out[key]["high"]) == pytest.approx((lo, hi), rel=1e-4), key
    # the power moves every frequency most; f ~ sqrt(P), so 10 % moves it ~5 %
    for key in ("f_x", "f_y", "f_z", "depth"):
        assert out[key]["by"][0]["input"] == "power:beam1", key
    f = out["f_x"]
    assert f["high"] / f["value"] == pytest.approx(1.1 ** 0.5, rel=1e-3)
    assert f["low"] / f["value"] == pytest.approx(0.9 ** 0.5, rel=1e-3)
    # a near-lossless sphere's temperature moves by microkelvins: below a millionth, no input listed
    assert out["temperature"]["by"] == []


def test_ws2_radius_dominates_near_the_edge(ws2):
    """The acceptance: near the edge of the trapping window a 5 % change of the
    radius loses the trap, and the table names radius first."""
    table = ws2["spread"]
    assert ws2["stable"]
    assert {(f["input"], f["end"]) for f in table["flips"]} == {("radius", "low"), ("radius", "high")}
    assert table["flips"][1]["sentence"] == "With a 5 % larger sphere the particle is not held."
    for key in ("f_x", "f_y", "f_z", "depth"):
        first = table["outputs"][key]["by"][0]
        assert first == {"input": "radius", "low": None, "high": None}, key
    # WS2's k is an upper bound (arXiv:2607.09896): varied x10 either way
    k = next(i for i in table["inputs"] if i["id"] == "k")
    assert (k["low"], k["high"]) == pytest.approx((k["value"] / 10, k["value"] * 10))
    assert "upper bound" in k["note"]
    assert {i["id"] for i in table["inputs"]} >= {"power:b1", "power:b2"}
    assert range_words(table, "f_z").endswith("from radius and power of b2")


def test_a_dict_chooses_inputs_and_ranges():
    calls = []

    def fake(setup):
        calls.append(setup)
        P = setup["trap"]["fields"][0]["power"]
        return {"stable": P < 0.21, "modes": [{"name": "x", "frequency": 1e5 * P}], "depth": {"kT": 10.0}}

    table = spread(TWEEZER, {"power": 0.25, "radius": None}, solve_fn=fake)
    assert [i["id"] for i in table["inputs"]] == ["power:beam1"]
    assert table["solves"] == 2 and len(calls) == 3  # the base, then each end
    assert table["outputs"]["f_x"]["by"] == [{"input": "power:beam1", "low": pytest.approx(1.5e4), "high": pytest.approx(2.5e4)}]
    # no trap at the high end, so no depth there: the input that loses it is listed
    assert table["outputs"]["depth"]["by"] == [{"input": "power:beam1", "low": 10.0, "high": None}]
    assert table["flips"] == [{"input": "power:beam1", "end": "high",
                               "sentence": "With 25 % more power the particle is not held."}]
    assert (table["outputs"]["f_x"]["low"], table["outputs"]["f_x"]["high"]) == pytest.approx((1.5e4, 2.5e4))
    assert table["outputs"]["depth"]["low"] == table["outputs"]["depth"]["high"] == 10.0


def test_filling_and_k_are_varied_only_where_they_exist():
    s = json.loads(json.dumps(TWEEZER))
    s["trap"]["fields"][0]["focus"]["filling"] = 0.9
    ids = {i["id"] for i in inputs(s)}
    assert "filling:beam1" in ids and "k" not in ids
    f = next(i for i in inputs(s) if i["id"] == "filling:beam1")
    assert (f["value"], f["low"], f["high"]) == (0.9, 0.7, 1.0)
    # asking for k by name varies it even where the source does not call it a bound
    assert "k" in {i["id"] for i in inputs(TWEEZER, {"k": 3})}


@pytest.mark.parametrize("spec, message", [
    ({"radius": 1.5}, "spread.radius: a fraction between 0 and 1"),
    ({"k": 0.5}, "spread.k: a factor above 1"),
    ({"filling": [1.0, 0.5]}, "spread.filling: a [low, high] pair"),
    ({"mass": 0.1}, "spread: unknown input 'mass'"),
])
def test_bad_specs_are_named(spec, message):
    with pytest.raises(ValueError, match=message.replace("[", r"\[").replace("]", r"\]")):
        inputs(TWEEZER, spec)
    out = json.loads(solve_json(json.dumps(TWEEZER), "[]", "null", json.dumps(spec)))
    assert out["ok"] is False and out["kind"] == "setup" and out["error"].startswith(message)


def test_headline_reads_what_the_app_shows():
    assert headline({"stable": False, "modes": [{"name": "x", "frequency": None}], "depth": {"kT": 3}}) == {"stable": False}
    assert set(DEFAULTS) == {"radius", "density", "n", "k", "power", "filling"}
