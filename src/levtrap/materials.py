"""Material presets: refractive index n + ik and mass density.

Values are only provided where a source is cited.  Outside the tabulated
wavelength(s) a preset returns ``valid=False`` and the UI asks for a
custom index.

Sources
-------
[P26] P. Illetschek et al., "Dark optical trapping of resonant
      transition-metal dichalcogenide particles", arXiv:2607.09896 (2026),
      Table I and Table S1 (values at 1550 nm; their refs: WS2 n,k Vyshnevyy
      et al. Nano Lett. 23, 8057 (2023); MoS2/WSe2/MoTe2/MoSe2 k Munkhbat
      et al. ACS Photonics 9, 2398 (2022); Si k Degallaix et al. Opt. Lett.
      38, 2047 (2013); SiO2 k Franta et al. Proc. SPIE 9890 (2016);
      densities CRC Handbook 105th ed., Eagleson (1994), Brown (1966)).
      The k values in the paper are upper bounds ("<").
[M65] I. H. Malitson, "Interspecimen comparison of the refractive index of
      fused silica", J. Opt. Soc. Am. 55, 1205 (1965): Sellmeier fit,
      valid 0.21-3.71 um.
[B70] R. Brückner, "Properties and structure of vitreous silica. I", J.
      Non-Cryst. Solids 5, 123 (1970), doi:10.1016/0022-3093(70)90190-0:
      density of fused (vitreous) silica, 2.20 g/cm^3 at room temperature.
[L15] K. Luke, Y. Okawachi, M. R. E. Lamont, A. L. Gaeta and M. Lipson,
      "Broadband mid-infrared frequency comb generation in a Si3N4
      microresonator", Opt. Lett. 40, 4823 (2015), doi:10.1364/OL.40.004823:
      Sellmeier fit for LPCVD Si3N4, valid 0.31-5.504 um.
[P23] F. Peter, "Ueber Brechungsindizes und Absorptionskonstanten des
      Diamanten zwischen 644 und 226 mu", Z. Phys. 15, 358 (1923),
      doi:10.1007/BF01330487: Sellmeier fit, valid 0.226-0.76 um (the range
      refractiveindex.info gives for it).
[PT64] H. R. Philipp and E. A. Taft, "Kramers-Kronig analysis of reflectance
      data for diamond", Phys. Rev. 136, A1445 (1964),
      doi:10.1103/PhysRev.136.A1445: tabulated n, k of diamond to 10 um.
[Z20] X. Zhang, J. Qiu, X. Li, J. Zhao and L. Liu, "Complex refractive
      indices measurements of polymers in visible and near-infrared bands",
      Appl. Opt. 59, 2337 (2020), doi:10.1364/AO.383831: tabulated n, k of
      polystyrene, 0.4-2 um in 10 nm steps.
[SS11] S. Stoupin and Yu. V. Shvyd'ko, "Ultraprecise studies of the
      thermal expansion coefficient of diamond using backscattering x-ray
      diffraction", Phys. Rev. B 83, 104102 (2011),
      doi:10.1103/PhysRevB.83.104102: lattice constant a = 3.56712(2) A of
      synthetic diamond crystals.  Other published room-temperature values
      (3.5668-3.5672 A) change the density below by less than 0.1 %.
[CRC] J. R. Rumble (ed.), CRC Handbook of Chemistry and Physics, 105th ed.
      (CRC Press, 2024), "Physical constants of inorganic compounds": Si3N4
      3.17 g/cm^3.  That is bulk (crystalline) Si3N4; the index fit [L15]
      is for a thin LPCVD film, which is usually somewhat less dense, so the
      two are not one sample.
[PH] J. Brandrup, E. H. Immergut and E. A. Grulke (eds.), Polymer Handbook,
      4th ed. (Wiley, 1999): amorphous polystyrene 1.04-1.065 g/cm^3.
[B65] W. L. Bond, "Measurement of the refractive indices of several
      crystals", J. Appl. Phys. 36, 1674 (1965), doi:10.1063/1.1703106:
      tabulated n of GaP at room temperature, 0.5-4 um.
[K21] D. Khmelevskaia et al., "Directly grown crystalline gallium phosphide
      on sapphire for nonlinear all-dielectric nanophotonics", Appl. Phys.
      Lett. 118, 201101 (2021), doi:10.1063/5.0048969: tabulated n and k of
      a GaP film on sapphire, 0.235-1.7 um, k to five decimals.  k is 0 from
      687 nm on, i.e. below 5e-6, the table's last digit; a smaller k is not
      resolved.  Its n agrees with [B65] to 0.1 % at 1064 and 1550 nm.
[NSM] Ioffe Institute, "New Semiconductor Materials. Characteristics and
      Properties", GaP mechanical properties,
      https://www.ioffe.ru/SVA/NSM/Semicond/GaP/mechanic.html: density
      4.138 g/cm^3.

[G08] M. A. Green, "Self-consistent optical parameters of intrinsic
      silicon at 300 K including temperature coefficients", Sol. Energy
      Mater. Sol. Cells 92, 1305 (2008), doi:10.1016/j.solmat.2008.06.009:
      tabulated n, k of Si, 0.25-1.45 um (k from band-to-band absorption).
[JC72] P. B. Johnson and R. W. Christy, "Optical constants of the noble
      metals", Phys. Rev. B 6, 4370 (1972), doi:10.1103/PhysRevB.6.4370:
      tabulated n, k of Au and Ag, 0.188-1.937 um.
[D51] J. R. Devore, "Refractive indices of rutile and sphalerite", J. Opt.
      Soc. Am. 41, 416 (1951), doi:10.1364/JOSA.41.000416: rutile TiO2,
      ordinary ray, n_o^2 = 5.913 + 0.2441 / (l^2 - 0.0803), 0.43-1.53 um.
      Rutile is birefringent (n_e is about 0.29 higher); a sphere of it is
      modelled with n_o.
[B87] J. K. Burdett, T. Hughbanks, G. J. Miller, J. W. Richardson and J. V.
      Smith, "Structural-electronic relationships in inorganic solids:
      powder neutron diffraction studies of the rutile and anatase
      polymorphs of titanium dioxide at 15 and 295 K", J. Am. Chem. Soc.
      109, 3639 (1987), doi:10.1021/ja00246a021: rutile a = 4.5937 A,
      c = 2.9587 A at 295 K, so 2 TiO2 (79.866 u) per cell: 4250 kg/m^3.
[ZT20] Zhang et al. (the same paper as [Z20]): PMMA (Tomson), tabulated n, k
      0.4-2 um in 10 nm steps.

The source tables were read from the refractiveindex.info database: its
data sets for [P23], [PT64], [L15], [Z20], [B65], [K21], [G08], [JC72], [D51] and [ZT20]
(levtrap._nk_tables holds the long tables verbatim; it names the [PT64] set
"Phillip", a misspelling of Philipp).  Where a preset wavelength
falls between two rows of a table, the value is interpolated linearly in
wavelength between them, as refractiveindex.info does; the rows are quoted
next to each value below.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from . import _nk_tables as NK

__all__ = ["Material", "MATERIALS", "get_material", "valid_range", "range_text"]


@dataclass(frozen=True)
class Material:
    name: str
    density: float  # kg/m^3
    table: dict  # wavelength [m] -> complex index
    sellmeier: tuple | None = None  # (B1,C1,B2,C2,B3,C3) with C in um^2
    sellmeier_range: tuple = (0.0, 0.0)  # metres
    source: str = ""
    #: a tabulated n, k over a range: rows (wavelength m, n, k), ascending, interpolated linearly
    #: in wavelength between rows (as refractiveindex.info does)
    nk: tuple = ()

    def index(self, wavelength: float, rtol: float = 2e-3):
        """Complex refractive index at ``wavelength`` [m] and validity flag."""
        for wl, n in self.table.items():
            if abs(wavelength - wl) <= rtol * wl:
                return complex(n), True
        # the table's ends with nk_at's slack: its last row 1.4500e+00 um is 1.4499999999999999e-06 m, and a beam
        # typed at 1450 nm (1.45e-06) is at that row, not past it
        if self.nk and self.nk[0][0] * (1 - 1e-9) <= wavelength <= self.nk[-1][0] * (1 + 1e-9):
            w = np.array([r[0] for r in self.nk])
            n = float(np.interp(wavelength, w, [r[1] for r in self.nk]))
            k = float(np.interp(wavelength, w, [r[2] for r in self.nk]))
            return complex(n, k), True
        if self.sellmeier and self.sellmeier_range[0] <= wavelength <= self.sellmeier_range[1]:
            lu2 = (wavelength * 1e6) ** 2
            B1, C1, B2, C2, B3, C3 = self.sellmeier
            n2 = 1 + B1 * lu2 / (lu2 - C1) + B2 * lu2 / (lu2 - C2) + B3 * lu2 / (lu2 - C3)
            k = 0.0
            for wl, nn in self.table.items():  # keep tabulated tiny absorption if any
                k = max(k, complex(nn).imag)
            return complex(np.sqrt(n2), k), True
        return complex("nan"), False


_MALITSON = (0.6961663, 0.0684043**2, 0.4079426, 0.1162414**2, 0.8974794, 9.896161**2)

# [L15], as refractiveindex.info gives it (lambda in um):
#   n^2 - 1 = 3.0249 l^2 / (l^2 - 0.1353406^2) + 40314 l^2 / (l^2 - 1239.842^2)
# Two terms; the third is zero.  The fit is lossless (k = 0).
_LUKE = (3.0249, 0.1353406**2, 40314.0, 1239.842**2, 0.0, 0.0)

# [P23], as refractiveindex.info gives it (lambda in um):
#   n^2 - 1 = 0.3306 l^2 / (l^2 - 0.175^2) + 4.3356 l^2 / (l^2 - 0.106^2)
# Two terms; the third is zero.  Diamond is transparent here (k = 0).
_PETER = (0.3306, 0.175**2, 4.3356, 0.106**2, 0.0, 0.0)

# Diamond in the near infrared, [PT64] (rows wavelength um, n, k):
#   1.033201562  2.390522955  0
#   1.239841874  2.388124787  0
#   1.549802343  2.387783491  0
# 1064 nm interpolated between the first two rows: 2.3901655; 1550 nm is the
# third row (within the 0.2 % a table row matches).
_DIAMOND_NIR = {1064e-9: 2.3901655 + 0j, 1550e-9: 2.387783491 + 0j}

# Polystyrene, [Z20] (rows wavelength um, n, k):
#   0.53  1.59587  5.62e-7      1.06  1.56958  9.36e-7      1.55  1.56484  1.89e-6
#   0.54  1.59443  5.70e-7      1.07  1.56904  9.04e-7
# 532 nm and 1064 nm interpolated between the two rows around them.
_POLYSTYRENE = {532e-9: 1.595582 + 5.636e-7j, 1064e-9: 1.569364 + 9.232e-7j, 1550e-9: 1.56484 + 1.89e-6j}

# Gallium phosphide, n from [B65] (rows wavelength um, n):
#   1.0  3.1192      1.4  3.0646
#   1.1  3.0981      1.6  3.0509
# 1064 and 1550 nm interpolated between the two rows around them.  k = 0 as
# [K21] tabulates it at both (below 5e-6).  No row at 532 nm: GaP absorbs
# there ([K21]: k = 0.047).
_GAP = {1064e-9: 3.105696 + 0j, 1550e-9: 3.054325 + 0j}

def _rows(table) -> tuple:
    """levtrap._nk_tables rows (um, n, k as strings) in metres and floats."""
    return tuple((float(w) * 1e-6, float(n), float(k)) for w, n, k in table)


def _devore_rutile() -> tuple:
    """[D51]'s ordinary index of rutile, tabulated every 10 nm over its range (k = 0)."""
    wl = np.round(np.arange(0.43, 1.5301, 0.01), 2)
    return tuple((float(w) * 1e-6, float(np.sqrt(5.913 + 0.2441 / (w * w - 0.0803))), 0.0) for w in wl)


