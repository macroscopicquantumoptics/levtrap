"""The material presets added for #112 (diamond, polystyrene, Si3N4) and #120
(GaP) against their sources.

Each expected value is worked out here from the source as published (the
Sellmeier coefficients, or the table rows), not read back from
levtrap.materials, so a typo in either place fails.
"""

import math

import pytest

from levtrap.materials import MATERIALS, get_material


def sellmeier(wavelength_um, terms):
    """n from n^2 - 1 = sum B l^2 / (l^2 - C^2), l in um, terms = [(B, C), ...]."""
    l2 = wavelength_um**2
    return math.sqrt(1 + sum(B * l2 / (l2 - C**2) for B, C in terms))


def lerp(x, x0, y0, x1, y1):
    return y0 + (x - x0) / (x1 - x0) * (y1 - y0)


def test_presets_listed():
    assert list(MATERIALS)[-4:] == ["Diamond", "Polystyrene", "Si3N4", "GaP"]
    for name in ("Diamond", "Polystyrene", "Si3N4", "GaP"):
        assert MATERIALS[name].source


def test_si3n4_luke():
    """Luke et al., Opt. Lett. 40, 4823 (2015), doi:10.1364/OL.40.004823:
    n^2 - 1 = 3.0249 l^2/(l^2 - 0.1353406^2) + 40314 l^2/(l^2 - 1239.842^2),
    0.31-5.504 um."""
    luke = [(3.0249, 0.1353406), (40314, 1239.842)]
    for wl in (0.532, 1.064, 1.55, 2.0):
        m = get_material("Si3N4", wl * 1e-6)
        assert m["valid"] and m["k"] == 0
        assert m["n"] == pytest.approx(sellmeier(wl, luke), abs=1e-12)
    # the value the fit gives at 1550 nm, as refractiveindex.info lists it
    assert get_material("Si3N4", 1.55e-6)["n"] == pytest.approx(1.9963, abs=1e-4)
    assert not get_material("Si3N4", 0.3e-6)["valid"]
    assert not get_material("Si3N4", 5.6e-6)["valid"]
    assert get_material("Si3N4", 1.55e-6)["density"] == 3170.0  # CRC Handbook, 3.17 g/cm^3


def test_diamond():
    """Visible: Peter, Z. Phys. 15, 358 (1923), doi:10.1007/BF01330487,
    n^2 - 1 = 0.3306 l^2/(l^2 - 0.175^2) + 4.3356 l^2/(l^2 - 0.106^2), 0.226-0.76 um.
    Near infrared: Philipp and Taft, Phys. Rev. 136, A1445 (1964), rows
    (1.033201562 um, 2.390522955), (1.239841874 um, 2.388124787),
    (1.549802343 um, 2.387783491)."""
    peter = [(0.3306, 0.175), (4.3356, 0.106)]
    for wl in (0.532, 0.5893, 0.633):
        assert get_material("Diamond", wl * 1e-6)["n"] == pytest.approx(sellmeier(wl, peter), abs=1e-12)
    # the textbook value at the sodium D line
    assert get_material("Diamond", 589.3e-9)["n"] == pytest.approx(2.417, abs=1e-3)
    n1064 = lerp(1.064, 1.033201562, 2.390522955, 1.239841874, 2.388124787)
    assert get_material("Diamond", 1064e-9)["n"] == pytest.approx(n1064, abs=1e-7)
    assert get_material("Diamond", 1550e-9)["n"] == pytest.approx(2.387783491, abs=1e-9)
    for wl in (532e-9, 1064e-9, 1550e-9):
        assert get_material("Diamond", wl)["k"] == 0
    assert not get_material("Diamond", 2e-6)["valid"]
    # X-ray density: 8 atoms of 12.011 u in a cube of a = 3.56712 Å (Stoupin and
    # Shvyd'ko, Phys. Rev. B 83, 104102 (2011), doi:10.1103/PhysRevB.83.104102)
    rho = 8 * 12.011 * 1.66053907e-27 / (3.56712e-10) ** 3
    assert get_material("Diamond", 1064e-9)["density"] == pytest.approx(rho, abs=1)


def test_polystyrene_zhang():
    """Zhang et al., Appl. Opt. 59, 2337 (2020), doi:10.1364/AO.383831, rows
    (um, n, k): (0.53, 1.59587, 5.62e-7), (0.54, 1.59443, 5.70e-7),
    (1.06, 1.56958, 9.36e-7), (1.07, 1.56904, 9.04e-7), (1.55, 1.56484, 1.89e-6)."""
    m = get_material("Polystyrene", 532e-9)
    assert m["n"] == pytest.approx(lerp(0.532, 0.53, 1.59587, 0.54, 1.59443), abs=1e-9)
    assert m["k"] == pytest.approx(lerp(0.532, 0.53, 5.62e-7, 0.54, 5.70e-7), rel=1e-9)
    m = get_material("Polystyrene", 1064e-9)
    assert m["n"] == pytest.approx(lerp(1.064, 1.06, 1.56958, 1.07, 1.56904), abs=1e-9)
    assert m["k"] == pytest.approx(lerp(1.064, 1.06, 9.36e-7, 1.07, 9.04e-7), rel=1e-9)
    m = get_material("Polystyrene", 1550e-9)
    assert (m["n"], m["k"]) == (pytest.approx(1.56484), pytest.approx(1.89e-6))
    assert m["density"] == 1050.0  # Polymer Handbook: 1.04-1.065 g/cm^3
    assert not get_material("Polystyrene", 800e-9)["valid"]


def test_gap():
    """n: Bond, J. Appl. Phys. 36, 1674 (1965), doi:10.1063/1.1703106, rows
    (um, n): (1.0, 3.1192), (1.1, 3.0981), (1.4, 3.0646), (1.6, 3.0509).
    k: Khmelevskaia et al., Appl. Phys. Lett. 118, 201101 (2021), rows
    (1.064, 3.10348, 0) and (1.550, 3.05388, 0): zero to five decimals.
    Density: 4.138 g/cm^3 (Ioffe NSM archive)."""
    m = get_material("GaP", 1064e-9)
    assert m["n"] == pytest.approx(lerp(1.064, 1.0, 3.1192, 1.1, 3.0981), abs=1e-9)
    # the values #120 quotes from Bond
    assert round(m["n"], 3) == 3.106
    m = get_material("GaP", 1550e-9)
    assert m["n"] == pytest.approx(lerp(1.55, 1.4, 3.0646, 1.6, 3.0509), abs=1e-9)
    assert round(m["n"], 3) == 3.054
    for wl, n_film in ((1064e-9, 3.10348), (1550e-9, 3.05388)):
        m = get_material("GaP", wl)
        assert m["valid"] and m["k"] == 0
        # the film of Khmelevskaia et al. agrees with Bond's crystal to 0.1 %
        assert m["n"] == pytest.approx(n_film, rel=1e-3)
        assert m["density"] == 4138.0
    # GaP absorbs at 532 nm: no row there
    assert not get_material("GaP", 532e-9)["valid"]
