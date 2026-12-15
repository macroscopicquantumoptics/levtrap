"""levtrap against theory papers that state every input (#151): #147-#150.

Each paper's case, its printed numbers and the tolerances (set before
computing, from the digits printed) are in examples/validation/<paper>.py,
with a source for every input. A comparison levtrap does not pass is an
``xfail`` that says what levtrap gives: it still runs. A clear miss is strict,
so a change that makes it pass shows up as a failure to be recorded; one
within twice the tolerance is not (:func:`miss_mark`), so that a last-digit
change cannot turn CI red.
"""

import functools
import math
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "examples" / "validation"))
import gonzalez_ballestero_2019 as GB  # noqa: E402
import gonzalez_ballestero_paraxial as GBP  # noqa: E402
import lepeshov_2023 as LEP  # noqa: E402
import maia_neto_2000 as MN  # noqa: E402
import maurer_2022 as MAU  # noqa: E402

#: about 2.5 minutes in all: CI runs it, ``pytest -m "not slow"`` skips it locally
pytestmark = pytest.mark.slow



# --- #147: Maia Neto & Nussenzveig, EPL 50, 702 (2000) ---------------------------------------

@functools.lru_cache(maxsize=None)
def mn_case(beta: float, gamma2: float = MN.GAMMA2) -> MN.Case:
    return MN.Case(beta, gamma2)


@pytest.mark.parametrize("beta", [18.8, 28.4])
def test_maia_neto_eqs_4_to_8_give_the_printed_maximum(beta):
    """The paper's own expansion, coded from the paper alone, gives its printed Q_m: the check of the
    check, and the reference levtrap is held to below."""
    from scipy.optimize import minimize_scalar

    m = minimize_scalar(lambda x: MN.paper_Q(x, beta), bracket=(0.95, 1.1, 1.25), tol=1e-6)
    assert -m.fun == pytest.approx(MN.PRINTED_QM[beta], abs=MN.QM_TOLERANCE)


@pytest.mark.parametrize("qa", [0.0, 0.5, 1.0])
def test_maia_neto_a_soft_pupil_is_the_papers_expansion(qa):
    """gamma^2 = 5: the Gaussian is at 1 % of its peak at the pupil's edge, so the cut does not matter, and
    levtrap's force is the paper's Eqs. 4-8 to 1e-5 at every offset (the agreement is 1e-6 at beta = 18.8)."""
    beta = 18.8
    assert mn_case(beta, 5.0).Q(qa)[0] == pytest.approx(MN.paper_Q(qa, beta, gamma2=5.0), abs=1e-5)


@pytest.mark.parametrize("beta", [18.8, 28.4])
def test_maia_neto_largest_backward_efficiency(beta):
    qm, _ = mn_case(beta).backward_maximum()
    assert qm == pytest.approx(MN.PRINTED_QM[beta], abs=MN.QM_TOLERANCE)


def test_maia_neto_where_the_maximum_and_the_equilibrium_are():
    """p. 2-3: Q_m lies beyond q/a = 1.01, and the equilibrium is below geometrical optics' 0.217 at
    beta = 18.8 and above it at 28.4."""
    for beta in MN.PRINTED_QM:
        assert mn_case(beta).backward_maximum()[1] > MN.GO_QM_POSITION
    assert mn_case(18.8).equilibrium() < MN.GO_EQUILIBRIUM < mn_case(28.4).equilibrium()


# --- #148: Lepeshov et al., PRL 130, 233601 (2023) --------------------------------------------

def test_lepeshov_window_of_the_dark_focus():
    """p. 2: held at the dark focus for R = (196, 215) nm, each edge +-3 nm: so not at 193, held at 199,
    held at 212, not at 218 (levtrap's edges: 193.6 and 213.8 nm)."""
    lo, hi = LEP.WINDOW
    tol = LEP.RADIUS_TOLERANCE
    assert not LEP.held_at_dark_focus(lo - tol)
    assert LEP.held_at_dark_focus(lo + tol)
    assert LEP.held_at_dark_focus(hi - tol)
    assert not LEP.held_at_dark_focus(hi + tol)


def test_lepeshov_neighbouring_fringe_ends_at_284_nm_along_x_and_z():
    """p. 2: held at the neighbouring bright fringe up to R = 284 nm (+-3 nm). The paper's focus is
    cylindrically symmetric, its radial force along x: levtrap's fringe trap is stable along x and z at
    281 nm and not at 287 nm (levtrap: 283 nm)."""
    _, k = LEP.fringe_stiffness(LEP.FRINGE_END - LEP.RADIUS_TOLERANCE)
    assert k[0] > 0 and k[2] > 0
    _, k = LEP.fringe_stiffness(LEP.FRINGE_END + LEP.RADIUS_TOLERANCE)
    assert not (k[0] > 0 and k[2] > 0)


