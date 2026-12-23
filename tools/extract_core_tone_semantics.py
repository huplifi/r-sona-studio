#!/usr/bin/env python3
"""Extract Amp, shared effect-switch, and active-color semantics."""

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
    sha256,
    source_descriptor,
)
from extract_time_effect_semantics import resource_list  # noqa: E402


AMP_IDS = ["acoustic", "clean", "pushed", "crunch", "lead", "brown"]
AMP_LABELS = ["Acoustic", "Clean", "Pushed", "Crunch", "Lead", "Brown"]

AMP_PARAMETERS = {
    "PRMID_PATCH_AMP_GAIN": ("Gain", "preamp-gain", "Sets preamp drive."),
    "PRMID_PATCH_AMP_VOLUME": ("Volume", "tone-volume", "Sets stored tone volume before downstream effects."),
    "PRMID_PATCH_AMP_BASS": ("Bass", "tone-stack-bass", "Sets the amplifier tone-stack bass response."),
    "PRMID_PATCH_AMP_MIDDLE": ("Middle", "tone-stack-middle", "Sets the amplifier tone-stack midrange response."),
    "PRMID_PATCH_AMP_TREBLE": ("Treble", "tone-stack-treble", "Sets the amplifier tone-stack treble response."),
    "PRMID_PATCH_AMP_PRESENCE": ("Presence", "presence", "Sets upper-frequency power-amp character."),
    "PRMID_PATCH_AMP_POWERAMP_VARIATION": ("Power Amp Variation", "power-amp-variation", "Enables the stored power-amp variation."),
    "PRMID_PATCH_AMP_TYPE": ("Amp Type", "algorithm-selector", "Chooses the amplifier model."),
    "PRMID_PATCH_AMP_RESONANCE": ("Resonance", "resonance", "Sets low-frequency power-amp character."),
    "PRMID_PATCH_AMP_PREAMP_VARIATION": ("Variation", "preamp-variation", "Enables the selected amp type's Variation voice."),
}


def entries_for_group(catalog: dict[str, Any], group: str) -> dict[str, dict[str, Any]]:
    return {
        entry["parameter"]: entry
        for entry in catalog["entries"]
        if entry["parameterGroup"] == group
    }


def amp_order(controller_text: str) -> list[dict[str, Any]]:
    try:
        section = controller_text.split("var panelAmpTypeInfo = [", 1)[1].split("];", 1)[0]
    except IndexError as exc:
        raise ExtractionError("cannot find Tone Studio panel Amp Type order") from exc
    ids = re.findall(r"amp-type-([a-z0-9]+)-indicator", section)
    if ids != AMP_IDS:
        raise ExtractionError(f"Tone Studio Amp Type order changed: {ids}")
    return [
        {"value": value, "id": amp_id, "label": AMP_LABELS[value]}
        for value, amp_id in enumerate(ids)
    ]


def flat_family(
    family_id: str, label: str, group: str, block: str,
    entries: dict[str, dict[str, Any]], specs: list[dict[str, Any]],
) -> dict[str, Any]:
    if set(entries) != {spec["id"] for spec in specs}:
        raise ExtractionError(f"{family_id} schema changed")
    return {
        "id": family_id, "kind": "flat", "label": label,
        "parameterGroup": group, "blockTemplate": block, "slots": [0],
        "sourceIds": ["tone-studio-address-map", "tone-studio-core-controller"],
        "humanSemantics": "complete", "labelSource": "tone-studio-app-extracted",
        "parameters": specs,
    }


