#!/usr/bin/env python3
"""Extract a complete MOD/FX semantic family from installed Tone Studio.

The schema remains authoritative for wire layout and ranges.  Tone Studio's
resource table supplies selector order, while its compatibility model supplies
the displayed label for every FX-detail offset.  The explicit prefix table is
small, reviewable glue that assigns each stored detail value to its algorithm.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from service.catalog import ParameterCatalog  # noqa: E402


DEFAULT_HTML_ROOT = Path(
    "/Applications/BOSS/KATANA Gen 3/"
    "BOSS TONE STUDIO for KATANA Gen 3.app/Contents/Resources/html"
)

# Selector order is verified separately from this mapping.  Prefixes match the
# stable schema IDs and therefore fail closed if Roland adds or renames fields.
ALGORITHM_PREFIXES = [
    ("twah", "TWAH"),
    ("auto-wah", "AWAH"),
    ("pedal-wah", "PEDALWAH"),
    ("comp", "COMP"),
    ("limiter", "LIMITER"),
    ("graphic-eq", "GEQ"),
    ("parametric-eq", "PEQ"),
    ("guitar-sim", "GUITARSIM"),
    ("slow-gear", "SLOWGEAR"),
    ("wave-synth", "WAVESYNTH"),
    ("octave", "OCTAVE"),
    ("pitch-shifter", "PITCHSHIFT"),
    ("harmonist", "HARMONIST"),
    ("ac-processor", "ACPROCESS"),
    ("phaser", "PHASER"),
    ("flanger", "FLANGER"),
    ("tremolo", "TREMOLO"),
    ("rotary", "ROTARY"),
    ("uni-v", "UNIV"),
    ("slicer", "SLICER"),
    ("vibrato", "VIBRATO"),
    ("ring-mod", "RINGMOD"),
    ("humanizer", "HUMANIZER"),
    ("chorus", "2X2CHORUS"),
    ("ac-guitar-sim", "ACSIM"),
    ("phaser-90e", "EPHASER"),
    ("flanger-117e", "EFLANGER"),
    ("wah-95e", "EWAH"),
    ("dc-30", "DC30"),
    ("heavy-octave", "HEAVYOCTAVE"),
    ("pedal-bend", "BEND"),
]

LABEL_FIXES = {
    "DIRET MIX": "Direct Mix",
    "ECHO INTENSISTY": "Echo Intensity",
    "1OCT LEVEL": "1 Oct Level",
    "2OCT LEVEL": "2 Oct Level",
}

PEQ_VALUE_PARAMETERS = {
    "PEQ_LOW_CUT": "lowCut",
    "PEQ_LOWMID_FREQ": "frequency",
    "PEQ_LOWMID_Q": "q",
    "PEQ_HIGHMID_FREQ": "frequency",
    "PEQ_HIGHMID_Q": "q",
    "PEQ_HIGH_CUT": "highCut",
}


class ExtractionError(ValueError):
    """Raised when installed evidence no longer matches the known contract."""


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def roland_offset(value: str) -> int:
    """Interpret Tone Studio's packed address literal as base-128 bytes."""

    number = int(value, 16)
    octets = number.to_bytes(4, "big")
    if any(octet >= 0x80 for octet in octets):
        raise ExtractionError(f"non-7-bit Roland offset: {value}")
    result = 0
    for octet in octets:
        result = result * 0x80 + octet
    return result


def extract_algorithm_labels(resource_text: str) -> list[str]:
    candidates = re.findall(r'\{\s*text:\s*"([^"]+)"\s*\}', resource_text)
    for candidate in candidates:
        labels = [item.strip() for item in candidate.split(",")]
        if (
            len(labels) == len(ALGORITHM_PREFIXES)
            and labels[0] == "T.WAH"
            and labels[-1] == "PEDAL BEND"
        ):
            return labels
    raise ExtractionError("cannot find the 31-value MOD/FX resource list")


def resource_labels(candidate: str) -> list[str]:
    return [
        re.sub(r"\s+", " ", item.replace("<br>", " ")).strip()
        for item in candidate.split(",")
    ]


