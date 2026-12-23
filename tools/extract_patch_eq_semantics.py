#!/usr/bin/env python3
"""Extract the dedicated EQ1/EQ2 semantic families from Tone Studio.

EQ1 and EQ2 are one user-facing stage each, but their authoritative state is
split across three protocol blocks: switch/type/position, Parametric EQ values,
and GE-10 values.  The selector-owning family and the two selector-dependent
detail families keep that relationship explicit without copying tone values.
"""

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
from extract_modfx_semantics import (  # noqa: E402
    DEFAULT_HTML_ROOT,
    ExtractionError,
    display_label,
    extract_peq_value_lists,
    roland_offset,
    sha256,
    source_descriptor,
)


ALGORITHMS = [
    {"value": 0, "id": "parametric-eq", "label": "PARAMETRIC EQ"},
    {"value": 1, "id": "graphic-eq", "label": "GE-10"},
]

PEQ_ENUM_SUFFIXES = {
    "LOW_CUT": "lowCut",
    "LOWMID_FREQ": "frequency",
    "LOWMID_Q": "q",
    "HIGHMID_FREQ": "frequency",
    "HIGHMID_Q": "q",
    "HIGH_CUT": "highCut",
}

PEQ_ROLES = {
    "LOW_CUT": "low-cut",
    "LOW_GAIN": "low-shelf-gain",
    "LOWMID_FREQ": "low-mid-frequency",
    "LOWMID_Q": "low-mid-q",
    "LOWMID_GAIN": "low-mid-gain",
    "HIGHMID_FREQ": "high-mid-frequency",
    "HIGHMID_Q": "high-mid-q",
    "HIGHMID_GAIN": "high-mid-gain",
    "HIGH_GAIN": "high-shelf-gain",
    "HIGH_CUT": "high-cut",
    "LEVEL": "output-level",
}


def extract_two_value_list(
    resource_text: str, expected: tuple[str, str], label: str
) -> list[dict[str, Any]]:
    candidates = [
        [item.strip() for item in candidate.split(",")]
        for candidate in re.findall(r'\{\s*text:\s*"([^"]+)"\s*\}', resource_text)
    ]
    matches = [candidate for candidate in candidates if candidate == list(expected)]
    if len(matches) != 1:
        raise ExtractionError(
            f"expected one Tone Studio {label} list, found {len(matches)}"
        )
    return [
        {"value": value, "label": item}
        for value, item in enumerate(matches[0])
    ]


def extract_model_labels(model_text: str) -> dict[str, dict[int, str]]:
    # Tone Studio's compatibility model stores EQ1 inside the legacy Patch_0
    # block, while EQ2 has its own UserPatch%Eq(2) block.
    start_marker = "'UserPatch%Patch_0': ["
    end_marker = "'UserPatch%Eq(2)': ["
    try:
        section = model_text.split(start_marker, 1)[1].split(end_marker, 1)[0]
    except IndexError as exc:
        raise ExtractionError("cannot find Tone Studio's EQ1 compatibility model") from exc

    pattern = re.compile(
        r"name:'([^']*)'\s*,\s*converter:\s*new "
        r"SameValConverter\('PATCH%EQ_(PEQ|GE10)\(1\)',\s*(0x[0-9a-fA-F]+)\)"
    )
    result: dict[str, dict[int, str]] = {"PATCH_EQ_PEQ": {}, "PATCH_EQ_GE10": {}}
    for raw_label, raw_group, raw_offset in pattern.findall(section):
        group = f"PATCH_EQ_{raw_group}"
        offset = roland_offset(raw_offset)
        if offset in result[group]:
            raise ExtractionError(f"duplicate patch EQ {group} offset {raw_offset}")
        result[group][offset] = display_label(raw_label)
    if {group: len(labels) for group, labels in result.items()} != {
        "PATCH_EQ_PEQ": 11,
        "PATCH_EQ_GE10": 11,
    }:
        raise ExtractionError("Tone Studio patch EQ model is not 11 PEQ + 11 GE-10")
    return result


def group_entries(
    catalog: dict[str, Any], block: str
) -> dict[str, dict[str, Any]]:
    return {
        entry["parameter"]: entry
        for entry in catalog["entries"]
        if entry["block"] == block
    }