MATERIALS = {
    "SiO2": Material("SiO2", 2200.0, {1550e-9: 1.44 + 2.55e-16j}, _MALITSON, (0.21e-6, 3.71e-6),
                     "n: Malitson (1965) Sellmeier; density: Brückner (1970), fused silica; "
                     "k (1550 nm): arXiv:2607.09896 Table I"),
    "Si": Material("Si", 2330.0, {1550e-9: 3.48 + 5.30e-11j}, None, (0, 0),
                   "n, k: Green, Sol. Energy Mater. Sol. Cells 92, 1305 (2008), 0.25-1.45 um (300 K); "
                   "1550 nm: arXiv:2607.09896 Table I", nk=_rows(NK.SI_GREEN)),
    "WS2": Material("WS2", 7500.0, {1550e-9: 3.79 + 2.83e-10j}, None, (0, 0),
                    "arXiv:2607.09896 Table I (1550 nm only; k is an upper bound)"),
    "MoS2": Material("MoS2", 5060.0, {1550e-9: 3.76 + 2.37e-11j}, None, (0, 0),
                     "arXiv:2607.09896 Table I (1550 nm only; k is an upper bound)"),
    "WSe2": Material("WSe2", 9320.0, {1550e-9: 3.99 + 6.0e-9j}, None, (0, 0),
                     "arXiv:2607.09896 Table S1 (1550 nm only; k is an upper bound)"),
    "MoTe2": Material("MoTe2", 7990.0, {1550e-9: 4.84 + 3.0e-8j}, None, (0, 0),
                      "arXiv:2607.09896 Table S1 (1550 nm only; k is an upper bound)"),
    "MoSe2": Material("MoSe2", 6990.0, {1550e-9: 4.22 + 1.0e-7j}, None, (0, 0),
                      "arXiv:2607.09896 Table S1 (1550 nm only; k is an upper bound)"),
    # 3515 kg/m^3: X-ray density, 8 atoms of 12.011 u in a cube of a = 3.56712 A [SS11].
    "Diamond": Material("Diamond", 3515.0, _DIAMOND_NIR, _PETER, (0.226e-6, 0.76e-6),
                        "n: Peter (1923) Sellmeier, 226-760 nm; Philipp and Taft (1964), 1064 and 1550 nm; "
                        "k = 0; density from the lattice constant of Stoupin and Shvyd'ko (2011)"),
    "Polystyrene": Material("Polystyrene", 1050.0, _POLYSTYRENE, None, (0, 0),
                            "n, k: Zhang et al., Appl. Opt. 59, 2337 (2020), 532, 1064 and 1550 nm; "
                            "density: Polymer Handbook (1999)"),
    "Si3N4": Material("Si3N4", 3170.0, {}, _LUKE, (0.31e-6, 5.504e-6),
                      "n: Luke et al., Opt. Lett. 40, 4823 (2015) Sellmeier, 0.31-5.5 um (LPCVD film); k = 0; "
                      "density: CRC Handbook 105th ed. (bulk)"),
    "GaP": Material("GaP", 4138.0, _GAP, None, (0, 0),
                    "n: Bond, J. Appl. Phys. 36, 1674 (1965), 1064 and 1550 nm; k = 0 (below 5e-6): "
                    "Khmelevskaia et al., Appl. Phys. Lett. 118, 201101 (2021); density: Ioffe NSM archive"),
    "TiO2": Material("TiO2", 4250.0, {}, None, (0, 0),
                     "rutile, ordinary ray (it is birefringent: the sphere takes n_o): Devore, J. Opt. Soc. Am. 41, "
                     "416 (1951), 0.43-1.53 um, k = 0; density from the lattice constants of Burdett et al. (1987)",
                     nk=_devore_rutile()),
    "PMMA": Material("PMMA", 1180.0, {}, None, (0, 0),
                     "n, k: Zhang et al., Appl. Opt. 59, 2337 (2020), 0.4-2 um; density: Polymer Handbook (1999), "
                     "1.17-1.20 g/cm^3", nk=_rows(NK.PMMA_ZHANG)),
    "Au": Material("Au", 19300.0, {}, None, (0, 0),
                   "n, k: Johnson and Christy, Phys. Rev. B 6, 4370 (1972), 0.19-1.94 um; density: CRC Handbook "
                   "105th ed.; strongly absorbing: see the particle temperature", nk=_rows(NK.AU_JC)),
    "Ag": Material("Ag", 10500.0, {}, None, (0, 0),
                   "n, k: Johnson and Christy, Phys. Rev. B 6, 4370 (1972), 0.19-1.94 um; density: CRC Handbook "
                   "105th ed.; strongly absorbing: see the particle temperature", nk=_rows(NK.AG_JC)),
}


