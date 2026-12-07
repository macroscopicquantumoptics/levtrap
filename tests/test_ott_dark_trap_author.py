"""levtrap against OTT itself on the dark trap of arXiv:2607.09896 as its
authors built it (#108): an LG00 of NA 0.311 minus an LG10 of NA 0.5703,
both circular [1, i], at OTT powers 1 and 2.082 before the sum, the sum
scaled to 0.8 W (macroscopicquantumoptics/OTT_data, buildTrapBeam.m).

tests/fixtures/ott_dark_trap_author.json is written in MATLAB by OTT v1
(master @ e6736643, the commit levtrap ports) with
scripts/ott/dark_trap_author.m. Until it has been run there the comparisons
with OTT skip; the tests of the authors' conventions run either way.
tests/test_ott_dark_trap.py is the same check for the beam levtrap assumed
before #108.
"""

import json
import math
import pathlib

import numpy as np
import pytest

from levtrap.beams import coherent_beam
from levtrap.force import forcetorque
from levtrap.particle import particle_tmatrix
from levtrap.setup import parse
from levtrap.solve import resolve_particle, solve

FIXTURE = pathlib.Path(__file__).parent / "fixtures" / "ott_dark_trap_author.json"
REF = json.loads(FIXTURE.read_text()) if FIXTURE.exists() else None
needs_ott = pytest.mark.skipif(REF is None, reason="run scripts/ott/dark_trap_author.m in MATLAB to write the fixture")

WL, P, RADIUS = 1550e-9, 0.8, 298e-9
NA, OTT_POWERS = (0.311, 0.5703), (1.0, 2.082)


def author_setup(radius=RADIUS):
    """The authors' beam in levtrap: the beams' powers keep OTT's ratio, and the
    coherent sum carries their total (levtrap.beams.coherent_beam), as the
    authors' renormalisation of beam1 - beam2 to 0.8 W does."""
    common = dict(kind="beam", wavelength=WL, polarisation="circular+", direction=[0, 0, 1], position=[0, 0, 0])
    fields = [dict(common, id=f"b{i + 1}", power=P * p / sum(OTT_POWERS), focus=dict(kind="lens", NA=na),
                   mode=dict(type="lg", indices=[i, 0]), phase=i * math.pi)
              for i, (na, p) in enumerate(zip(NA, OTT_POWERS, strict=True))]
    fields[1]["coherent_with"] = "b1"
    return dict(version=1, particle=dict(material="WS2", radius=radius, n=3.79, k=2.83e-10, density=7500.0),
                environment=dict(medium_index=1.0, temperature=300.0), trap=dict(fields=fields))


@pytest.fixture(scope="module")
def trap():
    s = parse(author_setup())
    resolve_particle(s)
    beam = coherent_beam(s)
    T, _ = particle_tmatrix(s["particle"], WL, 1.0)
    return s, beam, T


def paper_fractions(beam, T, z):
    """The authors' sum(|p|^2 + |q|^2) per multipole of the scattered field for
    the unit-power beam at (0, 0, z) (Force_in_BottleBeam_9.m)."""
    b = beam.translate_z(z) if z else beam
    sb, _ = b.scatter(T)
    n, _ = sb.get_mode_indices()
    p = np.sum(np.abs(sb.a) ** 2, axis=1) / b.power
    q = np.sum(np.abs(sb.b) ** 2, axis=1) / b.power
    return dict(ED=float(q[n == 1].sum()), MD=float(p[n == 1].sum()), EQ=float(q[n == 2].sum()), MQ=float(p[n == 2].sum()))


def test_the_sum_carries_the_power_and_the_ratio_of_the_amplitudes(trap):
    s, beam, _ = trap
    assert beam.power == pytest.approx(P, rel=1e-12)
    b1, b2 = s["trap"]["fields"]
    assert b2["power"] / b1["power"] == pytest.approx(2.082, rel=1e-12)
    assert math.degrees(math.asin(0.311)) == pytest.approx(18.12, abs=0.01)   # A3: the angles the NAs give
    assert math.degrees(math.asin(0.5703)) == pytest.approx(34.77, abs=0.01)


