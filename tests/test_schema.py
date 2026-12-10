"""The setup's JSON Schema (#166) against levtrap.setup.parse, the authority."""

from __future__ import annotations

import json
import pathlib

import pytest

from levtrap.schema import BEAM, CAVITY, DOC, ENVIRONMENT, FOCUS, GRAVITY, PARTICLE, PAUL, SCHEMA, text
from levtrap.setup import _KNOWN, DEFAULT_SETUP, parse

jsonschema = pytest.importorskip("jsonschema")
FIXTURE = pathlib.Path(__file__).parent / "fixtures" / "solve_regression.json"


def props(schema: dict) -> set[str]:
    schema = schema.get("anyOf", [schema])[0] if "properties" not in schema else schema
    return set(schema["properties"])


def test_the_schema_knows_exactly_the_keys_parse_knows():
    mode = BEAM["properties"]["mode"]
    tables = {"": SCHEMA, "particle": PARTICLE, "environment": ENVIRONMENT, "trap": SCHEMA["properties"]["trap"],
              "beam": BEAM, "focus": FOCUS, "mode": mode, "paul": PAUL,
              "geometry_factors": PAUL["properties"]["geometry_factors"], "gravity": GRAVITY, "cavity": CAVITY}
    assert set(tables) == set(_KNOWN)
    for name, schema in tables.items():
        assert props(schema) == _KNOWN[name], name


def test_the_schema_is_a_valid_schema():
    jsonschema.Draft202012Validator.check_schema(SCHEMA)


def setups():
    cases = json.loads(FIXTURE.read_text())["cases"]
    yield "default", DEFAULT_SETUP
    for case in cases:
        if case["output"]["ok"]:
            yield case["name"], case["setup"]


@pytest.mark.parametrize("name, setup", list(setups()), ids=lambda x: x if isinstance(x, str) else "")
def test_every_setup_parse_takes_validates(name, setup):
    validator = jsonschema.Draft202012Validator(SCHEMA)
    errors = [f"{'.'.join(map(str, e.absolute_path))}: {e.message}" for e in validator.iter_errors(setup)]
    assert errors == [], name
    # and what parse makes of it: every default filled in
    assert list(validator.iter_errors(json.loads(json.dumps(parse(setup))))) == [], name


@pytest.mark.parametrize("change, where", [
    (lambda s: s["particle"].update(radius=-1), "particle.radius"),
    (lambda s: s["environment"].update(gas="Ar"), "environment.gas"),
    (lambda s: s["trap"]["fields"][0].update(power="0.2"), "trap.fields[0].power"),
    (lambda s: s["trap"].update(fields=[]), "trap.fields"),
])
def test_what_parse_refuses_the_schema_refuses(change, where):
    s = json.loads(json.dumps(DEFAULT_SETUP))
    s.setdefault("environment", {})
    change(s)
    with pytest.raises(ValueError, match=where.replace("[", r"\[").replace("]", r"\]")):
        parse(s)
    assert not jsonschema.Draft202012Validator(SCHEMA).is_valid(s)


def test_the_published_schema_is_current():
    assert DOC.read_text(encoding="utf-8") == text(), "run: python3 -m levtrap.schema"


def test_the_liquids_are_the_engines():
    """A liquid added to levtrap.rates.LIQUIDS is one the schema takes, without editing it by hand."""
    from levtrap.rates import LIQUIDS

    liquid = ENVIRONMENT["properties"]["liquid"]
    enum = next(o["enum"] for o in liquid.get("anyOf", [liquid]) if "enum" in o)
    assert set(enum) == {*LIQUIDS, "other"}