def extract_peq_value_lists(resource_text: str) -> dict[str, list[dict[str, Any]]]:
    """Extract the four discrete PEQ display tables used by Tone Studio."""

    candidates = [
        resource_labels(candidate)
        for candidate in re.findall(r'\{\s*text:\s*"([^"]+)"\s*\}', resource_text)
    ]

    expected = {
        "lowCut": (18, "FLAT", "20.0 Hz", "800 Hz"),
        "frequency": (28, "20.0 Hz", "25.0 Hz", "10.0 kHz"),
        "q": (6, "0.5", "1", "16"),
        "highCut": (15, "630 Hz", "800 Hz", "FLAT"),
    }
    matched: dict[str, list[str]] = {}
    for key, (length, first, second, last) in expected.items():
        options = [
            labels for labels in candidates
            if len(labels) == length
            and labels[0] == first
            and labels[1] == second
            and labels[-1] == last
        ]
        if len(options) != 1:
            raise ExtractionError(
                f"expected one Tone Studio PEQ {key} value list, found {len(options)}"
            )
        matched[key] = options[0]

    result: dict[str, list[dict[str, Any]]] = {}
    for key, labels in matched.items():
        values = []
        for value, label in enumerate(labels):
            item: dict[str, Any] = {"value": value, "label": label}
            if key == "q":
                item["canonicalValue"] = float(label)
            elif label != "FLAT":
                number, unit = label.split()
                frequency = float(number) * (1000 if unit == "kHz" else 1)
                item["canonicalValue"] = int(frequency)
            values.append(item)
        result[key] = values
    return result


def extract_offset_labels(model_text: str) -> dict[int, str]:
    start_marker = "'UserPatch%Fx(1)': ["
    end_marker = "'UserPatch%Fx(2)': ["
    try:
        section = model_text.split(start_marker, 1)[1].split(end_marker, 1)[0]
    except IndexError as exc:
        raise ExtractionError("cannot find Tone Studio's first MOD/FX model") from exc

    pattern = re.compile(
        r"name:'([^']*)'\s*,\s*converter:\s*new "
        r"CpyToAllColorConverter\(type_MOD_FX1,\s*(0x[0-9a-fA-F]+)\)"
    )
    result: dict[int, str] = {}
    for raw_label, raw_offset in pattern.findall(section):
        offset = roland_offset(raw_offset)
        if offset in result:
            raise ExtractionError(f"duplicate MOD/FX model offset: {raw_offset}")
        result[offset] = display_label(raw_label)
    if len(result) != 210:
        raise ExtractionError(
            f"expected 210 MOD/FX model labels, extracted {len(result)}"
        )
    return result


def display_label(raw_label: str) -> str:
    if raw_label in LABEL_FIXES:
        return LABEL_FIXES[raw_label]
    label = raw_label.strip().title()
    replacements = {
        "Hz": "Hz",
        "Khz": "kHz",
        "Ps1": "PS1",
        "Ps2": "PS2",
        "Hr1": "HR1",
        "Hr2": "HR2",
        "Dc-30": "DC-30",
        "Regen.": "Regen",
    }
    for old, new in replacements.items():
        label = label.replace(old, new)
    return label


def algorithm_for_parameter(parameter_id: str) -> str:
    matches = [
        algorithm_id
        for algorithm_id, prefix in ALGORITHM_PREFIXES
        if parameter_id.startswith(f"PRMID_PATCH_FX_DETAIL_{prefix}_")
    ]
    if len(matches) != 1:
        raise ExtractionError(
            f"parameter must match exactly one MOD/FX algorithm: {parameter_id}"
        )
    return matches[0]


def peq_enum_values(
    parameter_id: str, value_lists: dict[str, list[dict[str, Any]]]
) -> list[dict[str, Any]] | None:
    for suffix, list_id in PEQ_VALUE_PARAMETERS.items():
        if parameter_id.endswith(suffix):
            return value_lists[list_id]
    return None


def enum_is_complete(entry: dict[str, Any]) -> bool:
    values = {
        item.get("value")
        for item in entry.get("enumValues", [])
        if isinstance(item, dict)
    }
    return values == set(range(entry["minimum"], entry["maximum"] + 1))