def test_lepeshov_the_fringe_is_unstable_across_the_polarisation_from_273_nm():
    """What a cylindrically symmetric model cannot show: along y the fringe trap is lost near 273 nm."""
    assert LEP.fringe_stiffness(270e-9)[1][1] > 0
    assert LEP.fringe_stiffness(276e-9)[1][1] < 0


@functools.lru_cache(maxsize=None)
def lep_depths(radius_nm: int, phase: float) -> dict:
    return LEP.depths(radius_nm * 1e-9, phase)


@pytest.mark.parametrize("which, phase", [("dark", LEP.DARK), ("bright", LEP.BRIGHT)])
def test_lepeshov_deepest_trap_along_x(which, phase):
    """p. 3: the deepest trap is at R ≈ 209 nm (dark) and ≈ 250 nm (bright), +-3 nm. The depth along x, the
    paper's radial direction, is larger at the radius than 3 nm either side: its peak is within them."""
    R = round(LEP.DEEPEST[which] * 1e9)
    d = {r: lep_depths(r, phase)["x"] for r in (R - 3, R, R + 3)}
    assert d[R] > d[R - 3] and d[R] > d[R + 3]


@pytest.mark.xfail(strict=True, reason="levtrap's shallowest direction is y: its depth peaks at 205.5 and 244.5 nm")
@pytest.mark.parametrize("which, phase", [("dark", LEP.DARK), ("bright", LEP.BRIGHT)])
def test_lepeshov_deepest_trap_by_the_reported_depth(which, phase):
    R = round(LEP.DEEPEST[which] * 1e9)
    d = {r: lep_depths(r, phase)["reported"] for r in (R - 3, R, R + 3)}
    assert d[R] > d[R - 3] and d[R] > d[R + 3]


def test_lepeshov_detection_efficiency_silica():
    """p. 4: eta_z = 0.42 at NA 0.8 for SiO2 at the bright focus, R = 209 nm."""
    assert LEP.eta_z(LEP.SIO2, LEP.BRIGHT) == pytest.approx(LEP.ETA_Z["SiO2"], abs=LEP.ETA_TOLERANCE)


@pytest.mark.xfail(strict=True, reason="levtrap gives 0.351; the independent two-dipole model gives 0.350 "
                                       "(test_lepeshov_silicon_eta_z_is_the_two_dipole_model's)")
def test_lepeshov_detection_efficiency_silicon():
    """p. 4: eta_z = 0.41 at NA 0.8 for Si at the dark focus, R = 209 nm."""
    assert LEP.eta_z(LEP.SI, LEP.DARK) == pytest.approx(LEP.ETA_Z["Si"], abs=LEP.ETA_TOLERANCE)


@pytest.mark.parametrize("material, phase", [(LEP.SI, LEP.DARK), (LEP.SIO2, LEP.BRIGHT)], ids=["Si-dark", "SiO2-bright"])
def test_lepeshov_silicon_eta_z_is_the_two_dipole_model(material, phase):
    """The silicon disagreement, cross-checked apart from levtrap's T-matrix and pattern code: an electric and
    a magnetic dipole (independent Mie a1, b1) in the same beam give 0.350 for Si and 0.421 for SiO2, levtrap's
    values to 0.002 (the rest is the quadrupoles). So levtrap is right for the paper's stated case, and the
    paper's 0.41 is not reproduced. Leaving out the dipoles the field's gradient induces gives 0.418 for Si."""
    assert LEP.eta_z(material, phase) == pytest.approx(LEP.eta_z_two_dipoles(material, phase), abs=0.005)


# --- #149: Maurer, Gonzalez-Ballestero & Romero-Isart, arXiv:2212.04838 ------------------------

@functools.lru_cache(maxsize=None)
def maurer_eta(na: float, r: float) -> dict:
    return MAU.efficiencies(r, na)


