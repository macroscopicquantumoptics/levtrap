"""MkDocs hooks (mkdocs.yml): fill the pages generated from the code, and put
the setup's JSON Schema beside them, so nothing here is copied by hand."""

from __future__ import annotations

from levtrap.materials import markdown_table
from levtrap.schema import DOC as SCHEMA_FILE
from levtrap.schema import SCHEMA


def _rows(schema: dict, path: str, out: list[str], defs: dict) -> None:
    if "anyOf" in schema and "properties" in schema["anyOf"][0]:
        schema = schema["anyOf"][0]
    required = set(schema.get("required", []))
    for key, sub in schema.get("properties", {}).items():
        name = f"{path}.{key}" if path else key
        kinds = sub.get("type", "")
        kinds = " or ".join(k for k in kinds if k != "null") if isinstance(kinds, list) else kinds
        if "enum" in sub:
            kinds = " | ".join(f"`{e}`" for e in sub["enum"])
        elif "const" in sub:
            kinds = f"`{sub['const']}`"
        limits = []
        for word, sym in (("minimum", "≥"), ("exclusiveMinimum", ">"), ("maximum", "≤")):
            if word in sub:
                limits.append(f"{sym} {sub[word]:g}")
        default = f"`{sub['default']}`" if "default" in sub else ("required" if key in required else "")
        desc = sub.get("description", "").replace("|", "\\|")
        out.append(f"| `{name}` | {kinds} | {default} | {', '.join(limits)} | {desc} |")
        inner = sub.get("anyOf", [sub])[0] if "properties" not in sub else sub
        if "properties" in inner and key != "aberration":
            _rows(inner, name, out, defs)


def setup_keys() -> str:
    head = ["| Key | Type | Default | Limits | Meaning |", "|---|---|---|---|---|"]
    parts = []
    top: list[str] = []
    _rows({k: v for k, v in SCHEMA.items() if k != "$defs"}, "", top, SCHEMA["$defs"])
    parts.append("\n".join(["## The file", "", *head, *top]))
    for kind, sub in SCHEMA["$defs"].items():
        rows: list[str] = []
        _rows(sub, "trap.fields[i]", rows, SCHEMA["$defs"])
        parts.append("\n".join([f"## A `{kind}` field", "", sub.get("description", ""), "", *head, *rows]))
    return "\n\n".join(parts)


def on_page_markdown(markdown: str, page, config, files) -> str:
    return (markdown.replace("<!-- materials -->", markdown_table())
            .replace("<!-- setup-keys -->", setup_keys()))


def on_files(files, config):
    """setup.schema.json beside the pages, from docs/ (so links to it resolve)."""
    from mkdocs.structure.files import File

    files.append(File.generated(config, "setup.schema.json", content=SCHEMA_FILE.read_text(encoding="utf-8")))
    return files
