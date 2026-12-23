#!/usr/bin/env python3
"""Extract KATANA-100 Solo, Solo EQ, and Contour editor semantics."""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from service.catalog import ParameterCatalog  # noqa: E402
from extract_flat_effect_semantics import (  # noqa: E402
    entries_for_group,
    flat_family,
    validate_specs,
)
from extract_modfx_semantics import (  # noqa: E402
    DEFAULT_HTML_ROOT,
    ExtractionError,
    extract_peq_value_lists,
    sha256,
    source_descriptor,
)
from extract_time_effect_semantics import resource_list  # noqa: E402


CONTOUR_ALGORITHMS = [
    {
        "value": 0,
        "id": "type-1",
        "label": "Type 1",
        "summary": "Adds low-end weight for heavy power chords.",
    },
    {
        "value": 1,
        "id": "type-2",
        "label": "Type 2",
        "summary": "Balances high and low response for chords and riffs.",
    },
    {
        "value": 2,
        "id": "type-3",
        "label": "Type 3",
        "summary": "Shapes high and mid response for lead playing.",
    },
    {
        "value": 3,
        "id": "type-4",
        "label": "Type 4",
        "summary": "Targets clean, American-style sounds.",
    },
]


def validate_katana_100_capabilities(model_info_text: str) -> None:
    """Fail closed if Tone Studio changes the KATANA-100 feature gates."""

    try:
        base = model_info_text.split("function ModelConfigKtn(code, name)", 1)[1].split(
            "ModelConfigKtn.prototype", 1
        )[0]
        model = model_info_text.split("function ModelConfigKtn100Gen3(code)", 1)[1].split(
            "ModelConfigKtn100Gen3.prototype", 1
        )[0]
    except IndexError as exc:
        raise ExtractionError("cannot find KATANA-100 capability model") from exc
    if not re.search(r"solo:\s*true", base) or not re.search(r"contour:\s*true", base):
        raise ExtractionError("KATANA-100 Solo/Contour capability inheritance changed")
    if not re.search(r"this\.config\.solodelay\s*=\s*false", model):
        raise ExtractionError("KATANA-100 Solo Delay capability changed")


def validate_contour_tips(tips_text: str) -> None:
    normalized = re.sub(r"\s+", " ", tips_text).upper()
    if not all(f"TYPE{number}" in normalized for number in range(1, 5)):
        raise ExtractionError("Tone Studio Contour descriptions no longer cover Type 1..4")


def signed_db(parameter_id: str, label: str, role: str) -> dict[str, Any]:
    return {
        "id": parameter_id,
        "label": label,
        "role": role,
        "editorKind": "range",
        "minimum": -24,
        "maximum": 24,
        "display": {
            "primaryFormat": "signed-native",
            "unit": "dB",
            "rawValueAvailable": True,
        },
    }