def control_family(
    position_values: list[dict[str, Any]], type_values: list[dict[str, Any]]
) -> dict[str, Any]:
    if type_values != [
        {"value": item["value"], "label": item["label"]}
        for item in ALGORITHMS
    ]:
        raise ExtractionError("Tone Studio patch EQ type order changed")
    return {
        "id": "patch-eq-controls",
        "label": "EQ1 / EQ2 controls",
        "parameterGroup": "PATCH_EQ_EACH",
        "blockTemplate": "PATCH%EQ_EACH({slot})",
        "slots": [1, 2],
        "selectorParameter": "PRMID_PATCH_EQ_EACH_TYPE",
        "sourceIds": [
            "tone-studio-address-map",
            "tone-studio-patch-eq-resources",
        ],
        "humanSemantics": "complete",
        "labelSource": "tone-studio-app-extracted",
        "algorithms": ALGORITHMS,
        "parameters": [
            {
                "id": "PRMID_PATCH_EQ_EACH_POSITION",
                "label": "Position",
                "role": "routing-position",
                "editorKind": "select",
                "minimum": 0,
                "maximum": 1,
                "summary": "Places this EQ at AMP IN or AMP OUT.",
                "enumValues": position_values,
                "display": {"primaryFormat": "label", "rawValueAvailable": True},
            },
            {
                "id": "PRMID_PATCH_EQ_EACH_SW",
                "label": "Active",
                "role": "stage-switch",
                "editorKind": "switch",
                "minimum": 0,
                "maximum": 1,
                "summary": "Enables this dedicated EQ stage.",
                "enumValues": [
                    {"value": 0, "label": "Off"},
                    {"value": 1, "label": "On"},
                ],
                "display": {"primaryFormat": "label", "rawValueAvailable": True},
            },
            {
                "id": "PRMID_PATCH_EQ_EACH_TYPE",
                "label": "Type",
                "role": "algorithm-selector",
                "editorKind": "select",
                "minimum": 0,
                "maximum": 1,
                "summary": "Chooses Parametric EQ or the GE-10 graphic EQ.",
                "display": {"primaryFormat": "label", "rawValueAvailable": True},
            },
        ],
    }


def detail_family(
    *,
    family_id: str,
    label: str,
    group: str,
    block_template: str,
    algorithm_id: str,
    entries: dict[str, dict[str, Any]],
    definitions: list[dict[str, Any]],
    labels: dict[int, str],
    peq_values: dict[str, list[dict[str, Any]]],
) -> dict[str, Any]:
    if len(entries) != 11 or len(definitions) != 11:
        raise ExtractionError(f"{group} no longer contains exactly 11 parameters")
    parameters: list[dict[str, Any]] = []
    for definition in definitions:
        parameter_id = definition["id"]
        entry = entries.get(parameter_id)
        if entry is None or definition["offset_int"] not in labels:
            raise ExtractionError(f"missing {group} evidence for {parameter_id}")
        suffix = parameter_id.rsplit("_", 2)[-1]
        for candidate in PEQ_ROLES:
            if parameter_id.endswith(candidate):
                suffix = candidate
                break
        enum_values = (
            peq_values[PEQ_ENUM_SUFFIXES[suffix]]
            if group == "PATCH_EQ_PEQ" and suffix in PEQ_ENUM_SUFFIXES
            else None
        )
        if enum_values is not None and {
            item["value"] for item in enum_values
        } != set(range(entry["minimum"], entry["maximum"] + 1)):
            raise ExtractionError(
                f"Tone Studio value list disagrees with {parameter_id} range"
            )
        is_level = parameter_id.endswith("LEVEL")
        role = (
            PEQ_ROLES[suffix]
            if group == "PATCH_EQ_PEQ"
            else "output-level" if is_level else "fixed-band-gain"
        )
        parameters.append({
            "id": parameter_id,
            "label": labels[definition["offset_int"]],
            "role": role,
            "editorKind": "select" if enum_values is not None else "range",
            "minimum": entry["minimum"],
            "maximum": entry["maximum"],
            "algorithmIds": [algorithm_id],
            **({"enumValues": enum_values} if enum_values is not None else {}),
            "display": {
                "primaryFormat": "label" if enum_values is not None else "signed-native",
                "unit": "" if enum_values is not None else "dB",
                "rawValueAvailable": True,
            },
        })
    if set(labels) != {item["offset_int"] for item in definitions}:
        raise ExtractionError(f"Tone Studio and schema {group} offsets differ")
    return {
        "id": family_id,
        "label": label,
        "parameterGroup": group,
        "blockTemplate": block_template,
        "selectorBlockTemplate": "PATCH%EQ_EACH({slot})",
        "selectorOverlay": False,
        "slots": [1, 2],
        "selectorParameter": "PRMID_PATCH_EQ_EACH_TYPE",
        "sourceIds": [
            "tone-studio-address-map",
            "tone-studio-patch-eq-resources",
            "tone-studio-patch-eq-model",
        ],
        "humanSemantics": "labels-and-gates-complete",
        "labelSource": "tone-studio-app-extracted",
        "algorithms": ALGORITHMS,
        "parameters": parameters,
    }


