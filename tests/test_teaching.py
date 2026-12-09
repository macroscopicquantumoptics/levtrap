"""The teachers' page (docs/teaching/README.md, #142): every number it quotes,
from the engine. The app's lessons pin theirs in app/src/screen/lessons.test.ts."""

import math
import pathlib
import sys

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "examples"))

import teaching_figures as T  # noqa: E402
from levtrap.solve import solve  # noqa: E402

PAGE = (ROOT / "docs" / "teaching" / "README.md").read_text()


def fx(r):
    return T.freq(r)


@pytest.fixture(scope="module")
def tweezer():
    return solve(T.TWEEZER)


def test_the_page_links_each_lesson_and_its_picture():
    for lesson, picture in [("power", "1-power"), ("radius", "2-radius"), ("na", "3-na"), ("rf", "4-rf"), ("dark", "5-dark")]:
        assert f"?lesson={lesson})" in PAGE
        assert f"({picture}.svg)" in PAGE
        assert (ROOT / "docs" / "teaching" / f"{picture}.svg").exists()


def test_1_twice_the_power(tweezer):
    double = solve(T.changed(T.TWEEZER, lambda s: s["trap"]["fields"][0].update(power=0.4)))
    assert fx(tweezer) == pytest.approx(227.5e3, rel=1e-3)
    assert fx(double) == pytest.approx(321.7e3, rel=1e-3)
    assert fx(double) / fx(tweezer) == pytest.approx(math.sqrt(2), rel=1e-3)
    mass = 2200 * 4 / 3 * math.pi * 1e-7**3
    assert mass == pytest.approx(9.2e-18, rel=0.01)
    assert mass * (2 * math.pi * fx(tweezer)) ** 2 == pytest.approx(1.9e-5, rel=0.02)
    assert "227.5 kHz to 321.7 kHz" in PAGE


def test_2_a_bigger_sphere(tweezer):
    big = solve(T.changed(T.TWEEZER, lambda s: s["particle"].update(radius=3e-7)))
    assert tweezer["equilibrium"][2] == pytest.approx(216e-9, rel=0.01)
    assert big["equilibrium"][2] == pytest.approx(1.12e-6, rel=0.01)
    assert "1.12 µm past the focus instead of 216 nm" in PAGE


def test_3_a_steeper_focus(tweezer):
    steep = solve(T.changed(T.TWEEZER, lambda s: s["trap"]["fields"][0]["focus"].update(NA=0.95)))
    assert fx(steep) == pytest.approx(266e3, rel=0.005)
    assert fx(steep) / fx(tweezer) == pytest.approx(1.17, abs=0.005)
    assert "266 000 times a second instead of\n227 000, 1.17 times faster" in PAGE


def test_4_a_paul_trap_that_lets_go():
    def at(f):
        return solve(T.changed(T.PAUL, lambda s: s["trap"]["fields"][0].update(rf_frequency=f)))

    preset, held, lost = at(5000), at(3000), at(2500)
    assert abs(preset["paul"]["q"]["y"]) == pytest.approx(0.317, abs=0.001)
    assert held["stable"] and abs(held["paul"]["q"]["y"]) == pytest.approx(0.88, abs=0.005)
    assert not lost["stable"] and abs(lost["paul"]["q"]["y"]) == pytest.approx(1.27, abs=0.005)
    assert 5000 * math.sqrt(0.317 / 0.908) == pytest.approx(2950, abs=10)


def test_5_held_in_the_dark():
    r = solve(T.BOTTLE)
    assert r["light"]["dark"]
    assert 100 * r["light"]["fraction"] == pytest.approx(1.4, abs=0.05)
    assert r["equilibrium"][2] == pytest.approx(92e-9, rel=0.02)
    assert "1.4 % as bright as the brightest\nspot nearby, 92 nm past the dark focus" in PAGE
