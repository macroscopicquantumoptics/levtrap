"""The particle's own temperature: what the light it absorbs does to it (#160).

In steady state the absorbed power leaves by the gas and by thermal radiation:

    P_abs = G_gas (T - T_gas) + eps sigma 4 pi R^2 (T^4 - T_gas^4).

* **Gas.** In the free-molecular regime (Kn >> 1) each molecule that hits
  the sphere leaves, accommodated by a fraction ``alpha``, with the
  sphere's temperature, carrying (gamma + 1) / (2 (gamma - 1)) k_B per
  kelvin (translation and internal degrees). With the flux p cbar / (4 k_B T)
  over 4 pi R^2:

      G_fm = alpha pi R^2 p cbar (gamma + 1) / ((gamma - 1) 2 T_gas),

  the form of Millen et al., Nat. Nanotechnol. 9, 425 (2014), Eq. 1 (for a
  small temperature rise). In the continuum (Kn << 1) a sphere loses
  G_c = 4 pi R kappa_gas (Fourier). The two are added as conductances in
  series, 1 / G = 1 / G_fm + 1 / G_c, which gives each limit and joins them
  smoothly (an interpolation, like the gas damping's).
* **Radiation.** eps sigma A (T^4 - T_gas^4) with eps = 1 by default: a
  black body radiates the most, and a sphere smaller than the thermal
  wavelength (~10 um) radiates far less (its emissivity goes as its size).
* **Defaults that make T a lower bound.** alpha = 1 and eps = 1 carry off the
  most heat; a real surface (alpha about 0.5-1) and a sub-micron sphere
  (eps << 1) run hotter. So levtrap reports the temperature as "at least".

T then rises above the gas temperature roughly as 1 / p in high vacuum,
until radiation takes over. The particle's temperature is not fed back
into the gas damping or heating (the gas model uses the gas temperature).
In a liquid (#144) the heat leaves by conduction into it: the rise is
P_abs / (4 pi R kappa_liquid) at the surface, falling as R / r around.
"""

from __future__ import annotations

import math

import numpy as np

from ._numeric import brentq
from .rates import gas_properties, mean_speed

__all__ = ["SIGMA", "GAS_THERMAL", "LIQUID_CONDUCTIVITY", "MATERIAL_LIMITS", "gas_conductance",
           "steady_temperature", "thermal_block", "liquid_heating"]

#: Stefan-Boltzmann constant [W m^-2 K^-4] (CODATA 2018, exact)
SIGMA = 5.670374419e-8

#: per gas: the heat capacity ratio gamma and the thermal conductivity at 300 K [W/(m K)]
#: (CRC Handbook of Chemistry and Physics, 105th ed., "Thermal conductivity of gases", to two digits;
#: only the continuum limit, at and above about a millibar for a sub-micron sphere, uses it)
GAS_THERMAL = {
    "N2": dict(gamma=1.4, conductivity=0.026),
    "air": dict(gamma=1.4, conductivity=0.026),
    "He": dict(gamma=5 / 3, conductivity=0.15),
    "H2": dict(gamma=1.4, conductivity=0.18),
}

#: thermal conductivity of a liquid at about 300 K [W/(m K)] (water: CRC Handbook, 0.61)
LIQUID_CONDUCTIVITY = {"water": 0.61}

#: what limits a material's temperature, where a source gives it: (temperature [K], what happens, source)
MATERIAL_LIMITS = {
    "SiO2": (1986.0, "melts", "CRC Handbook, 105th ed.: SiO2 melts at 1713 C"),
    "Si": (1687.0, "melts", "CRC Handbook, 105th ed.: Si melts at 1414 C"),
    "GaP": (1730.0, "melts", "CRC Handbook, 105th ed.: GaP melts at 1457 C"),
    "Si3N4": (2173.0, "decomposes", "CRC Handbook, 105th ed.: Si3N4 decomposes at 1900 C"),
    "Polystyrene": (373.0, "softens (glass transition)", "Polymer Handbook, 4th ed.: Tg of polystyrene about 100 C"),
    "PMMA": (378.0, "softens (glass transition)", "Polymer Handbook, 4th ed.: Tg of PMMA about 105 C"),
    "TiO2": (2116.0, "melts", "CRC Handbook, 105th ed.: rutile TiO2 melts at 1843 C"),
    "Au": (1337.0, "melts", "CRC Handbook, 105th ed.: Au melts at 1064 C"),
    "Ag": (1235.0, "melts", "CRC Handbook, 105th ed.: Ag melts at 962 C"),
}