#: Fig. 4's numbers levtrap does not reproduce to the printed digit, with what it gives. At NA 0.75 and
#: R/lambda0 = 2.24, 2.33 (sharp extrema of the Fabry-Perot oscillation) the pupil projection of #157 moved
#: every miss toward the paper's value, and four cells there now agree. What is left is not the pupil's
#: convergence: the beam to the particle's order + 2 or + 12 gives the same four digits. It is the
#: extrema's steepness: eta moves by about 0.01 per 0.001 in R/lambda0, and at 2.242, inside the printed
#: 2.24, four of the five misses there agree (xL 0.130, yL 0.128, zL 0.335, zR 0.086; xR 0.327 still
#: misses). At 2.33 the one miss moves to xL at 2.334, so no radius there gives all six.
#: The NA 0.1 misses are within twice the tolerance, except the likely misprint.
MAURER_MISSES = {
    (0.75, 2.24, "xL"): (0.107, ""), (0.75, 2.24, "yL"): (0.1062, ""), (0.75, 2.24, "zL"): (0.3508, ""),
    (0.75, 2.24, "xR"): (0.3299, ""), (0.75, 2.24, "zR"): (0.08114, ""),
    (0.75, 2.33, "yL"): (0.6326, ""),
    (0.10, 0.01, "xL"): (4.695e-5, ""),
    (0.10, 2.24, "xR"): (0.378, ""), (0.10, 2.24, "yR"): (0.4454, ""),
    (0.10, 2.24, "yL"): (1.96e-5, "; the paper's 2e-3 is 100 times its neighbours', likely a misprint"),
    (0.10, 2.33, "xR"): (0.5147, ""), (0.10, 2.33, "yL"): (4.658e-5, ""), (0.10, 2.33, "yR"): (0.483, ""),
}


def miss_mark(levtrap: float, printed: float, tolerance: float, note: str = ""):
    """The xfail of a recorded miss. A clear miss (more than twice the tolerance off) is strict: a change that
    makes it pass fails the run, to be recorded. A borderline one (within twice the tolerance) is not strict,
    so that a last-digit change from numpy or the platform cannot turn CI red with no change to the physics."""
    off = abs(levtrap - printed)
    return pytest.mark.xfail(strict=off > 2 * tolerance,
                             reason=f"levtrap gives {levtrap:g} against {printed:g} +- {tolerance:g}{note}")


def _fig4_cells():
    for (na, r), printed in MAU.FIG4.items():
        for key, value in printed.items():
            marks = ()
            miss = MAURER_MISSES.get((na, r, key))
            if miss:
                marks = miss_mark(miss[0], value, MAU.tolerance(value), miss[1])
            yield pytest.param(na, r, key, value, id=f"NA{na}-R{r}-{key}", marks=marks)


@pytest.mark.parametrize("na, r, key, printed", list(_fig4_cells()))
def test_maurer_fig4_detection_efficiency(na, r, key, printed):
    assert maurer_eta(na, r)[key] == pytest.approx(printed, abs=MAU.tolerance(printed))


def test_maurer_misses_are_not_the_beams_order():
    """The misses at the NA 0.75 extrema are not the cut pupil's convergence (#157): the beam to the
    particle's order + 8, not + 2, gives every efficiency at R/lambda0 = 2.24 to 1e-4."""
    from levtrap.pattern import pattern_block

    beam, T, _ = MAU.case(2.24, 0.75)
    beam = beam.set_Nmax(int(max(T.Nmax)) + 8)
    base = maurer_eta(0.75, 2.24)
    pb = pattern_block(beam, T, n_medium=1.0, trap_NA=0.75, trap_axis=(0, 0, 1))  # both lenses are NA 0.75
    for lens, side in (("L", "backward"), ("R", "forward")):
        for axis in "xyz":
            assert pb["at_trap_NA"][side]["information"][axis] == pytest.approx(base[axis + lens], abs=1e-4)


@functools.lru_cache(maxsize=None)
def maurer_lambda(r: float) -> tuple:
    return tuple(MAU.localisation(r))


@pytest.mark.parametrize("axis", [0, 1, 2], ids="xyz")
@pytest.mark.parametrize("centre, kind", [(MAU.LAMBDA_MINIMUM, "minimum"), (MAU.LAMBDA_MAXIMUM, "maximum")])
def test_maurer_fig3_extrema_of_the_recoil(centre, kind, axis):
    """p. 9: at NA 0.75, Lambda_mu has a local minimum at R/lambda0 = 2.24 and a maximum at 2.33, along every
    axis, +-0.01: Lambda still falls (rises) at the interval's left edge and already rises (falls) at its
    right edge, each slope over a step of 0.005 (levtrap: minima at 2.235-2.245, maxima at 2.32-2.33)."""
    t, step = MAU.EXTREMUM_TOLERANCE, 0.005
    lam = {r: maurer_lambda(round(r, 3))[axis] for r in (centre - t - step, centre - t, centre + t, centre + t + step)}
    left = lam[centre - t] - lam[centre - t - step]
    right = lam[centre + t + step] - lam[centre + t]
    sign = 1 if kind == "minimum" else -1
    assert sign * left < 0 < sign * right