def build_families(
    schema: dict[str, Any],
    schema_hash: str,
    resource_text: str,
    model_info_text: str,
    tips_text: str,
) -> list[dict[str, Any]]:
    catalog = ParameterCatalog(schema, schema_hash).document()
    validate_katana_100_capabilities(model_info_text)
    validate_contour_tips(tips_text)
    on_off = resource_list(resource_text, ["OFF", "ON"], "off/on")
    positions = resource_list(
        resource_text, ["AMP IN", "AMP OUT"], "Solo EQ position"
    )
    contour_selection = resource_list(
        resource_text, ["OFF", "1", "2", "3"], "Contour selection"
    )
    peq = extract_peq_value_lists(resource_text)

    solo = [
        {
            "id": "PRMID_PATCH_SOLO_COM_SW",
            "label": "Solo Active",
            "role": "stage-switch",
            "editorKind": "switch",
            "minimum": 0,
            "maximum": 1,
            "enumValues": on_off,
            "summary": "Enables the tone's main Solo state.",
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
        {
            "id": "PRMID_PATCH_SOLO_COM_EFFECT_LEVEL",
            "label": "Solo Level",
            "role": "solo-level",
            "editorKind": "range",
            "minimum": 0,
            "maximum": 100,
            "summary": "Sets the stored level used while Solo is active.",
            "display": {"primaryFormat": "native", "rawValueAvailable": True},
        },
    ]
    solo_eq = [
        {
            "id": "PRMID_PATCH_SOLO_EQ_POSITION",
            "label": "Position",
            "role": "routing-position",
            "editorKind": "select",
            "minimum": 0,
            "maximum": 1,
            "enumValues": positions,
            "summary": "Places Solo EQ before or after the preamp.",
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
        {
            "id": "PRMID_PATCH_SOLO_EQ_SW",
            "label": "Solo EQ Active",
            "role": "stage-switch",
            "editorKind": "switch",
            "minimum": 0,
            "maximum": 1,
            "enumValues": on_off,
            "summary": "Enables the EQ applied by Solo.",
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
        {
            "id": "PRMID_PATCH_SOLO_EQ_LOW_CUT",
            "label": "Low Cut",
            "role": "low-cut",
            "editorKind": "select",
            "minimum": 0,
            "maximum": 17,
            "enumValues": peq["lowCut"],
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
        signed_db("PRMID_PATCH_SOLO_EQ_LOW_GAIN", "Low Gain", "low-shelf-gain"),
        {
            "id": "PRMID_PATCH_SOLO_EQ_MID_FREQ",
            "label": "Mid Frequency",
            "role": "mid-frequency",
            "editorKind": "select",
            "minimum": 0,
            "maximum": 27,
            "enumValues": peq["frequency"],
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
        {
            "id": "PRMID_PATCH_SOLO_EQ_MID_Q",
            "label": "Mid Q",
            "role": "mid-q",
            "editorKind": "select",
            "minimum": 0,
            "maximum": 5,
            "enumValues": peq["q"],
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
        signed_db("PRMID_PATCH_SOLO_EQ_MID_GAIN", "Mid Gain", "mid-gain"),
        signed_db("PRMID_PATCH_SOLO_EQ_HIGH_GAIN", "High Gain", "high-shelf-gain"),
        {
            "id": "PRMID_PATCH_SOLO_EQ_HIGH_CUT",
            "label": "High Cut",
            "role": "high-cut",
            "editorKind": "select",
            "minimum": 0,
            "maximum": 14,
            "enumValues": peq["highCut"],
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
        signed_db("PRMID_PATCH_SOLO_EQ_LEVEL", "Level", "output-level"),
    ]
    contour_active = [
        {
            "id": "PRMID_PATCH_CONTOUR_COM_KNOB",
            "label": "Active Contour",
            "role": "active-retained-slot",
            "editorKind": "select",
            "minimum": 0,
            "maximum": 3,
            "enumValues": contour_selection,
            "summary": "Turns Contour off or selects retained slot 1, 2, or 3.",
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        }
    ]
    contour_entries = entries_for_group(catalog, "PATCH_CONTOUR")
    contour_parameters = [
        {
            "id": "PRMID_PATCH_CONTOUR_TYPE",
            "label": "Type",
            "role": "algorithm-selector",
            "editorKind": "select",
            "minimum": 0,
            "maximum": 3,
            "summary": "Chooses one of the four stored Contour curves.",
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
        {
            "id": "PRMID_PATCH_CONTOUR_FREQ_SHIFT",
            "label": "Frequency Shift",
            "role": "frequency-shift",
            "editorKind": "range",
            "minimum": -50,
            "maximum": 50,
            "summary": "Moves the selected Contour curve lower or higher.",
            "display": {
                "primaryFormat": "signed-native",
                "rawValueAvailable": True,
            },
        },
    ]

    validate_specs("solo", entries_for_group(catalog, "PATCH_SOLO_COM"), solo)
    validate_specs("solo-eq", entries_for_group(catalog, "PATCH_SOLO_EQ"), solo_eq)
    validate_specs(
        "contour-active",
        entries_for_group(catalog, "PATCH_CONTOUR_COM"),
        contour_active,
    )
    validate_specs("contour", contour_entries, contour_parameters)
    source_ids = [
        "tone-studio-address-map",
        "tone-studio-solo-contour-resources",
        "tone-studio-katana-100-capabilities",
    ]
    solo_family = flat_family(
        "solo", "Solo", "PATCH_SOLO_COM", "PATCH%SOLO_COM", solo
    )
    solo_eq_family = flat_family(
        "solo-eq", "Solo EQ", "PATCH_SOLO_EQ", "PATCH%SOLO_EQ", solo_eq
    )
    contour_active_family = flat_family(
        "contour-active",
        "Contour selection",
        "PATCH_CONTOUR_COM",
        "PATCH%CONTOUR_COM",
        contour_active,
    )
    for family in (solo_family, solo_eq_family, contour_active_family):
        family["sourceIds"] = source_ids
    contour = {
        "id": "contour",
        "label": "Contour definitions",
        "parameterGroup": "PATCH_CONTOUR",
        "blockTemplate": "PATCH%CONTOUR({slot})",
        "slots": [1, 2, 3],
        "selectorParameter": "PRMID_PATCH_CONTOUR_TYPE",
        "sourceIds": source_ids + ["tone-studio-contour-tips"],
        "humanSemantics": "complete",
        "labelSource": "tone-studio-app-extracted",
        "algorithms": CONTOUR_ALGORITHMS,
        "parameters": contour_parameters,
    }
    return [solo_family, solo_eq_family, contour_active_family, contour]


def build_document(existing: dict[str, Any], schema_path: Path, html_root: Path) -> dict[str, Any]:
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    schema_hash = sha256(schema_path)
    resource_path = html_root / "js/config/resource.js"
    model_info_path = html_root / "js/businesslogic/ktn/model_info.js"
    tips_path = html_root / "document/tips/sample/html/en/en_EDIT_CONTOUR_0.html"
    families = build_families(
        schema,
        schema_hash,
        resource_path.read_text(encoding="utf-8"),
        model_info_path.read_text(encoding="utf-8"),
        tips_path.read_text(encoding="utf-8"),
    )
    document = json.loads(json.dumps(existing))
    if document.get("schemaSha256") != schema_hash:
        raise ExtractionError("semantic registry and schema hashes differ")
    sources = [
        source_descriptor(
            "tone-studio-solo-contour-resources",
            "BOSS TONE STUDIO for KATANA Gen 3/html/js/config/resource.js",
            "Solo EQ and Contour display lists",
            sha256(resource_path),
            ["switch labels", "Solo EQ position", "Parametric EQ value lists", "Contour selection"],
        ),
        source_descriptor(
            "tone-studio-katana-100-capabilities",
            "BOSS TONE STUDIO for KATANA Gen 3/html/js/businesslogic/ktn/model_info.js",
            "ModelConfigKtn100Gen3",
            sha256(model_info_path),
            ["Solo support", "Contour support", "Solo Delay exclusion"],
        ),
        source_descriptor(
            "tone-studio-contour-tips",
            "BOSS TONE STUDIO for KATANA Gen 3/html/document/tips/sample/html/en/en_EDIT_CONTOUR_0.html",
            "Contour Type 1..4 descriptions",
            sha256(tips_path),
            ["Contour type meanings"],
        ),
    ]
    source_by_id = {item["id"]: item for item in sources}
    existing_source_ids = {item["id"] for item in document["sources"]}
    document["sources"] = [
        source_by_id.get(item["id"], item) for item in document["sources"]
    ] + [item for item in sources if item["id"] not in existing_source_ids]
    family_by_id = {item["id"]: item for item in families}
    existing_family_ids = {item["id"] for item in document["families"]}
    document["families"] = [
        family_by_id.get(item["id"], item) for item in document["families"]
    ] + [item for item in families if item["id"] not in existing_family_ids]
    return document


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--html-root", type=Path, default=DEFAULT_HTML_ROOT)
    parser.add_argument("--schema", type=Path, default=ROOT / "schema" / "katana_gen3.json")
    parser.add_argument(
        "--semantics", type=Path, default=ROOT / "semantics" / "katana_gen3_semantics.json"
    )
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    existing = json.loads(args.semantics.read_text(encoding="utf-8"))
    document = build_document(existing, args.schema, args.html_root)
    rendered = json.dumps(document, indent=2, ensure_ascii=False) + "\n"
    if args.check:
        if args.semantics.read_text(encoding="utf-8") != rendered:
            print("Solo/Contour semantic registry is stale", file=sys.stderr)
            return 1
        print("Solo/Contour semantic registry matches installed Tone Studio")
        return 0
    args.semantics.write_text(rendered, encoding="utf-8")
    print("extracted KATANA-100 Solo/Contour: 19 complete controls; Solo Delay excluded")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