def gas_conductance(pressure: float, radius: float, gas: str, temperature: float,
                    accommodation: float = 1.0) -> dict:
    """The gas's thermal conductance G [W/K] off a sphere: free-molecular, continuum and the two in series."""
    g = gas_properties(gas, temperature)
    th = GAS_THERMAL[gas]
    gamma = th["gamma"]
    cbar = mean_speed(g["mass"], temperature)
    fm = accommodation * math.pi * radius**2 * pressure * cbar * (gamma + 1) / ((gamma - 1) * 2 * temperature)
    cont = 4 * math.pi * radius * th["conductivity"]
    total = 0.0 if fm == 0 else 1 / (1 / fm + 1 / cont)
    return dict(free_molecular=fm, continuum=cont, total=total)


def steady_temperature(P_abs: float, radius: float, pressure: float, gas: str, T_gas: float,
                       accommodation: float = 1.0, emissivity: float = 1.0) -> float:
    """The particle's temperature [K] where the gas and radiation carry off ``P_abs`` [W]."""
    if P_abs <= 0:
        return float(T_gas)
    G = gas_conductance(pressure, radius, gas, T_gas, accommodation)["total"]
    area = 4 * math.pi * radius**2

    def excess(T):
        return G * (T - T_gas) + emissivity * SIGMA * area * (T**4 - T_gas**4) - P_abs

    # each channel alone gives an upper bound
    bounds = []
    if G > 0:
        bounds.append(T_gas + P_abs / G)
    if emissivity > 0:
        bounds.append((P_abs / (emissivity * SIGMA * area) + T_gas**4) ** 0.25)
    hi = min(bounds)
    if excess(hi) <= 0:  # rounding at the bound
        return float(hi)
    return float(brentq(excess, T_gas, hi))


#: the pressures [Pa] of the temperature curve
CURVE_PRESSURES = tuple(float(p) for p in np.logspace(-7, 5, 25))


def thermal_block(P_abs: float, radius: float, environment: dict, material: str | None = None,
                  k_upper_bound: bool = False) -> tuple[dict, dict]:
    """The Result's ``thermal`` block and its model entry, for a particle in a gas.

    ``temperature``: at least this [K] at the set pressure (alpha = eps = 1);
    ``curve``: the same against pressure; ``limit``: the material's
    (temperature, what, source) if recorded, with ``exceeds``;
    ``k_over_10``: the temperature with a tenth of the absorbed power, when
    the material's k is only an upper bound (absorption goes as k while k is
    small).
    """
    T_gas = float(environment["temperature"])
    p, gas = float(environment["pressure"]), environment["gas"]
    T = steady_temperature(P_abs, radius, p, gas, T_gas)
    G = gas_conductance(p, radius, gas, T_gas)
    curve = [dict(pressure=q, temperature=steady_temperature(P_abs, radius, q, gas, T_gas)) for q in CURVE_PRESSURES]
    block = dict(
        P_abs=P_abs, temperature=T, rise=T - T_gas, gas_temperature=T_gas, bound="lower",
        accommodation=1.0, emissivity=1.0,
        conductance=dict(gas=G["total"], free_molecular=G["free_molecular"], continuum=G["continuum"],
                         radiation=4 * SIGMA * 4 * math.pi * radius**2 * T_gas**3),
        curve=curve,
    )
    limit = MATERIAL_LIMITS.get(material) if material else None
    if limit is not None:
        lt, what, source = limit
        above = [c["pressure"] for c in curve if c["temperature"] >= lt]
        block["limit"] = dict(temperature=lt, what=what, source=source, exceeds=T >= lt,
                              below_pressure=max(above) if above else None)
    if k_upper_bound:
        block["k_over_10"] = steady_temperature(P_abs / 10, radius, p, gas, T_gas)
    notes = ["steady state: P_abs = gas conduction (free-molecular and continuum in series) + thermal radiation",
             "accommodation 1 and emissivity 1 carry off the most heat: the temperature is a lower bound",
             "the particle's temperature is not fed back into the gas damping or heating"]
    if k_upper_bound:
        notes.append("the material's k is an upper bound: k_over_10 is the temperature with a tenth of it")
    return block, dict(quantity="thermal", model="conduction-radiation", validity="approximate", notes=notes)


def liquid_heating(P_abs: float, radius: float, liquid: str) -> dict:
    """The temperature rise [K] at the surface of a bead in a liquid: P_abs / (4 pi R kappa)."""
    kappa = LIQUID_CONDUCTIVITY.get(liquid, LIQUID_CONDUCTIVITY["water"])
    return dict(P_abs=P_abs, rise=P_abs / (4 * math.pi * radius * kappa), conductivity=kappa, liquid=liquid)