def valid_range(name: str) -> list[tuple[float, float]]:
    """Where a preset has n and k [m]: each tabulated wavelength (as a point), the tabulated range, the
    Sellmeier range; merged, ascending."""
    m = MATERIALS[name]
    spans = [(wl, wl) for wl in m.table]
    if m.nk:
        spans.append((m.nk[0][0], m.nk[-1][0]))
    if m.sellmeier:
        spans.append(tuple(m.sellmeier_range))
    spans.sort()
    out: list[list[float]] = []
    for lo, hi in spans:
        if out and lo <= out[-1][1] * (1 + 2e-3):
            out[-1][1] = max(out[-1][1], hi)
        else:
            out.append([lo, hi])
    return [(lo, hi) for lo, hi in out]


def markdown_table() -> str:
    """docs/materials.md's table: every preset, where it has data, its density and its source
    (tests/test_materials.py checks the file is current; ``python3 -m levtrap.materials`` writes it)."""
    from .thermal import MATERIAL_LIMITS

    lines = ["| Material | n, k at | n at 1064 nm | Density [kg/m³] | Limit | Source |", "|---|---|---|---|---|---|"]
    for name, m in MATERIALS.items():
        at = get_material(name, 1064e-9)
        n1064 = f"{at['n']:.4f}" + (f" + {at['k']:.3g}i" if at["k"] > 1e-12 else "") if at["valid"] else "—"
        lim = MATERIAL_LIMITS.get(name)
        limit = f"{lim[1]} at {lim[0]:.0f} K" if lim else "—"
        lines.append(f"| {name} | {range_text(name)} | {n1064} | {m.density:.0f} | {limit} | {m.source} |")
    return "\n".join(lines) + "\n"


