#!/usr/bin/env python3
"""Extract complete Delay/Delay 2 and Reverb editor semantics.

The address-map schema owns the wire contract.  Installed Tone Studio supplies
the user-facing algorithm order, discrete frequency values, and compatibility
model labels.  A small explicit applicability table captures which retained
values Tone Studio exposes for Pan, Modulate, SDE-3000, and Spring.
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
    extract_peq_value_lists,
    roland_offset,
    sha256,
    source_descriptor,
)


DELAY_ALGORITHM_IDS = [
    "digital", "pan", "stereo", "analog", "tape-echo", "reverse",
    "modulate", "sde-3000",
]
REVERB_ALGORITHM_IDS = ["plate", "room", "hall", "spring", "modulate"]

DELAY_ROLES = {
    "TYPE": "algorithm-selector",
    "TIME": "delay-time",
    "FEEDBACK": "feedback",
    "HIGH_CUT": "high-cut",
    "EFFECT_LEVEL": "effect-level",
    "DIRECT_LEVEL": "direct-mix",
    "TAP_TIME": "pan-tap-time",
    "MOD_RATE": "modulation-rate",
    "MOD_DEPTH": "modulation-depth",
    "LPF": "sde-range",
    "FILTER": "sde-filter",
    "FEEDBACK_PHASE": "feedback-phase",
    "DELAY_PHASE": "delay-phase",
    "MOD_SW": "modulation-switch",
}
REVERB_ROLES = {
    "TYPE": "algorithm-selector",
    "LAYER_MODE": "delay-reverb-layer-mode",
    "TIME": "reverb-time",
    "PRE_DELAY": "pre-delay",
    "LOW_CUT": "low-cut",
    "HIGH_CUT": "high-cut",
    "DENSITY": "density",
    "EFFECT_LEVEL": "effect-level",
    "DIRECT_LEVEL": "direct-mix",
    "SPRING_COLOR": "spring-color",
}

DELAY_SUMMARIES = {
    "TYPE": "Chooses the delay algorithm retained in this color slot.",
    "TIME": "Sets the time between the dry signal and each repeat.",
    "FEEDBACK": "Sets how much delayed signal returns to the delay input.",
    "HIGH_CUT": "Darkens repeats above the selected frequency.",
    "EFFECT_LEVEL": "Sets the delayed-signal level.",
    "DIRECT_LEVEL": "Sets the dry-signal level through the delay block.",
    "TAP_TIME": "Sets the Pan delay right-channel time relative to the left.",
    "MOD_RATE": "Sets delay-modulation speed.",
    "MOD_DEPTH": "Sets delay-modulation depth.",
    "LPF": "Selects the SDE-3000 frequency range.",
    "FILTER": "Enables the SDE-3000 filter.",
    "FEEDBACK_PHASE": "Selects normal or inverted SDE-3000 feedback phase.",
    "DELAY_PHASE": "Selects normal or inverted SDE-3000 delay phase.",
    "MOD_SW": "Enables SDE-3000 modulation.",
}
REVERB_SUMMARIES = {
    "TYPE": "Chooses the reverb algorithm retained in this color slot.",
    "LAYER_MODE": "Chooses Delay, Delay plus Reverb, or Reverb for this color.",
    "TIME": "Sets reverb decay time from 0.1 to 10.0 seconds.",
    "PRE_DELAY": "Sets the gap before the reverberant field begins.",
    "LOW_CUT": "Removes reverb energy below the selected frequency.",
    "HIGH_CUT": "Removes reverb energy above the selected frequency.",
    "DENSITY": "Sets how closely packed the reflections are.",
    "EFFECT_LEVEL": "Sets the reverberant-signal level.",
    "DIRECT_LEVEL": "Sets the dry-signal level through the reverb block.",
    "SPRING_COLOR": "Shapes the Spring algorithm character.",
}


def resource_list(resource_text: str, expected: list[str], label: str) -> list[dict[str, Any]]:
    candidates = [
        [re.sub(r"\s+", " ", item.replace("<br>", " ")).strip()
         for item in candidate.split(",")]
        for candidate in re.findall(r'\{\s*text:\s*"([^"]+)"\s*\}', resource_text)
    ]
    matches = [candidate for candidate in candidates if candidate == expected]
    if len(matches) != 1:
        raise ExtractionError(f"expected one Tone Studio {label} list, found {len(matches)}")
    return [{"value": value, "label": item} for value, item in enumerate(matches[0])]


def model_labels(model_text: str, start: str, end: str, converter: str) -> dict[int, str]:
    try:
        section = model_text.split(start, 1)[1].split(end, 1)[0]
    except IndexError as exc:
        raise ExtractionError(f"cannot find Tone Studio model section {start}") from exc
    pattern = re.compile(
        rf"name:'([^']*)'\s*,\s*converter:\s*new {converter}\([^,]+,\s*(0x[0-9a-fA-F]+)\)"
    )
    return {roland_offset(offset): label.strip().title() for label, offset in pattern.findall(section)}


def entries_for_block(catalog: dict[str, Any], block: str) -> dict[str, dict[str, Any]]:
    return {entry["parameter"]: entry for entry in catalog["entries"] if entry["block"] == block}


def suffix(parameter_id: str, prefix: str) -> str:
    if not parameter_id.startswith(prefix):
        raise ExtractionError(f"unexpected parameter id {parameter_id}")
    return parameter_id[len(prefix):]


def display_for(role: str, enum_values: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    display: dict[str, Any] = {
        "primaryFormat": "label" if enum_values else "native",
        "rawValueAvailable": True,
    }
    if role in {"delay-time", "pre-delay"}:
        display["unit"] = "ms"
    elif role == "pan-tap-time":
        display["unit"] = "%"
    elif role == "reverb-time":
        display.update({"primaryFormat": "scaled-decimal", "unit": "s", "scale": 0.1, "decimals": 1})
    return display


def build_family(
    *, family_id: str, label: str, group: str, block_template: str, slots: list[int],
    algorithm_ids: list[str], algorithm_values: list[dict[str, Any]],
    definitions: list[dict[str, Any]], entries: dict[str, dict[str, Any]],
    model_offset_labels: dict[int, str], roles: dict[str, str], summaries: dict[str, str],
    enums: dict[str, list[dict[str, Any]]], gates: dict[str, list[str]],
) -> dict[str, Any]:
    algorithms = [
        {"value": value["value"], "id": algorithm_ids[value["value"]], "label": value["label"]}
        for value in algorithm_values
    ]
    if len(algorithms) != len(algorithm_ids):
        raise ExtractionError(f"{family_id} algorithm list changed")
    prefix = f"PRMID_{group}_"
    parameters: list[dict[str, Any]] = []
    for definition in definitions:
        parameter_id = definition["id"]
        name = suffix(parameter_id, prefix)
        entry = entries.get(parameter_id)
        if entry is None or name not in roles:
            raise ExtractionError(f"missing {family_id} evidence for {parameter_id}")
        enum_values = enums.get(name)
        if enum_values is not None and {item["value"] for item in enum_values} != set(
            range(entry["minimum"], entry["maximum"] + 1)
        ):
            raise ExtractionError(f"Tone Studio values disagree with {parameter_id}")
        label_text = "Type" if name == "TYPE" else model_offset_labels.get(definition["offset_int"])
        if label_text is None:
            label_text = name.replace("_", " ").title()
        parameters.append({
            "id": parameter_id,
            "label": label_text,
            "role": roles[name],
            "editorKind": "select" if enum_values else "range",
            "minimum": entry["minimum"],
            "maximum": entry["maximum"],
            "summary": summaries[name],
            **({"enumValues": enum_values} if enum_values else {}),
            **({"algorithmIds": gates[name]} if name in gates else {}),
            "display": display_for(roles[name], enum_values),
        })
    return {
        "id": family_id,
        "label": label,
        "parameterGroup": group,
        "blockTemplate": block_template,
        "slots": slots,
        "selectorParameter": f"PRMID_{group}_TYPE",
        "sourceIds": ["tone-studio-address-map", "tone-studio-time-effect-resources", "tone-studio-time-effect-model"],
        "humanSemantics": "labels-and-gates-complete",
        "labelSource": "tone-studio-app-extracted",
        "algorithms": algorithms,
        "parameters": parameters,
    }


def build_families(schema: dict[str, Any], schema_hash: str, resource_text: str, model_text: str) -> list[dict[str, Any]]:
    catalog = ParameterCatalog(schema, schema_hash).document()
    values = extract_peq_value_lists(resource_text)
    on_off = resource_list(resource_text, ["OFF", "ON"], "off/on")
    normal_inverse = resource_list(resource_text, ["NORMAL", "INVERSE"], "phase")
    delay_algorithms = resource_list(
        resource_text,
        ["DIGITAL", "PAN", "STEREO", "ANALOG", "TAPE ECHO", "REVERSE", "MODULATE", "SDE-3000"],
        "delay algorithm",
    )
    reverb_algorithms = resource_list(
        resource_text, ["PLATE", "ROOM", "HALL", "SPRING", "MODULATE"], "reverb algorithm"
    )
    delay_labels = model_labels(
        model_text, "'UserPatch%Delay(1)': [", "'UserPatch%Delay(2)': [", "CpyToAllColorConverter"
    )
    reverb_labels = model_labels(
        model_text, "'UserPatch%Patch_1': [", "'UserPatch%Eq(1)': [", "CpyToAllColorConverter"
    )
    return [
        build_family(
            family_id="delay", label="Delay 1 / Delay 2", group="PATCH_DELAY",
            block_template="PATCH%DELAY({slot})", slots=[1, 2, 3, 4, 5, 6],
            algorithm_ids=DELAY_ALGORITHM_IDS, algorithm_values=delay_algorithms,
            definitions=schema["parameter_groups"]["PATCH_DELAY"]["parameters"],
            entries=entries_for_block(catalog, "PATCH%DELAY(1)"), model_offset_labels=delay_labels,
            roles=DELAY_ROLES, summaries=DELAY_SUMMARIES,
            enums={
                "TYPE": delay_algorithms, "HIGH_CUT": values["highCut"],
                "LPF": resource_list(resource_text, ["8kHz", "17kHz"], "SDE range"),
                "FILTER": on_off, "FEEDBACK_PHASE": normal_inverse,
                "DELAY_PHASE": normal_inverse, "MOD_SW": on_off,
            },
            gates={
                "TAP_TIME": ["pan"],
                "MOD_RATE": ["modulate", "sde-3000"],
                "MOD_DEPTH": ["modulate", "sde-3000"],
                "LPF": ["sde-3000"], "FILTER": ["sde-3000"],
                "FEEDBACK_PHASE": ["sde-3000"], "DELAY_PHASE": ["sde-3000"],
                "MOD_SW": ["sde-3000"],
            },
        ),
        build_family(
            family_id="reverb", label="Reverb", group="PATCH_REVERB",
            block_template="PATCH%REVERB({slot})", slots=[1, 2, 3],
            algorithm_ids=REVERB_ALGORITHM_IDS, algorithm_values=reverb_algorithms,
            definitions=schema["parameter_groups"]["PATCH_REVERB"]["parameters"],
            entries=entries_for_block(catalog, "PATCH%REVERB(1)"), model_offset_labels=reverb_labels,
            roles=REVERB_ROLES, summaries=REVERB_SUMMARIES,
            enums={
                "TYPE": reverb_algorithms,
                "LAYER_MODE": resource_list(resource_text, ["DELAY", "DLY+REV", "REVERB"], "layer mode"),
                "LOW_CUT": values["lowCut"], "HIGH_CUT": values["highCut"],
            },
            gates={"SPRING_COLOR": ["spring"]},
        ),
    ]


def build_document(existing: dict[str, Any], schema_path: Path, html_root: Path) -> dict[str, Any]:
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    schema_hash = sha256(schema_path)
    resource_path = html_root / "js/config/resource.js"
    model_path = html_root / "js/businesslogic/ktn/ktn_mk2_model.js"
    families = build_families(
        schema, schema_hash, resource_path.read_text(encoding="utf-8"), model_path.read_text(encoding="utf-8")
    )
    document = json.loads(json.dumps(existing))
    if document.get("schemaSha256") != schema_hash:
        raise ExtractionError("semantic registry and schema hashes differ")
    sources = [
        source_descriptor(
            "tone-studio-time-effect-resources",
            "BOSS TONE STUDIO for KATANA Gen 3/html/js/config/resource.js",
            "Delay, Reverb, and discrete-value resource lists", sha256(resource_path),
            ["algorithm order", "frequency labels", "phase and mode labels"],
        ),
        source_descriptor(
            "tone-studio-time-effect-model",
            "BOSS TONE STUDIO for KATANA Gen 3/html/js/businesslogic/ktn/ktn_mk2_model.js",
            "UserPatch Delay and Reverb compatibility models", sha256(model_path),
            ["display labels", "detail offsets", "retained-slot mapping"],
        ),
    ]
    by_source = {item["id"]: item for item in sources}
    present_sources = {item["id"] for item in document["sources"]}
    document["sources"] = [by_source.get(item["id"], item) for item in document["sources"]] + [
        item for item in sources if item["id"] not in present_sources
    ]
    by_family = {item["id"]: item for item in families}
    present_families = {item["id"] for item in document["families"]}
    document["families"] = [by_family.get(item["id"], item) for item in document["families"]] + [
        item for item in families if item["id"] not in present_families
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
            print("Delay/Reverb semantic registry is stale", file=sys.stderr)
            return 1
        print("Delay/Reverb semantic registry matches installed Tone Studio")
        return 0
    args.semantics.write_text(rendered, encoding="utf-8")
    print("extracted Delay/Reverb: 8 + 5 algorithms, 84 + 30 retained controls")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