def build_families(
    schema: dict[str, Any], schema_hash: str, resource_text: str, controller_text: str
) -> list[dict[str, Any]]:
    catalog = ParameterCatalog(schema, schema_hash).document()
    algorithms = amp_order(controller_text)
    on_off = resource_list(resource_text, ["OFF", "ON"], "off/on")
    amp_entries = entries_for_group(catalog, "PATCH_AMP")
    if set(amp_entries) != set(AMP_PARAMETERS):
        raise ExtractionError("Amp schema changed")
    amp_parameters: list[dict[str, Any]] = []
    for parameter_id, (label, role, summary) in AMP_PARAMETERS.items():
        entry = amp_entries[parameter_id]
        is_selector = parameter_id == "PRMID_PATCH_AMP_TYPE"
        is_switch = parameter_id.endswith("VARIATION")
        amp_parameters.append({
            "id": parameter_id, "label": label, "role": role,
            "editorKind": "select" if is_selector else "switch" if is_switch else "range",
            "minimum": entry["minimum"], "maximum": entry["maximum"],
            **({"enumValues": on_off} if is_switch else {}),
            "summary": summary,
            "display": {
                "primaryFormat": "label" if is_selector or is_switch else "native",
                "rawValueAvailable": True,
            },
        })
    amp = {
        "id": "amp", "label": "Amplifier", "parameterGroup": "PATCH_AMP",
        "blockTemplate": "PATCH%AMP", "slots": [0],
        "selectorParameter": "PRMID_PATCH_AMP_TYPE",
        "sourceIds": ["tone-studio-address-map", "tone-studio-core-controller"],
        "humanSemantics": "complete", "labelSource": "tone-studio-app-extracted",
        "algorithms": algorithms, "parameters": amp_parameters,
    }

    switch_labels = ["Booster", "Mod", "FX", "Delay 1", "Delay 2", "Reverb"]
    switch_entries = entries_for_group(catalog, "PATCH_SW")
    switch_specs = []
    for definition, label in zip(schema["parameter_groups"]["PATCH_SW"]["parameters"], switch_labels, strict=True):
        entry = switch_entries[definition["id"]]
        switch_specs.append({
            "id": definition["id"], "label": f"{label} Active", "role": "stage-switch",
            "editorKind": "switch", "minimum": entry["minimum"], "maximum": entry["maximum"],
            "enumValues": on_off, "summary": f"Enables the {label} stage.",
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        })

    colors = [
        {"value": 0, "label": "Green", "id": "green"},
        {"value": 1, "label": "Red", "id": "red"},
        {"value": 2, "label": "Orange", "id": "orange"},
    ]
    color_labels = ["Booster", "Mod", "FX", "Delay", "Reverb"]
    color_entries = entries_for_group(catalog, "PATCH_COLOR")
    color_specs = []
    for definition, label in zip(schema["parameter_groups"]["PATCH_COLOR"]["parameters"], color_labels, strict=True):
        entry = color_entries[definition["id"]]
        color_specs.append({
            "id": definition["id"], "label": f"{label} Color", "role": "active-retained-slot",
            "editorKind": "select", "minimum": entry["minimum"], "maximum": entry["maximum"],
            "enumValues": colors, "summary": f"Chooses the active retained {label} color slot.",
            "display": {"primaryFormat": "label", "rawValueAvailable": True},
        })
    return [
        amp,
        flat_family("shared-effect-switches", "Shared effect switches", "PATCH_SW", "PATCH%SW", switch_entries, switch_specs),
        flat_family("active-effect-colors", "Active effect colors", "PATCH_COLOR", "PATCH%COLOR", color_entries, color_specs),
    ]


def build_document(existing: dict[str, Any], schema_path: Path, html_root: Path) -> dict[str, Any]:
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    schema_hash = sha256(schema_path)
    resource_path = html_root / "js/config/resource.js"
    controller_path = html_root / "js/businesslogic/bts/effect_controller.js"
    families = build_families(
        schema, schema_hash, resource_path.read_text(encoding="utf-8"),
        controller_path.read_text(encoding="utf-8"),
    )
    document = json.loads(json.dumps(existing))
    if document.get("schemaSha256") != schema_hash:
        raise ExtractionError("semantic registry and schema hashes differ")
    source = source_descriptor(
        "tone-studio-core-controller",
        "BOSS TONE STUDIO for KATANA Gen 3/html/js/businesslogic/bts/effect_controller.js",
        "Panel Amp Type order and retained effect color controls", sha256(controller_path),
        ["six-value Amp Type order", "shared effect switches", "retained color selectors"],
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
            print("Core tone semantic registry is stale", file=sys.stderr)
            return 1
        print("Core tone semantic registry matches installed Tone Studio")
        return 0
    args.semantics.write_text(rendered, encoding="utf-8")
    print("extracted core tone: 10 Amp + 6 switches + 5 color controls")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