# --- #150: Gonzalez-Ballestero et al., PRA 100, 013805 (2019) ----------------------------------

def test_gonzalez_ballestero_gas_damping():
    """Eq. 93: gamma = 2 pi x 1.1 kHz x p[mbar] for their 50 nm sphere (levtrap: 1.096)."""
    assert GB.gas_damping_khz_per_mbar() == pytest.approx(GB.GAS_DAMPING_KHZ_PER_MBAR, abs=GB.GAS_TOLERANCE)


def test_gonzalez_ballestero_photon_recoil():
    """Table II: Gamma^(r) / 2 pi = 0.09, 0.15, 1.89 kHz (levtrap: 0.090, 0.154, 1.892)."""
    assert GB.recoil_khz() == pytest.approx(list(GB.RECOIL_KHZ), abs=GB.RECOIL_TOLERANCE)


def test_gonzalez_ballestero_paraxial_model_gives_its_frequencies():
    """#235: the paper's own elliptical paraxial tweezer (W_t, A_x, A_y, Eq. 14's intensity), coded apart
    from levtrap's engine in the dipole limit, gives Eq. 92 / Fig. 6(a)'s 119.8, 139.8, 39.9 kHz within 1 %
    (a tolerance set before computing): the paper's numbers follow from its model, so levtrap's 0.875,
    0.873 and 1.19 of them are the beam model, not the paper's arithmetic."""
    assert GBP.frequencies_khz() == pytest.approx(list(GBP.PAPER_KHZ), rel=GBP.FREQ_TOL)


def test_gonzalez_ballestero_paraxial_gouy_phase_is_most_of_levtraps_factor():
    """#235: the paraxial Gouy phase's slope at the focus, k_eff / k0 = 1 - 1 / (k0 z_R) = 0.896, is within
    2 % of levtrap's 0.883 for its vector focus of the same W_t (set before computing)."""
    assert GBP.gouy_factor() == pytest.approx(0.8957, abs=1e-4)
    assert GBP.LEVTRAP_GOUY == pytest.approx(GBP.gouy_factor(), rel=0.02)


def test_gonzalez_ballestero_node_and_antinode():
    """p. 12, qualitative: at a node the coupling along the tweezer axis vanishes and the transverse one is
    largest; at an antinode the opposite. Not a comparison with the paper's case: it runs levtrap's own
    cavity setup (test_cavity.SETUP, after Delić et al.), since the paper's elliptical tweezer is not one
    levtrap can build."""
    import copy

    from levtrap.solve import solve
    from test_cavity import SETUP

    def couplings(phase):
        s = copy.deepcopy(SETUP)
        s["trap"]["fields"][1]["phase"] = phase
        return {m["name"]: m["coupling"] for m in solve(s)["cavity"]["modes"]}

    node, quarter, antinode = couplings(math.pi / 2), couplings(math.pi / 4), couplings(0.0)
    assert node["z"] < 1e-6 * node["x"] and antinode["x"] < 1e-6 * antinode["z"]
    assert node["x"] > quarter["x"] and antinode["z"] > quarter["z"]
    assert np.all([quarter["x"] > 0, quarter["z"] > 0])


# --- #271: Gupta et al., Phys. Rev. Research 8, 043205 (2026): the Innsbruck Paul trap ---------------

E = 1.602176634e-19
GUPTA = dict(Rp=134e-9, Mp=2.0e-17, Qp=750 * E, dr=0.9e-3, dz=1.7e-3, a_ac=0.93, a_dc=0.19, U0z=56.5, Us=80.0,
             f_rf=7000.0, U0xy=0.68)


