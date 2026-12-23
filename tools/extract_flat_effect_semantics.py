#!/usr/bin/env python3
"""Extract complete Noise Suppressor and Send/Return semantics."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from service.catalog import ParameterCatalog  # noqa: E402
from extract_modfx_semantics import (  # noqa: E402
    DEFAULT_HTML_ROOT,
    ExtractionError,
    sha256,
    source_descriptor,
)
from extract_time_effect_semantics import resource_list  # noqa: E402


def entries_for_group(catalog: dict[str, Any], group: str) -> dict[str, dict[str, Any]]:
    return {
        entry["parameter"]: entry
        for entry in catalog["entries"]
        if entry["parameterGroup"] == group
    }


def validate_specs(
    family_id: str, entries: dict[str, dict[str, Any]], specs: list[dict[str, Any]]
) -> None:
    if set(entries) != {spec["id"] for spec in specs}:
        raise ExtractionError(f"{family_id} schema changed")
    for spec in specs:
        entry = entries[spec["id"]]
        if (entry["minimum"], entry["maximum"]) != (spec["minimum"], spec["maximum"]):
            raise ExtractionError(f"{family_id} range changed for {spec['id']}")


def flat_family(
    family_id: str, label: str, group: str, block: str, specs: list[dict[str, Any]]
) -> dict[str, Any]:
    return {
        "id": family_id,
        "kind": "flat",
        "label": label,
        "parameterGroup": group,
        "blockTemplate": block,
        "slots": [0],
        "sourceIds": ["tone-studio-address-map", "tone-studio-flat-effect-resources"],
        "humanSemantics": "complete",
        "labelSource": "tone-studio-app-extracted",
        "parameters": specs,
    }


def build_families(schema: dict[str, Any], schema_hash: str, resource_text: str) -> list[dict[str, Any]]:
    catalog = ParameterCatalog(schema, schema_hash).document()
    on_off = resource_list(resource_text, ["OFF", "ON"], "off/on")
    positions = resource_list(
        resource_text, ["POST FV", "POST REV", "PRE FV"], "Send/Return position"
    )
    extended_modes = resource_list(
        resource_text, ["SERIES", "PARALLEL", "BRANCH OUT"], "routing mode"
    )
    modes = extended_modes[:2]
    ns = [
        {
            "id": "PRMID_PATCH_NS_SW", "label": "Active", "role": "stage-switch",
            "editorKind": "switch", "minimum": 0, "maximum": 1,
            "enumValues": on_off, "summary": "Enables the tone's noise suppressor.",
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
        {
            "id": "PRMID_PATCH_NS_THRESHOLD", "label": "Threshold", "role": "threshold",
            "editorKind": "range", "minimum": 0, "maximum": 100,
            "summary": "Sets the level below which noise suppression begins.",
            "display": {"primaryFormat": "native", "rawValueAvailable": True},
        },
        {
            "id": "PRMID_PATCH_NS_RELEASE", "label": "Release", "role": "release",
            "editorKind": "range", "minimum": 0, "maximum": 100,
            "summary": "Sets how quickly the suppressor closes after the signal falls.",
            "display": {"primaryFormat": "native", "rawValueAvailable": True},
        },
    ]
    send_return = [
        {
            "id": "PRMID_PATCH_SENDRETURN_SW", "label": "Active", "role": "stage-switch",
            "editorKind": "switch", "minimum": 0, "maximum": 1,
            "enumValues": on_off, "summary": "Enables the physical Send/Return loop.",
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
        {
            "id": "PRMID_PATCH_SENDRETURN_POSITION", "label": "Position", "role": "routing-position",
            "editorKind": "select", "minimum": 0, "maximum": 2,
            "enumValues": positions, "summary": "Places the loop before FV, after FV, or after Reverb.",
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
        {
            "id": "PRMID_PATCH_SENDRETURN_MODE", "label": "Mode", "role": "loop-mode",
            "editorKind": "select", "minimum": 0, "maximum": 1,
            "enumValues": modes, "summary": "Chooses Series or Parallel loop operation.",
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
        {
            "id": "PRMID_PATCH_SENDRETURN_SEND_LEVEL", "label": "Send Level", "role": "send-level",
            "editorKind": "range", "minimum": 0, "maximum": 100,
            "summary": "Sets the level sent to the external effect loop.",
            "display": {"primaryFormat": "native", "rawValueAvailable": True},
        },
        {
            "id": "PRMID_PATCH_SENDRETURN_RETURN_LEVEL", "label": "Return Level", "role": "return-level",
            "editorKind": "range", "minimum": 0, "maximum": 100,
            "summary": "Sets the level returned from the external effect loop.",
            "display": {"primaryFormat": "native", "rawValueAvailable": True},
        },
    ]
    validate_specs("noise-suppressor", entries_for_group(catalog, "PATCH_NS"), ns)
    validate_specs("send-return", entries_for_group(catalog, "PATCH_SENDRETURN"), send_return)
    return [
        flat_family("noise-suppressor", "Noise Suppressor", "PATCH_NS", "PATCH%NS", ns),
        flat_family("send-return", "Send/Return", "PATCH_SENDRETURN", "PATCH%SENDRETURN", send_return),
    ]


def build_document(existing: dict[str, Any], schema_path: Path, html_root: Path) -> dict[str, Any]:
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    schema_hash = sha256(schema_path)
    resource_path = html_root / "js/config/resource.js"
    families = build_families(schema, schema_hash, resource_path.read_text(encoding="utf-8"))
    document = json.loads(json.dumps(existing))
    if document.get("schemaSha256") != schema_hash:
        raise ExtractionError("semantic registry and schema hashes differ")
    source = source_descriptor(
        "tone-studio-flat-effect-resources",
        "BOSS TONE STUDIO for KATANA Gen 3/html/js/config/resource.js",
        "Noise Suppressor and Send/Return labels and value lists", sha256(resource_path),
        ["switch labels", "loop position order", "Series/Parallel mode order"],
    )
    source_ids = {item["id"] for item in document["sources"]}
    document["sources"] = [source if item["id"] == source["id"] else item for item in document["sources"]]
    if source["id"] not in source_ids:
        document["sources"].append(source)
    by_family = {item["id"]: item for item in families}
    present = {item["id"] for item in document["families"]}
    document["families"] = [by_family.get(item["id"], item) for item in document["families"]] + [
        item for item in families if item["id"] not in present
    ]
    return document


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--html-root", type=Path, default=DEFAULT_HTML_ROOT)
    parser.add_argument("--schema", type=Path, default=ROOT / "schema" / "katana_gen3.json")
    parser.add_argument("--semantics", type=Path, default=ROOT / "semantics" / "katana_gen3_semantics.json")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    existing = json.loads(args.semantics.read_text(encoding="utf-8"))
    document = build_document(existing, args.schema, args.html_root)
    rendered = json.dumps(document, indent=2, ensure_ascii=False) + "\n"
    if args.check:
        if args.semantics.read_text(encoding="utf-8") != rendered:
            print("NS/Send-Return semantic registry is stale", file=sys.stderr)
            return 1
        print("NS/Send-Return semantic registry matches installed Tone Studio")
        return 0
    args.semantics.write_text(rendered, encoding="utf-8")
    print("extracted NS/Send-Return: 3 + 5 complete controls")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
