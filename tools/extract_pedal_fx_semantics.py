#!/usr/bin/env python3
"""Extract the complete singleton Pedal FX semantic contract."""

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


ALGORITHM_IDS = ["pedal-wah", "pedal-bend", "wah-95e"]

DETAILS: dict[str, tuple[str, str, list[str]]] = {
    "PRMID_PATCH_PEDALFX_PEDALWAH_WAH_TYPE": ("Wah Type", "wah-type", ["pedal-wah"]),
    "PRMID_PATCH_PEDALFX_PEDALWAH_PEDAL_POSITION": ("Pedal Position", "pedal-position", ["pedal-wah"]),
    "PRMID_PATCH_PEDALFX_PEDALWAH_PEDAL_MIN": ("Pedal Min", "pedal-minimum", ["pedal-wah"]),
    "PRMID_PATCH_PEDALFX_PEDALWAH_PEDAL_MAX": ("Pedal Max", "pedal-maximum", ["pedal-wah"]),
    "PRMID_PATCH_PEDALFX_PEDALWAH_EFFECT_LEVEL": ("Effect Level", "effect-level", ["pedal-wah"]),
    "PRMID_PATCH_PEDALFX_PEDALWAH_DIRECT_MIX": ("Direct Mix", "direct-mix", ["pedal-wah"]),
    "PRMID_PATCH_PEDALFX_BEND_PITCH": ("Pitch", "bend-pitch", ["pedal-bend"]),
    "PRMID_PATCH_PEDALFX_BEND_PEDAL_POS": ("Pedal Position", "pedal-position", ["pedal-bend"]),
    "PRMID_PATCH_PEDALFX_BEND_EFFECT_LEVEL": ("Effect Level", "effect-level", ["pedal-bend"]),
    "PRMID_PATCH_PEDALFX_BEND_DIRECT_MIX": ("Direct Mix", "direct-mix", ["pedal-bend"]),
    "PRMID_PATCH_PEDALFX_EWAH_PEDAL_POS": ("Pedal Position", "pedal-position", ["wah-95e"]),
    "PRMID_PATCH_PEDALFX_EWAH_PEDAL_MIN": ("Pedal Min", "pedal-minimum", ["wah-95e"]),
    "PRMID_PATCH_PEDALFX_EWAH_PEDAL_MAX": ("Pedal Max", "pedal-maximum", ["wah-95e"]),
    "PRMID_PATCH_PEDALFX_EWAH_EFFECT_LEVEL": ("Effect Level", "effect-level", ["wah-95e"]),
    "PRMID_PATCH_PEDALFX_EWAH_DIRECT_MIX": ("Direct Mix", "direct-mix", ["wah-95e"]),
}

SUMMARIES = {
    "wah-type": "Chooses the Pedal Wah voicing.",
    "pedal-position": "Stores the expression-pedal position for this algorithm.",
    "pedal-minimum": "Sets the wah response at the heel end of the pedal travel.",
    "pedal-maximum": "Sets the wah response at the toe end of the pedal travel.",
    "effect-level": "Sets the processed Pedal FX level.",
    "direct-mix": "Sets the unprocessed signal mixed with Pedal FX.",
    "bend-pitch": "Sets the Pedal Bend target from two octaves down to two octaves up.",
}


def entries_for_group(catalog: dict[str, Any], group: str) -> dict[str, dict[str, Any]]:
    return {
        entry["parameter"]: entry
        for entry in catalog["entries"]
        if entry["parameterGroup"] == group
    }


