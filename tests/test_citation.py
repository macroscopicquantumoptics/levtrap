"""#112: the citation metadata. GitHub's "Cite this repository" reads
CITATION.cff; Zenodo, which gives each GitHub release a DOI once an owner
switches the repository on there (docs/RELEASING.md), reads .zenodo.json.
They must name the same software, authors, licence and version."""

import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[1]
ZENODO = json.loads((ROOT / ".zenodo.json").read_text(encoding="utf-8"))
CFF = (ROOT / "CITATION.cff").read_text(encoding="utf-8")
# CITATION.cff's own authors: the block before the OTT reference (no YAML parser in CI)
OWN = CFF.split("\nreferences:")[0]


def _top(key: str) -> str:
    return re.search(rf"^{key}: (.+)$", CFF, re.M).group(1).strip()


def test_the_two_files_name_the_same_authors_and_licence():
    given = re.findall(r"- given-names: (.+)", OWN)
    family = re.findall(r"family-names: (.+)", OWN)
    affiliation = re.findall(r"affiliation: (.+)", OWN)
    assert [c["name"] for c in ZENODO["creators"]] == [f"{f}, {g}" for f, g in zip(family, given, strict=True)]
    assert [c["affiliation"] for c in ZENODO["creators"]] == affiliation
    assert ZENODO["license"] == _top("license").lower()
    assert ZENODO["title"] == _top("title") and ZENODO["upload_type"] == "software"


def test_the_citation_names_the_package_version():
    # tomllib is 3.11+; CI also runs 3.10. The version is the first top-level `version =` of [project]
    project = (ROOT / "pyproject.toml").read_text().split("[project]", 1)[1].split("\n[", 1)[0]
    version = re.search(r'^version\s*=\s*"([^"]+)"', project, re.M).group(1)
    assert _top("version") == version


def test_ott_is_credited_in_both():
    ott = "10.1088/1464-4258/9/8/S12"
    assert f"doi: {ott}" in CFF.split("\nreferences:")[1]
    assert any(r["identifier"] == ott and r["relation"] == "isDerivedFrom" for r in ZENODO["related_identifiers"])


def test_the_readme_cites_the_concept_doi_of_citation_cff():
    """#295: GitHub's "Cite this repository", the README's BibTeX and its badge give the same Zenodo DOI."""
    doi = _top("doi")
    assert re.fullmatch(r"10\.5281/zenodo\.\d+", doi)
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    assert f"doi          = {{{doi}}}," in readme
    assert f"(https://zenodo.org/badge/DOI/{doi}.svg)](https://doi.org/{doi})" in readme
