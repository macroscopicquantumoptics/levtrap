"""The notebook gallery (#166): examples/notebooks/*.py (jupytext's percent
format, readable and diffable) -> pydocs/notebooks/*.ipynb, each opening with
an "Open in Colab" link and a cell that installs levtrap there.

    python3 scripts/notebooks.py           # write the notebooks
    python3 scripts/notebooks.py --check   # fail if one is not current

The notebooks have no outputs: the docs build (mkdocs-jupyter, execute: true)
runs every one, so a notebook that no longer runs fails the build in CI. On
Colab the install cell takes levtrap from main, the code the docs site and
these notebooks are published from.
"""

from __future__ import annotations

import pathlib
import sys

import jupytext
import nbformat

ROOT = pathlib.Path(__file__).resolve().parents[1]
SOURCES = ROOT / "examples" / "notebooks"
OUT = ROOT / "pydocs" / "notebooks"
REPO = "macroscopicquantumoptics/levtrap"
INSTALL = f'''import importlib.util
import subprocess
import sys

if importlib.util.find_spec("levtrap") is None:  # on Colab: install levtrap from main
    subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "git+https://github.com/{REPO}@main"])'''


def notebook(src: pathlib.Path) -> str:
    nb = jupytext.read(src, fmt="py:percent")
    colab = f"https://colab.research.google.com/github/{REPO}/blob/main/pydocs/notebooks/{src.stem}.ipynb"
    head = nbformat.v4.new_markdown_cell(f"[Open in Colab]({colab}) · generated from "
                                         f"`examples/notebooks/{src.name}` by `scripts/notebooks.py`")
    install = nbformat.v4.new_code_cell(INSTALL)
    nb.cells = [nb.cells[0], head, install, *nb.cells[1:]]
    for i, cell in enumerate(nb.cells):
        cell["id"] = f"{src.stem}-{i}"   # stable ids: the file only changes when its source does
        cell.pop("metadata", None)
        cell["metadata"] = {}
    nb.metadata = {"kernelspec": {"name": "python3", "display_name": "Python 3", "language": "python"},
                   "language_info": {"name": "python"}}
    return nbformat.writes(nb) + "\n"


def main(argv: list[str]) -> int:
    stale = []
    OUT.mkdir(parents=True, exist_ok=True)
    for src in sorted(SOURCES.glob("*.py")):
        text, path = notebook(src), OUT / f"{src.stem}.ipynb"
        if "--check" in argv:
            if not path.exists() or path.read_text(encoding="utf-8") != text:
                stale.append(path.name)
        else:
            path.write_text(text, encoding="utf-8")
            print(f"wrote {path.relative_to(ROOT)}")
    if stale:
        print("not current (run python3 scripts/notebooks.py):", ", ".join(stale))
    return 1 if stale else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