def build_families(schema: dict[str, Any], schema_hash: str, resource_text: str) -> list[dict[str, Any]]:
    catalog = ParameterCatalog(schema, schema_hash).document()
    algorithm_values = resource_list(
        resource_text, ["PEDAL WAH", "PEDAL BEND", "WAH 95E"], "Pedal FX algorithm"
    )
    algorithms = [
        {"value": item["value"], "id": ALGORITHM_IDS[item["value"]], "label": item["label"]}
        for item in algorithm_values
    ]
    on_off = resource_list(resource_text, ["OFF", "ON"], "off/on")
    positions = resource_list(resource_text, ["INPUT", "POST AMP"], "Pedal FX position")
    wah_types = resource_list(
        resource_text,
        ["CRY WAH", "VO WAH", "FAT WAH", "LIGHT WAH", "7STRING WAH", "RESO WAH"],
        "Pedal Wah type",
    )
    common_entries = entries_for_group(catalog, "PATCH_PEDALFX_COM")
    detail_entries = entries_for_group(catalog, "PATCH_PEDALFX")
    if set(detail_entries) != set(DETAILS):
        raise ExtractionError("Pedal FX detail schema changed")

    controls = [
        {
            "id": "PRMID_PATCH_PEDALFX_COM_POSITION", "label": "Position",
            "role": "routing-position", "editorKind": "select",
            "minimum": 0, "maximum": 1, "enumValues": positions,
            "summary": "Places Pedal FX at the input or after the amplifier.",
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
        {
            "id": "PRMID_PATCH_PEDALFX_COM_SW", "label": "Active",
            "role": "stage-switch", "editorKind": "switch",
            "minimum": 0, "maximum": 1, "enumValues": on_off,
            "summary": "Enables the Pedal FX stage.",
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
        {
            "id": "PRMID_PATCH_PEDALFX_COM_TYPE", "label": "Type",
            "role": "algorithm-selector", "editorKind": "select",
            "minimum": 0, "maximum": 2,
            "summary": "Chooses Pedal Wah, Pedal Bend, or Wah 95E.",
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
    ]
    for spec in controls:
        entry = common_entries.get(spec["id"])
        if entry is None or (entry["minimum"], entry["maximum"]) != (spec["minimum"], spec["maximum"]):
            raise ExtractionError(f"Pedal FX common schema disagrees with {spec['id']}")

    detail_specs: list[dict[str, Any]] = []
    for parameter_id, (label, role, algorithm_ids) in DETAILS.items():
        entry = detail_entries[parameter_id]
        enum_values = wah_types if role == "wah-type" else None
        display: dict[str, Any] = {
            "primaryFormat": "label" if enum_values else "signed-native" if role == "bend-pitch" else "native",
            "rawValueAvailable": True,
        }
        if role == "bend-pitch":
            display["unit"] = "semitones"
        detail_specs.append({
            "id": parameter_id, "label": label, "role": role,
            "editorKind": "select" if enum_values else "range",
            "minimum": entry["minimum"], "maximum": entry["maximum"],
            "algorithmIds": algorithm_ids,
            **({"enumValues": enum_values} if enum_values else {}),
            "summary": SUMMARIES[role], "display": display,
        })

    shared = {
        "slots": [0],
        "selectorParameter": "PRMID_PATCH_PEDALFX_COM_TYPE",
        "sourceIds": ["tone-studio-address-map", "tone-studio-pedal-fx-resources"],
        "humanSemantics": "labels-and-gates-complete",
        "labelSource": "tone-studio-app-extracted",
        "algorithms": algorithms,
    }
    return [
        {
            "id": "pedal-fx-controls", "label": "Pedal FX controls",
            "parameterGroup": "PATCH_PEDALFX_COM",
            "blockTemplate": "PATCH%PEDALFX_COM",
            "parameters": controls,
            **shared,
        },
        {
            "id": "pedal-fx-details", "label": "Pedal FX details",
            "parameterGroup": "PATCH_PEDALFX",
            "blockTemplate": "PATCH%PEDALFX",
            "selectorBlockTemplate": "PATCH%PEDALFX_COM",
            "selectorOverlay": False,
            "parameters": detail_specs,
            **shared,
        },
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
        "tone-studio-pedal-fx-resources",
        "BOSS TONE STUDIO for KATANA Gen 3/html/js/config/resource.js",
        "Pedal FX type, position, switch, and Wah-type lists", sha256(resource_path),
        ["algorithm order", "position labels", "switch labels", "Wah type order"],
    )
    source_ids = {item["id"] for item in document["sources"]}
    if source["id"] not in source_ids:
        document["sources"].append(source)
    else:
        document["sources"] = [source if item["id"] == source["id"] else item for item in document["sources"]]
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
            print("Pedal FX semantic registry is stale", file=sys.stderr)
            return 1
        print("Pedal FX semantic registry matches installed Tone Studio")
        return 0
    args.semantics.write_text(rendered, encoding="utf-8")
    print("extracted Pedal FX: 3 algorithms, 3 controls + 15 gated details")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