def gupta_setup() -> dict:
    """The paper's Table 1 as a levtrap Setup: radial factor alpha_ac, axial alpha_dc, r0 = dr, z0 = dz."""
    g = GUPTA
    return {"version": 1,
            "particle": {"radius": g["Rp"], "n": 1.45, "k": 0.0, "density": g["Mp"] / (4 / 3 * math.pi * g["Rp"] ** 3),
                         "charge": round(g["Qp"] / E)},
            "environment": {"pressure": 7e-9, "temperature": 300.0, "gas": "air", "medium_index": 1.0},
            "trap": {"fields": [{"kind": "paul", "id": "paul1", "geometry": "linear", "rf_voltage": g["Us"],
                                 "rf_frequency": g["f_rf"], "dc_voltage": g["U0xy"], "endcap_voltage": g["U0z"],
                                 "r0": g["dr"], "z0": g["dz"],
                                 "geometry_factors": {"radial": g["a_ac"], "axial": g["a_dc"]}}]}}


def floquet_frequency(a: float, q: float, f_rf: float) -> float:
    """The secular frequency of x'' + (a - 2 q cos 2 xi) x = 0 (xi = Omega t / 2) from its monodromy
    matrix over one period, integrated here with scipy: independent of levtrap.fields.paul."""
    from scipy.integrate import solve_ivp

    def rhs(xi, y):
        return [y[1], -(a - 2 * q * math.cos(2 * xi)) * y[0]]

    cols = [solve_ivp(rhs, (0, math.pi), y0, rtol=1e-11, atol=1e-13).y[:, -1] for y0 in ([1, 0], [0, 1])]
    beta = math.acos((cols[0][0] + cols[1][1]) / 2) / math.pi
    return beta * f_rf / 2


def test_gupta_axial_frequency():
    """Omega_z^2 = 2 alpha_dc Q U0z / (M dz^2): the paper prints 1.06 kHz; levtrap 1.063 kHz."""
    from levtrap.solve import solve

    g = GUPTA
    by_hand = math.sqrt(2 * g["a_dc"] * g["Qp"] * g["U0z"] / (g["Mp"] * g["dz"] ** 2)) / (2 * math.pi)
    fz = solve(gupta_setup())["paul"]["secular"]["exact"]["z"]
    assert fz == pytest.approx(by_hand, rel=1e-6)
    assert fz == pytest.approx(1.06e3, rel=0.005)


def test_gupta_radial_frequencies_are_the_exact_floquet_solution():
    """At q = 0.57 the radial frequencies are levtrap's exact Mathieu solution, 1329.6 and 1215.7 Hz, the
    same as an independent Floquet integration with the paper's a and q. The paper's Eq. 11 (a
    Lindstedt-Poincare expansion) gives 1384.7 and 1269.6 Hz with the same a and q: levtrap's exact
    solution differs from the paper's approximation by 4 % (#271)."""
    from levtrap.solve import solve

    g = GUPTA
    Om = 2 * math.pi * g["f_rf"]
    k = g["Qp"] / (g["Mp"] * Om ** 2)
    q = 2 * k * g["a_ac"] * g["Us"] / g["dr"] ** 2
    e = g["a_dc"] * g["U0z"] / g["dz"] ** 2
    a = {"x": 4 * k * (g["a_ac"] * g["U0xy"] / g["dr"] ** 2 - e), "y": 4 * k * (-g["a_ac"] * g["U0xy"] / g["dr"] ** 2 - e)}
    assert q == pytest.approx(0.57, abs=0.005)
    paul = solve(gupta_setup())["paul"]
    eq11 = {"x": 1384.7, "y": 1269.6}
    for axis in "xy":
        exact = paul["secular"]["exact"][axis]
        assert exact == pytest.approx(floquet_frequency(a[axis], q, g["f_rf"]), rel=1e-3)
        assert 0.955 < exact / eq11[axis] < 0.965
    assert [round(paul["secular"]["exact"][ax], 1) for ax in "xy"] == pytest.approx([1329.6, 1215.7], abs=0.2)


# --- #271: Dania et al., Phys. Rev. Lett. 132, 133602 (2024): gas damping in H2 ---------------------

def test_dania_hydrogen_damping():
    """The paper's theory: gamma / 2 pi = 107(10) Hz/mbar in H2 for its particle (two fused 150 nm spheres,
    4.3e-17 kg; levtrap takes the sphere of the same volume). levtrap: 111 Hz/mbar at room temperature."""
    from levtrap.rates import gas_damping, gas_properties

    r, m, p = 2 ** (1 / 3) * 150e-9, 4.3e-17, 1e-3 * 100  # 1e-3 mbar, free-molecular
    for T in (293.0, 300.0):
        g = gas_properties("H2", T)
        per_mbar = gas_damping(p, r, m, g["viscosity"], g["mass"], T) / (2 * math.pi) / 1e-3
        assert abs(per_mbar - 107) <= 10, (T, per_mbar)