def build_family(
    schema: dict[str, Any], schema_hash: str, resource_text: str, model_text: str
) -> dict[str, Any]:
    labels = extract_algorithm_labels(resource_text)
    peq_value_lists = extract_peq_value_lists(resource_text)
    offset_labels = extract_offset_labels(model_text)
    catalog = ParameterCatalog(schema, schema_hash).document()
    slot_one = {
        entry["parameter"]: entry
        for entry in catalog["entries"]
        if entry["block"] == "PATCH%FX_DETAIL(1)"
    }
    definitions = schema["parameter_groups"]["PATCH_FX_DETAIL"]["parameters"]
    if len(definitions) != 210 or len(slot_one) != 210:
        raise ExtractionError("schema no longer contains exactly 210 FX details")

    parameters: list[dict[str, Any]] = []
    algorithm_counts = {algorithm_id: 0 for algorithm_id, _ in ALGORITHM_PREFIXES}
    for definition in definitions:
        parameter_id = definition["id"]
        algorithm_id = algorithm_for_parameter(parameter_id)
        algorithm_counts[algorithm_id] += 1
        offset = definition["offset_int"]
        if offset not in offset_labels:
            raise ExtractionError(f"missing Tone Studio label at offset {offset}")
        entry = slot_one[parameter_id]
        enum_values = peq_enum_values(parameter_id, peq_value_lists)
        if enum_values is not None:
            expected_values = set(range(entry["minimum"], entry["maximum"] + 1))
            if {item["value"] for item in enum_values} != expected_values:
                raise ExtractionError(
                    f"Tone Studio value list disagrees with {parameter_id} range"
                )
        parameters.append({
            "id": parameter_id,
            "label": offset_labels[offset],
            "editorKind": (
                "select" if enum_values is not None or enum_is_complete(entry)
                else "range"
            ),
            "minimum": entry["minimum"],
            "maximum": entry["maximum"],
            "algorithmIds": [algorithm_id],
            **({"enumValues": enum_values} if enum_values is not None else {}),
            "display": {
                "primaryFormat": (
                    "label" if enum_values is not None or enum_is_complete(entry)
                    else "native"
                ),
                "rawValueAvailable": True,
            },
        })
    if not all(algorithm_counts.values()):
        raise ExtractionError(f"an algorithm has no detail values: {algorithm_counts}")
    if set(offset_labels) != {item["offset_int"] for item in definitions}:
        raise ExtractionError("Tone Studio and schema MOD/FX offsets differ")

    algorithms = [
        {"value": value, "id": algorithm_id, "label": labels[value]}
        for value, (algorithm_id, _) in enumerate(ALGORITHM_PREFIXES)
    ]
    return {
        "id": "mod-fx",
        "label": "MOD / FX",
        "parameterGroup": "PATCH_FX_DETAIL",
        "blockTemplate": "PATCH%FX_DETAIL({slot})",
        "selectorBlockTemplate": "PATCH%FX({slot})",
        "slots": [1, 2, 3, 4, 5, 6],
        "selectorParameter": "PRMID_PATCH_FX_TYPE",
        "selectorEditor": {
            "label": "Type",
            "role": "algorithm-selector",
            "editorKind": "select",
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        },
        "sourceIds": [
            "tone-studio-address-map",
            "tone-studio-resource-fx-order",
            "tone-studio-fx-model-labels",
        ],
        "humanSemantics": "labels-and-gates-complete",
        "labelSource": "tone-studio-app-extracted",
        "algorithms": algorithms,
        "parameters": parameters,
    }


def source_descriptor(
    source_id: str, artifact: str, location: str, digest: str, supports: list[str]
) -> dict[str, Any]:
    return {
        "id": source_id,
        "kind": "APP-EXTRACTED",
        "artifact": artifact,
        "location": location,
        "sha256": digest,
        "supports": supports,
    }


def build_document(
    existing: dict[str, Any], schema_path: Path, html_root: Path
) -> dict[str, Any]:
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    schema_hash = sha256(schema_path)
    resource_path = html_root / "js/config/resource.js"
    model_path = html_root / "js/businesslogic/ktn/ktn_mk2_model.js"
    resource_text = resource_path.read_text(encoding="utf-8")
    model_text = model_path.read_text(encoding="utf-8")
    family = build_family(schema, schema_hash, resource_text, model_text)

    document = json.loads(json.dumps(existing))
    if document.get("schemaSha256") != schema_hash:
        raise ExtractionError("semantic registry and schema hashes differ")
    new_sources = [
        source_descriptor(
            "tone-studio-resource-fx-order",
            "BOSS TONE STUDIO for KATANA Gen 3/html/js/config/resource.js",
            "MOD/FX resource list",
            sha256(resource_path),
            [
                "selector value order",
                "algorithm labels",
                "Parametric EQ frequency, cut, and Q display values",
            ],
        ),
        source_descriptor(
            "tone-studio-fx-model-labels",
            "BOSS TONE STUDIO for KATANA Gen 3/html/js/businesslogic/ktn/ktn_mk2_model.js",
            "UserPatch%Fx(1) compatibility model",
            sha256(model_path),
            ["display labels", "detail offsets"],
        ),
    ]
    source_by_id = {item["id"]: item for item in new_sources}
    existing_source_ids = {item["id"] for item in document["sources"]}
    document["sources"] = [
        source_by_id.get(item["id"], item) for item in document["sources"]
    ] + [
        item for item in new_sources if item["id"] not in existing_source_ids
    ]
    replaced_family = False
    updated_families = []
    for item in document["families"]:
        if item["id"] == "mod-fx":
            updated_families.append(family)
            replaced_family = True
        else:
            updated_families.append(item)
    if not replaced_family:
        updated_families.append(family)
    document["families"] = updated_families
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
            print("MOD/FX semantic registry is stale", file=sys.stderr)
            return 1
        print("MOD/FX semantic registry matches installed Tone Studio")
        return 0
    args.semantics.write_text(rendered, encoding="utf-8")
    print("extracted MOD/FX: 31 algorithms, 210 details, 6 retained slots")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