def build_families(
    schema: dict[str, Any], schema_hash: str, resource_text: str, model_text: str
) -> list[dict[str, Any]]:
    catalog = ParameterCatalog(schema, schema_hash).document()
    peq_values = extract_peq_value_lists(resource_text)
    position_values = extract_two_value_list(
        resource_text, ("AMP IN", "AMP OUT"), "patch EQ position"
    )
    type_values = extract_two_value_list(
        resource_text, ("PARAMETRIC EQ", "GE-10"), "patch EQ type"
    )
    labels = extract_model_labels(model_text)
    return [
        control_family(position_values, type_values),
        detail_family(
            family_id="patch-eq-parametric",
            label="EQ1 / EQ2 Parametric EQ",
            group="PATCH_EQ_PEQ",
            block_template="PATCH%EQ_PEQ({slot})",
            algorithm_id="parametric-eq",
            entries=group_entries(catalog, "PATCH%EQ_PEQ(1)"),
            definitions=schema["parameter_groups"]["PATCH_EQ_PEQ"]["parameters"],
            labels=labels["PATCH_EQ_PEQ"],
            peq_values=peq_values,
        ),
        detail_family(
            family_id="patch-eq-graphic",
            label="EQ1 / EQ2 GE-10",
            group="PATCH_EQ_GE10",
            block_template="PATCH%EQ_GE10({slot})",
            algorithm_id="graphic-eq",
            entries=group_entries(catalog, "PATCH%EQ_GE10(1)"),
            definitions=schema["parameter_groups"]["PATCH_EQ_GE10"]["parameters"],
            labels=labels["PATCH_EQ_GE10"],
            peq_values=peq_values,
        ),
    ]


def build_document(
    existing: dict[str, Any], schema_path: Path, html_root: Path
) -> dict[str, Any]:
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    schema_hash = sha256(schema_path)
    resource_path = html_root / "js/config/resource.js"
    model_path = html_root / "js/businesslogic/ktn/ktn_mk2_model.js"
    families = build_families(
        schema,
        schema_hash,
        resource_path.read_text(encoding="utf-8"),
        model_path.read_text(encoding="utf-8"),
    )

    document = json.loads(json.dumps(existing))
    if document.get("schemaSha256") != schema_hash:
        raise ExtractionError("semantic registry and schema hashes differ")
    new_sources = [
        source_descriptor(
            "tone-studio-patch-eq-resources",
            "BOSS TONE STUDIO for KATANA Gen 3/html/js/config/resource.js",
            "Patch EQ type, position, and Parametric EQ display lists",
            sha256(resource_path),
            [
                "type order and labels",
                "position labels",
                "Parametric EQ frequency, cut, and Q display values",
            ],
        ),
        source_descriptor(
            "tone-studio-patch-eq-model",
            "BOSS TONE STUDIO for KATANA Gen 3/html/js/businesslogic/ktn/ktn_mk2_model.js",
            "UserPatch%Eq(1) compatibility model",
            sha256(model_path),
            ["display labels", "cross-block parameter mapping", "detail offsets"],
        ),
    ]
    source_by_id = {item["id"]: item for item in new_sources}
    existing_source_ids = {item["id"] for item in document["sources"]}
    document["sources"] = [
        source_by_id.get(item["id"], item) for item in document["sources"]
    ] + [
        item for item in new_sources if item["id"] not in existing_source_ids
    ]
    family_by_id = {item["id"]: item for item in families}
    existing_family_ids = {item["id"] for item in document["families"]}
    document["families"] = [
        family_by_id.get(item["id"], item) for item in document["families"]
    ] + [
        item for item in families if item["id"] not in existing_family_ids
    ]
    return document


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--html-root", type=Path, default=DEFAULT_HTML_ROOT)
    parser.add_argument(
        "--schema", type=Path, default=ROOT / "schema" / "katana_gen3.json"
    )
    parser.add_argument(
        "--semantics",
        type=Path,
        default=ROOT / "semantics" / "katana_gen3_semantics.json",
    )
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()

    existing = json.loads(args.semantics.read_text(encoding="utf-8"))
    document = build_document(existing, args.schema, args.html_root)
    rendered = json.dumps(document, indent=2, ensure_ascii=False) + "\n"
    if args.check:
        if args.semantics.read_text(encoding="utf-8") != rendered:
            print("Patch EQ semantic registry is stale", file=sys.stderr)
            return 1
        print("Patch EQ semantic registry matches installed Tone Studio")
        return 0
    args.semantics.write_text(rendered, encoding="utf-8")
    print("extracted patch EQ: 2 controls + PEQ + GE-10 retained models")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