def range_text(name: str) -> str:
    """Where a preset has data, in words: "1550 nm only", "0.21-3.71 um", "0.25-1.45 um and 1550 nm"."""
    parts = []
    for lo, hi in valid_range(name):
        parts.append(f"{lo * 1e9:.0f} nm" if hi - lo < 1e-12 else f"{lo * 1e6:.2f}-{hi * 1e6:.2f} um")
    if len(parts) == 1 and "nm" in parts[0]:
        return parts[0] + " only"
    return " and ".join(parts)


def get_material(name: str, wavelength: float) -> dict:
    """Index and density of a preset at ``wavelength`` [m].

    Returns ``{'n': float, 'k': float, 'density': kg/m^3, 'valid': bool,
    'source': str}``.
    """
    m = MATERIALS[name]
    idx, ok = m.index(wavelength)
    return dict(n=idx.real, k=idx.imag, density=m.density, valid=ok, source=m.source)


DOC = __import__("pathlib").Path(__file__).resolve().parents[2] / "docs" / "materials.md"
DOC_HEAD = """# Material presets

Every material the app's picker offers: where it has a refractive index
(n + ik), its value at 1064 nm, its density, the temperature at which it
melts, decomposes or softens (the particle temperature warns against it,
#160) and the exact source of each number. Outside the wavelengths listed
the app asks for n and k, and the engine refuses the preset with the range
it has.

The TMDs (WS₂, MoS₂, WSe₂, MoTe₂, MoSe₂) stay at 1550 nm: their bulk n, k
come from arXiv:2607.09896 (k an upper bound), and at other wavelengths you
type n and k. Not offered, and why: vaterite is birefringent and
spherulitic, so a sphere's single n would mislead; the laser-cooling crystals
(YLF and others) need a sourced data set first.

For any other material, or your own sample, give the index as a table:
`particle.nk`, rows `[wavelength (m), n, k]`, interpolated linearly at each
beam's wavelength. In the app, Particle → "n, k from refractiveindex.info or
a measurement…" searches the refractiveindex.info database (public domain)
or reads a measurement pasted or opened from a file.

Written by `python3 -m levtrap.materials` from `levtrap.materials`;
`tests/test_materials.py` fails when it is out of date.

"""


if __name__ == "__main__":  # pragma: no cover
    DOC.write_text(DOC_HEAD + markdown_table(), encoding="utf-8")
    print(f"wrote {DOC}")

