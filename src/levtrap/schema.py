"""The setup file as a JSON Schema (#166), for other tools to validate setups
and for editors to autocomplete them.

It describes the shape :func:`levtrap.setup.parse` accepts: every key, its
unit, default and limits. ``parse`` remains the authority (it also checks
what a schema cannot say simply, such as a filled objective needing its NA,
or the size limit ka); ``tests/test_schema.py`` holds the two together: the
schema's keys are exactly the ones ``parse`` knows, and every preset and
test setup validates. Unknown keys are allowed, as ``parse`` keeps them.

``python3 -m levtrap.schema`` writes ``docs/setup.schema.json`` (the app's
build copies it beside the site as ``setup.schema.json``).
"""

from __future__ import annotations

import json
import math
import pathlib

from .materials import MATERIALS
from .rates import LIQUIDS
from .setup import NK_MAX_ROWS, ABERRATION_MAX, ABERRATIONS, GASES, LENSES, MAX_FIELDS, PAUL_AXES, POLARISATIONS, VERSION

ID = "https://macroscopicquantumoptics.github.io/levtrap/setup.schema.json"
DOC = pathlib.Path(__file__).resolve().parents[2] / "docs" / "setup.schema.json"


def num(description: str, unit: str | None = None, *, default=None, minimum=None, exclusive_minimum=None,
        maximum=None) -> dict:
    out: dict = {"type": "number", "description": description + (f" [{unit}]" if unit else "")}
    if default is not None:
        out["default"] = default
    if minimum is not None:
        out["minimum"] = minimum
    if exclusive_minimum is not None:
        out["exclusiveMinimum"] = exclusive_minimum
    if maximum is not None:
        out["maximum"] = maximum
    return out


def nullable(schema: dict) -> dict:
    """``parse`` reads a null as the key left out."""
    return {**schema, "type": [schema["type"], "null"]} if "type" in schema else {"anyOf": [schema, {"type": "null"}]}


def vec(n: int, description: str, unit: str | None = None, default=None, max_abs=None) -> dict:
    item: dict = {"type": "number"}
    if max_abs is not None:
        item.update(minimum=-max_abs, maximum=max_abs)
    out = {"type": "array", "items": item, "minItems": n, "maxItems": n,
           "description": description + (f" [{unit}]" if unit else "")}
    if default is not None:
        out["default"] = default
    return out


def obj(properties: dict, required=(), description: str | None = None, **extra) -> dict:
    out: dict = {"type": "object", "properties": properties}
    if required:
        out["required"] = list(required)
    if description:
        out["description"] = description
    out.update(extra)
    return out


PARTICLE = obj({
    "radius": num("Sphere radius", "m", exclusive_minimum=0),
    "material": nullable({"enum": list(MATERIALS), "description": "A material preset (docs/materials.md): n, k and density "
                                                                  "at each beam's wavelength unless given"}),
    "n": nullable(num("Refractive index (real part); overrides the material's", exclusive_minimum=0)),
    "k": nullable(num("Extinction coefficient (imaginary part); 0 when no material is given", minimum=0)),
    "density": nullable(num("Mass density; overrides the material's", "kg/m^3", exclusive_minimum=0)),
    "charge": nullable(num("Charge, for a Paul trap", "elementary charges", default=0)),
    "nk": nullable({"type": "array", "minItems": 1, "maxItems": NK_MAX_ROWS,
                    "items": {"type": "array", "minItems": 3, "maxItems": 3,
                              "prefixItems": [num("Wavelength in vacuum", "m", exclusive_minimum=0, maximum=1e-3),
                                              num("n", exclusive_minimum=0), num("k", minimum=0)]},
                    "description": "A measured index (or one from refractiveindex.info): rows [wavelength, n, k], the "
                                   "wavelengths increasing, interpolated linearly at each beam's wavelength. Overrides "
                                   "the material's index; n or k given override it in turn"}),
    "nk_source": nullable({"type": "string", "description": "Where the n, k table comes from (kept, shown, not used)"}),
}, required=["radius"], description="The sphere. Without a material, n (or an nk table) and density are required.")