@needs_ott
def test_beam_coefficients(trap):
    _, beam, _ = trap
    assert beam.Nmax == REF["Nmax"]
    for ours, re, im in ((beam.a[:, 0], REF["a_re"], REF["a_im"]), (beam.b[:, 0], REF["b_re"], REF["b_im"])):
        ott = np.asarray(re) + 1j * np.asarray(im)
        assert np.linalg.norm(ours - ott) / np.linalg.norm(ott) < 1e-12


@needs_ott
@pytest.mark.parametrize("cut", ["axial", "radial"])
def test_forces(trap, cut):
    _, beam, T = trap
    ref = REF[cut]
    if cut == "axial":
        z = np.asarray(ref["z"])
        pos = np.vstack([np.zeros_like(z), np.zeros_like(z), z])
    else:
        x = np.asarray(ref["x"])
        pos = np.vstack([x, np.zeros_like(x), np.full_like(x, ref["z"])])
    f = np.real(np.asarray(forcetorque(beam, T, position=pos)[0]))
    ott = np.asarray(ref["force"])
    assert np.max(np.abs(f - ott)) / np.max(np.abs(ott)) < 1e-10


@needs_ott
def test_the_authors_scattered_fractions(trap):
    _, beam, T = trap
    ref = REF["scattered"]
    for j, z in enumerate(ref["z"]):
        ours = paper_fractions(beam, T, z)
        for k in ("ED", "MD", "EQ", "MQ"):
            assert ours[k] == pytest.approx(ref[k][j], rel=1e-9), (z, k)


def test_the_paper_at_298_nm(trap):
    """With the authors' beam levtrap gives the paper's numbers at R = 298 nm
    (docs/paper/CHECKLIST.md): z_eq 0.047 lambda (Fig. 2a), Omega_z/2pi about
    16 kHz (2b), Q_sca per multipole (2c: MQ 3.5e-5, MD 4.5e-5, ED 1.2e-5,
    EQ 6.5e-6) and Gamma/Omega_z = 0.025 (3.2, the headline). Before #108 they
    were 3x, 1.6x, 24x and 9.5x off. The tolerances are the reading of the
    figures; today's numbers are pinned beside them."""
    _, beam, T = trap
    r = solve(author_setup())
    assert r["stable"]
    z_eq = r["equilibrium"][2]
    f = {m["name"]: m["frequency"] for m in r["modes"]}
    assert z_eq / WL == pytest.approx(0.047, abs=0.01)
    assert z_eq / WL == pytest.approx(0.0541, rel=0.02)
    assert f["z"] / 1e3 == pytest.approx(16, rel=0.05)
    assert f["z"] / 1e3 == pytest.approx(15.76, rel=0.02)
    q = paper_fractions(beam, T, z_eq)
    paper = dict(MQ=3.5e-5, MD=4.5e-5, ED=1.2e-5, EQ=6.5e-6)
    for k, v in paper.items():
        assert q[k] == pytest.approx(v, rel=0.1), k
    assert q["MD"] > q["MQ"]   # "MQ > MD only for R <~ 294 nm"
    # Gamma/Omega_z = omega P_sca / (5 m c^2 Omega_z^2), P_sca = P sum over ED..MQ (no factor 4)
    from levtrap.derived import recoil_ratio

    ratio = recoil_ratio(P * sum(q.values()), WL, r["particle"]["mass"], 2 * math.pi * f["z"])
    assert ratio == pytest.approx(0.025, rel=0.1)
    # levtrap's own P_sca is the physical power, four times the paper's convention (A4)
    assert r["optical"]["P_sca"] == pytest.approx(4 * P * sum(q.values()), rel=0.05)
