"""A particle's index as a table of rows [wavelength, n, k]: measured, or from refractiveindex.info."""

import copy
from pathlib import Path

import pytest

from levtrap import _nk_tables as NK
from levtrap.materials import MATERIALS, get_material
from levtrap.setup import DEFAULT_SETUP, NK_MAX_ROWS, SetupError, nk_at, parse
from levtrap.solve import solve

ROWS = [[1000e-9, 1.46, 0.0], [1100e-9, 1.44, 2e-6], [1600e-9, 1.40, 1e-6]]


def tweezer(**particle):
    s = copy.deepcopy(DEFAULT_SETUP)
    s["particle"] = {"radius": 100e-9, **particle}
    return s


def test_linear_between_rows_and_exact_on_them():
    assert nk_at(ROWS, 1100e-9) == pytest.approx((1.44, 2e-6))
    assert nk_at(ROWS, 1050e-9) == pytest.approx((1.45, 1e-6))
    assert nk_at(ROWS, 1000e-9) == pytest.approx((1.46, 0.0))
    assert nk_at(ROWS, 1600e-9) == pytest.approx((1.40, 1e-6))
    assert nk_at([[1064e-9, 1.45, 0.0]], 1064e-9) == (1.45, 0.0)


def test_outside_the_table_is_an_error_not_an_extrapolation():
    with pytest.raises(SetupError, match=r"particle.nk.*1700 nm.*1000-1600 nm"):
        nk_at(ROWS, 1700e-9)
    with pytest.raises(SetupError, match="1064 nm"):
        nk_at([[1550e-9, 1.44, 0.0]], 1064e-9)


@pytest.mark.parametrize("rows, where", [
    ([], "particle.nk"),
    ([[1e-6, 1.4]], r"particle.nk\[0\]"),
    ([[1e-6, 1.4, 0], [1e-6, 1.5, 0]], r"particle.nk\[1\]\[0\]"),
    ([[1e-6, -1.4, 0]], r"particle.nk\[0\]\[1\]"),
    ([[1e-6, 1.4, -1e-3]], r"particle.nk\[0\]\[2\]"),
    ([[1.0, 1.4, 0]], r"particle.nk\[0\]\[0\]"),  # 1 m: a wavelength in nm or um typed as metres
    ([[1e-6 + i * 1e-9, 1.4, 0] for i in range(NK_MAX_ROWS + 1)], "particle.nk"),
])
def test_a_bad_table_says_where(rows, where):
    with pytest.raises(SetupError, match=where):
        parse(tweezer(nk=rows, density=2200))


def test_a_table_needs_no_n_but_a_density():
    parse(tweezer(nk=ROWS, density=2200))
    with pytest.raises(SetupError, match="particle.density"):
        parse(tweezer(nk=ROWS))


def test_the_solve_uses_the_tables_index_at_the_beams_wavelength():
    wl = DEFAULT_SETUP["trap"]["fields"][0]["wavelength"]
    n, k = nk_at(ROWS, wl)
    by_table = solve(tweezer(nk=ROWS, nk_source="measured", density=2200))
    by_hand = solve(tweezer(n=n, k=k, density=2200))
    assert by_table["particle"]["n"] == pytest.approx(n)
    assert by_table["particle"]["k"] == pytest.approx(k)
    assert [m["frequency"] for m in by_table["modes"]] == pytest.approx([m["frequency"] for m in by_hand["modes"]])


def test_the_table_overrides_the_materials_index_but_not_its_density():
    wl = DEFAULT_SETUP["trap"]["fields"][0]["wavelength"]
    r = solve(tweezer(material="SiO2", nk=ROWS))["particle"]
    assert r["n"] == pytest.approx(nk_at(ROWS, wl)[0])
    assert r["density"] == pytest.approx(get_material("SiO2", wl)["density"])
    # n typed overrides the table in turn
    assert solve(tweezer(material="SiO2", nk=ROWS, n=1.5))["particle"]["n"] == 1.5


def test_a_beam_outside_the_table_is_a_setup_error():
    with pytest.raises(SetupError, match="particle.nk: has no index at 1064 nm"):
        solve(tweezer(nk=[[1550e-9, 1.44, 0.0]], density=2200))


# --- #171: silicon from refractiveindex.info is levtrap's silicon ------------------------------------------

GREEN_2008 = Path(__file__).parent / "data" / "refractiveindex" / "main" / "Si" / "nk" / "Green-2008.yml"


def green_rows() -> list:
    """main/Si/nk/Green-2008.yml as a particle's nk table (the page, copied verbatim, CC0)."""
    text = GREEN_2008.read_text()
    assert "type: tabulated nk" in text
    # its one data block: the lines of three numbers, wavelength in um, n, k (no YAML parser needed)
    lines = [line.split() for line in text.splitlines()]
    return [[float(w) * 1e-6, float(n), float(k)] for w, n, k in (x for x in lines if len(x) == 3 and x[0][0].isdigit())]


def test_silicon_from_the_database_is_the_silicon_preset():
    """#171's acceptance: the page levtrap's silicon cites, read from the database as a table,
    solves to the same particle and the same trap as the material "Si" (at 1064 nm, in its range)."""
    rows = green_rows()
    assert len(rows) == len(NK.SI_GREEN)
    assert rows == [list(r) for r in MATERIALS["Si"].nk]  # the preset's table is this page, row for row
    by_table = solve(tweezer(nk=rows, nk_source="refractiveindex.info main/Si/nk/Green-2008", density=2330.0))
    by_material = solve(tweezer(material="Si"))
    for key in ("n", "k", "density"):
        assert by_table["particle"][key] == pytest.approx(by_material["particle"][key], rel=1e-12)
    assert [m["frequency"] for m in by_table["modes"]] == pytest.approx([m["frequency"] for m in by_material["modes"]], rel=1e-9)