ENVIRONMENT = obj({
    "pressure": nullable(num("Gas pressure", "Pa", default=1e-4, minimum=0)),
    "temperature": nullable(num("Gas temperature", "K", default=300.0, exclusive_minimum=0)),
    "gas": nullable({"enum": list(GASES), "default": "N2", "description": "The gas"}),
    "medium_index": nullable(num("Refractive index of the medium (a liquid's own when one is set)", default=1.0, minimum=1)),
    "liquid": nullable({"enum": [*LIQUIDS, "other"], "description": "A liquid instead of a gas: its drag replaces the gas's (#144)"}),
    "viscosity": nullable(num("The liquid's viscosity; required for liquid \"other\"", "Pa s", exclusive_minimum=0)),
    "liquid_density": nullable(num("The liquid's density, for the buoyancy under gravity; "
                                   "unset: the liquid's own (1000 for \"other\")", "kg/m^3", exclusive_minimum=0)),
}, description="What surrounds the particle.")

FOCUS = obj({
    "kind": {"enum": ["lens", "asphere", "parabolic_mirror"], "default": "lens",
             "description": "An ideal lens (one of NA, waist, angle_deg), a real asphere (ray traced) or a parabolic mirror"},
    "NA": num("Numerical aperture of an ideal lens", exclusive_minimum=0),
    "waist": num("Beam waist of an ideal lens", "m", exclusive_minimum=0),
    "angle_deg": num("Divergence half-angle of an ideal lens", "deg", exclusive_minimum=0, maximum=90),
    "filling": num("An objective's back aperture filled by the Gaussian: its 1/e^2 radius over the aperture's (needs NA)",
                   exclusive_minimum=0, maximum=10),
    "mapping": {"enum": ["ott", "sine"], "description": "How the paraxial beam meets the far field: OTT's tan (default) or the sine condition"},
    "aberration": obj({k: num(f"Zernike {k}", "waves rms", minimum=-ABERRATION_MAX, maximum=ABERRATION_MAX)
                       for k in ABERRATIONS}, description="A filled objective's wavefront error", additionalProperties=False),
    "lens": {"enum": list(LENSES), "default": LENSES[0], "description": "The asphere"},
    "beam_diameter": num("Collimated beam diameter on an asphere or mirror (1/e^2)", "m", exclusive_minimum=0, maximum=0.1),
    "tilt_deg": vec(2, "An asphere's tilt about x and y", "deg", [0.0, 0.0], max_abs=20),
    "decentre": vec(2, "An asphere's offset along x and y", "m", [0.0, 0.0], max_abs=2.5e-3),
    "focal_length": num("A parabolic mirror's focal length", "m", exclusive_minimum=0, maximum=0.1),
    "rim_radius": num("A parabolic mirror's rim, from its axis", "m", exclusive_minimum=0, maximum=0.1),
    "hole_radius": num("A parabolic mirror's central hole", "m", default=0.0, minimum=0),
}, description="How the beam is focused.")

JONES = {"type": "array", "minItems": 2, "maxItems": 2, "description": "A Jones vector [[re, im], [re, im]] in the beam's (x, y)",
         "items": {"type": "array", "items": {"type": "number"}, "minItems": 2, "maxItems": 2}}

BEAM = obj({
    "kind": {"const": "beam"},
    "id": nullable({"type": "string", "description": "A name other fields refer to (coherent_with, driven_by)"}),
    "wavelength": num("Vacuum wavelength", "m", exclusive_minimum=0),
    "power": num("Power at the focus", "W", minimum=0),
    "focus": FOCUS,
    "mode": nullable(obj({
        "type": {"enum": ["lg", "hg"], "default": "lg"},
        "indices": {"type": "array", "items": {"type": "integer"}, "minItems": 2, "maxItems": 2, "default": [0, 0],
                    "description": "LG [p, l] or HG [m, n]"},
    })),
    "polarisation": nullable({"anyOf": [{"enum": list(POLARISATIONS)}, JONES], "default": "x"}),
    "direction": nullable(vec(3, "Propagation direction (normalised)", default=[0, 0, 1])),
    "position": nullable(vec(3, "Focus position", "m", [0, 0, 0])),
    "phase": nullable(num("Phase against beams it is coherent with", "rad", default=0.0)),
    "coherent_with": nullable({"type": "string", "description": "The id of a beam it interferes with"}),
}, required=["kind", "wavelength", "power", "focus"], description="A focused laser beam.")

