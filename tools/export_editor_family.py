#!/usr/bin/env python3
"""Export one validated semantic family for dependency-free UI prototypes."""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from service.catalog import ParameterCatalog  # noqa: E402
from service.editor_manifest import EditorManifest  # noqa: E402
from service.semantics import SemanticRegistry  # noqa: E402


def build_family_export(family_id: str) -> dict[str, Any]:
    schema_path = ROOT / "schema" / "katana_gen3.json"
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    schema_hash = hashlib.sha256(schema_path.read_bytes()).hexdigest()
    catalog = ParameterCatalog(schema, schema_hash)
    registry = SemanticRegistry.load(
        ROOT / "semantics" / "katana_gen3_semantics.json"
    )
    manifest = EditorManifest(catalog, semantics=registry).document(scope="tone")
    controls = [
        control for control in manifest["controls"]
        if control["semantics"].get("family") == family_id
    ]
    families = [
        family for family in manifest["semanticRegistry"]["families"]
        if family["id"] == family_id
    ]
    if not families or not controls:
        raise ValueError(f"unknown or incomplete semantic family: {family_id}")
    source_ids = {
        source_id
        for control in controls
        for source_id in control["semantics"].get("sourceIds", [])
    }
    return {
        "format": "katana-gen3-editor-family",
        "formatVersion": 1,
        "device": manifest["device"],
        "schemaSha256": manifest["schemaSha256"],
        "editorManifestVersion": manifest["formatVersion"],
        "family": families[0],
        "sources": [
            source for source in manifest["semanticRegistry"]["sources"]
            if source["id"] in source_ids
        ],
        "controls": controls,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("family")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    document = build_family_export(args.family)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(document, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(
        f"exported {document['family']['id']}: "
        f"{len(document['controls'])} controls -> {args.output}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