PAUL = obj({
    "kind": {"const": "paul"},
    "id": nullable({"type": "string"}),
    "geometry": {"enum": ["linear", "ring"]},
    "axis": nullable({"enum": list(PAUL_AXES), "default": "z", "description": "The lab axis of the trap's own axis (the end caps)"}),
    "rf_voltage": num("RF amplitude", "V", minimum=0),
    "rf_frequency": num("RF frequency", "Hz", exclusive_minimum=0),
    "dc_voltage": nullable(num("DC offset", "V", default=0.0)),
    "endcap_voltage": nullable(num("End-cap voltage", "V", default=0.0)),
    "r0": num("Radial electrode distance", "m", exclusive_minimum=0),
    "z0": num("Axial electrode distance", "m", exclusive_minimum=0),
    "rod_radius": nullable(num("The rods' radius, a linear trap only, at most 2 r0: the radial factor is worked out "
                               "from it and replaces geometry_factors.radial", "m", exclusive_minimum=0)),
    "geometry_factors": nullable(obj({"radial": num("Radial efficiency factor", default=1.0, exclusive_minimum=0),
                                      "axial": num("Axial efficiency factor", default=1.0, exclusive_minimum=0)})),
}, required=["kind", "geometry", "rf_voltage", "rf_frequency", "r0", "z0"], description="A Paul trap.")

GRAVITY = obj({
    "kind": {"const": "gravity"},
    "id": nullable({"type": "string"}),
    "g": nullable(vec(3, "Gravitational acceleration", "m/s^2", [0.0, -9.81, 0.0])),
}, required=["kind"], description="Gravity.")

CAVITY = obj({
    "kind": {"const": "cavity"},
    "id": nullable({"type": "string"}),
    "driven_by": {"type": "string", "minLength": 1, "description": "The id of the beam whose scattered light drives it"},
    "direction": nullable(vec(3, "The cavity axis", default=[1, 0, 0])),
    "position": nullable(vec(3, "A point on the axis", "m", [0, 0, 0])),
    "length": num("Cavity length", "m", exclusive_minimum=0),
    "waist": num("Mode waist", "m", exclusive_minimum=0),
    "finesse": nullable(num("Finesse (or give linewidth)", minimum=1)),
    "linewidth": nullable(num("Linewidth kappa/2pi (or give finesse)", "Hz", exclusive_minimum=0)),
    "detuning": num("Detuning from the drive", "Hz"),
    "phase": nullable(num("Where the particle sits on the standing wave (pi/2: a node)", "rad", default=math.pi / 2)),
}, required=["kind", "driven_by", "length", "waist", "detuning"], description="An optical cavity (coherent scattering).")

SCHEMA = {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": ID,
    "title": "levtrap setup",
    "description": "A levtrap setup: a particle, an environment and a trap made of fields. SI units throughout "
                   "(charge in elementary charges). Unknown keys are allowed and kept. levtrap.setup.parse is the "
                   "authority; docs/ARCHITECTURE.md section 4.",
    "type": "object",
    "properties": {
        "version": {"type": "integer", "minimum": 1, "maximum": VERSION, "default": VERSION},
        "made_with": {"type": "string", "description": "The build that wrote the file (kept, not used)"},
        "particle": PARTICLE,
        "environment": nullable(ENVIRONMENT),
        "trap": obj({"fields": {"type": "array", "minItems": 1, "maxItems": MAX_FIELDS,
                                "items": {"oneOf": [{"$ref": "#/$defs/beam"}, {"$ref": "#/$defs/paul"},
                                                    {"$ref": "#/$defs/gravity"}, {"$ref": "#/$defs/cavity"}]}}},
                    required=["fields"]),
    },
    "required": ["particle", "trap"],
    "$defs": {"beam": BEAM, "paul": PAUL, "gravity": GRAVITY, "cavity": CAVITY},
}


def text() -> str:
    return json.dumps(SCHEMA, indent=2, ensure_ascii=False) + "\n"


if __name__ == "__main__":
    DOC.write_text(text(), encoding="utf-8")
    print(f"wrote {DOC}")
