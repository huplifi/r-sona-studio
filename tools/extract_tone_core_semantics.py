#!/usr/bin/env python3
"""Extract tone identity, routing, and read-only panel-knob semantics."""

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
    sha256,
    source_descriptor,
)
from extract_time_effect_semantics import resource_list  # noqa: E402
from preset_tool import CHAIN_BASE_PATTERNS  # noqa: E402


CHAIN_STAGE_LABELS = {
    "BOOSTER": "Booster",
    "AMP": "Amp",
    "MOD": "MOD",
    "FX": "FX",
    "FV": "FV",
    "DELAY1": "Delay 1",
    "DELAY2": "Delay 2",
    "REVERB": "Reverb",
}


def extract_chain_patterns(chain_text: str) -> list[list[str]]:
    """Read the nine base sequences from Tone Studio's first chain-flow case."""

    try:
        section = chain_text.split("{ pdlVal: 0, srVal: 0, list:", 1)[1].split(
            "{ pdlVal: 0, srVal: 1, list:", 1
        )[0]
    except IndexError as exc:
        raise ExtractionError("cannot find Tone Studio base chain-flow table") from exc

    token_map = {
        "bst": "BOOSTER",
        "amp": "AMP",
        "mod": "MOD",
        "fx": "FX",
        "fv": "FV",
        "dly1": "DELAY1",
        "dly2": "DELAY2",
        "rev": "REVERB",
    }
    patterns: list[list[str]] = []
    for row in re.findall(r"\[([^\[\]]+)\]", section):
        tokens = re.findall(r"'([^']+)'", row)
        if not tokens:
            continue
        try:
            patterns.append([
                token_map[token] for token in tokens
                if token not in {"pdl", "sr"}
            ])
        except KeyError as exc:
            raise ExtractionError(f"unknown Tone Studio chain token: {exc.args[0]}") from exc
    if patterns != CHAIN_BASE_PATTERNS:
        raise ExtractionError("Tone Studio base chain patterns changed")
    return patterns


def validate_model_mappings(model_text: str) -> None:
    expected = {
        "PATCH NAME": ("PATCH%COM", "0x00"),
        "CHAIN": ("PATCH%OTHER", "0x00"),
        "CABINET RESONANCE": ("PATCH%OTHER", "0x01"),
        "MASTER KEY": ("PATCH%OTHER", "0x02"),
        "BOOSTER": ("PATCH%PATCH_KNOB_READONLY", "0x00"),
        "MOD": ("PATCH%PATCH_KNOB_READONLY", "0x01"),
        "FX": ("PATCH%PATCH_KNOB_READONLY", "0x02"),
        "DELAY": ("PATCH%PATCH_KNOB_READONLY", "0x03"),
        "REVERB": ("PATCH%PATCH_KNOB_READONLY", "0x04"),
    }
    for name, (block, offset) in expected.items():
        pattern = re.compile(
            rf"name:'{re.escape(name)}'\s*,\s*converter:\s*new\s+"
            rf"(?:SameValConverter|CpyToAllColorConverter)\('{re.escape(block)}',\s*{offset}\)"
        )
        if not pattern.search(model_text):
            raise ExtractionError(f"Tone Studio model mapping changed for {name}")


def validate_ui_bindings(item_document: dict[str, Any]) -> None:
    expected = {
        "patch_other_chain_switcher": ("PATCH%OTHER%0", 0),
        "panel-cab-resonance-select-box": ("PATCH%OTHER%1", 0),
        "modfx-harmonist-master-key-dial": ("PATCH%OTHER%2", 0),
        "panel-booster-watcher": ("PATCH%PATCH_KNOB_READONLY%0", 1),
        "panel-mod-watcher": ("PATCH%PATCH_KNOB_READONLY%1", 1),
        "panel-fx-watcher": ("PATCH%PATCH_KNOB_READONLY%2", 1),
        "panel-delay-watcher": ("PATCH%PATCH_KNOB_READONLY%3", 1),
        "panel-reverb-watcher": ("PATCH%PATCH_KNOB_READONLY%4", 1),
    }
    for item_id, (pid, value_offset) in expected.items():
        item = item_document.get(item_id)
        if (
            not isinstance(item, dict)
            or item.get("pid") != pid
            or item.get("vofs") != value_offset
        ):
            raise ExtractionError(f"Tone Studio UI binding changed for {item_id}")


def enum_spec(
    parameter_id: str,
    label: str,
    minimum: int,
    maximum: int,
    enum_values: list[dict[str, Any]],
    role: str,
    summary: str,
) -> dict[str, Any]:
    return {
        "id": parameter_id,
        "label": label,
        "role": role,
        "editorKind": "select",
        "minimum": minimum,
        "maximum": maximum,
        "enumValues": enum_values,
        "summary": summary,
        "display": {"primaryFormat": "label", "rawValueAvailable": True},
    }


def build_families(
    schema: dict[str, Any],
    schema_hash: str,
    resource_text: str,
    chain_text: str,
    model_text: str,
    item_document: dict[str, Any],
) -> list[dict[str, Any]]:
    catalog = ParameterCatalog(schema, schema_hash).document()
    validate_model_mappings(model_text)
    validate_ui_bindings(item_document)
    patterns = extract_chain_patterns(chain_text)

    cabinet_resonance = resource_list(
        resource_text, ["VINTAGE", "MODERN", "DEEP"], "cabinet resonance"
    )
    master_keys = resource_list(
        resource_text,
        [
            "C (Am)", "Db (Bbm)", "D (Bm)", "Eb (Cm)", "E (C#m)",
            "F (Dm)", "F# (D#m)", "G (Em)", "Ab (Fm)", "A (F#m)",
            "Bb (Gm)", "B (G#m)",
        ],
        "master key",
    )
    chain_values = [
        {
            "value": value,
            "label": " → ".join(CHAIN_STAGE_LABELS[stage] for stage in pattern),
            "stages": pattern,
        }
        for value, pattern in enumerate(patterns)
    ]

    tone_identity = [
        {
            "id": "PRMID_PATCH_COM_NAME",
            "label": "Tone Name",
            "role": "tone-name",
            "editorKind": "text",
            "minimum": 32,
            "maximum": 125,
            "summary": "Names the tone using a 16-byte printable ASCII field.",
            "display": {
                "primaryFormat": "text",
                "maxCharacters": 16,
                "padding": "space-right",
                "rawValueAvailable": True,
            },
        }
    ]
    routing = [
        enum_spec(
            "PRMID_PATCH_OTHER_CHAIN", "Base Chain", 0, 8, chain_values,
            "chain-pattern",
            "Chooses the base order of Booster, Amp, MOD, FX, FV, Delay 1, "
            "Delay 2, and Reverb; Pedal FX, Send/Return, EQ1, and EQ2 use "
            "independent position controls.",
        ),
        enum_spec(
            "PRMID_PATCH_OTHER_CABINET_RESONANCE", "Cabinet Resonance", 0, 2,
            cabinet_resonance, "cabinet-resonance",
            "Chooses Vintage, Modern, or Deep cabinet resonance.",
        ),
        enum_spec(
            "PRMID_PATCH_OTHER_MASTER_KEY", "Master Key", 0, 11,
            master_keys, "musical-key",
            "Sets the shared musical key used by pitch-aware effects such as Harmonist.",
        ),
    ]
    knob_mirrors = [
        {
            "id": f"PRMID_PATCH_PATCH_KNOB_READONLY_{name}_KNOB",
            "label": f"{label} Knob",
            "role": "panel-knob-mirror",
            "editorKind": "range",
            "minimum": -1,
            "maximum": 100,
            "summary": (
                f"Reports the current physical {label} effect-level knob "
                "position; OFF is stored as -1."
            ),
            "display": {
                "primaryFormat": "off-or-native",
                "offValue": -1,
                "offLabel": "Off",
                "rawValueAvailable": True,
            },
        }
        for name, label in (
            ("BOOSTER", "Booster"),
            ("MOD", "MOD"),
            ("FX", "FX"),
            ("DELAY", "Delay"),
            ("REVERB", "Reverb"),
        )
    ]

    validate_specs(
        "tone-identity", entries_for_group(catalog, "PATCH_COM"), tone_identity
    )
    validate_specs(
        "patch-routing-core", entries_for_group(catalog, "PATCH_OTHER"), routing
    )
    validate_specs(
        "panel-knob-mirrors",
        entries_for_group(catalog, "PATCH_PATCH_KNOB_READONLY"),
        knob_mirrors,
    )

    identity_family = flat_family(
        "tone-identity", "Tone Identity", "PATCH_COM", "PATCH%COM", tone_identity
    )
    identity_family["sourceIds"] = [
        "tone-studio-address-map", "tone-studio-core-tone-model"
    ]
    routing_family = flat_family(
        "patch-routing-core", "Patch Routing Core", "PATCH_OTHER", "PATCH%OTHER",
        routing,
    )
    routing_family["sourceIds"] = [
        "tone-studio-address-map",
        "tone-studio-core-tone-resources",
        "tone-studio-chain-base-flow",
        "tone-studio-core-tone-model",
        "tone-studio-core-tone-ui",
    ]
    knob_family = flat_family(
        "panel-knob-mirrors", "Panel Knob Mirrors", "PATCH_PATCH_KNOB_READONLY",
        "PATCH%PATCH_KNOB_READONLY", knob_mirrors,
    )
    knob_family["sourceIds"] = [
        "tone-studio-address-map",
        "tone-studio-core-tone-model",
        "tone-studio-core-tone-ui",
    ]
    return [identity_family, routing_family, knob_family]


def build_document(
    existing: dict[str, Any], schema_path: Path, html_root: Path
) -> dict[str, Any]:
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    schema_hash = sha256(schema_path)
    resource_path = html_root / "js/config/resource.js"
    chain_path = html_root / "js/businesslogic/chain/chain_config.js"
    model_path = html_root / "js/businesslogic/ktn/ktn_mk2_model.js"
    item_path = html_root / "export/item.json"
    families = build_families(
        schema,
        schema_hash,
        resource_path.read_text(encoding="utf-8"),
        chain_path.read_text(encoding="utf-8"),
        model_path.read_text(encoding="utf-8"),
        json.loads(item_path.read_text(encoding="utf-8")),
    )

    document = json.loads(json.dumps(existing))
    if document.get("schemaSha256") != schema_hash:
        raise ExtractionError("semantic registry and schema hashes differ")
    sources = [
        source_descriptor(
            "tone-studio-core-tone-resources",
            "BOSS TONE STUDIO for KATANA Gen 3/html/js/config/resource.js",
            "Master Key and Cabinet Resonance resource lists",
            sha256(resource_path),
            ["musical-key order and labels", "cabinet-resonance order and labels"],
        ),
        source_descriptor(
            "tone-studio-chain-base-flow",
            "BOSS TONE STUDIO for KATANA Gen 3/html/js/businesslogic/chain/"
            "chain_config.js",
            "CHAIN_BASE_FLOW base sequences",
            sha256(chain_path),
            ["nine base chain values", "ordered signal stages"],
        ),
        source_descriptor(
            "tone-studio-core-tone-model",
            "BOSS TONE STUDIO for KATANA Gen 3/html/js/businesslogic/ktn/"
            "ktn_mk2_model.js",
            "Patch name, Other, and panel-knob compatibility mappings",
            sha256(model_path),
            [
                "tone-name mapping",
                "core selector offsets",
                "panel-knob mirror labels and offsets",
            ],
        ),
        source_descriptor(
            "tone-studio-core-tone-ui",
            "BOSS TONE STUDIO for KATANA Gen 3/html/export/item.json",
            "Chain, cabinet, master-key, and panel watcher bindings",
            sha256(item_path),
            ["UI parameter bindings", "panel-knob -1 value offset"],
        ),
    ]
    source_by_id = {source["id"]: source for source in sources}
    present_source_ids = {item["id"] for item in document["sources"]}
    document["sources"] = [
        source_by_id.get(item["id"], item) for item in document["sources"]
    ] + [source for source in sources if source["id"] not in present_source_ids]
    family_by_id = {family["id"]: family for family in families}
    present_family_ids = {item["id"] for item in document["families"]}
    document["families"] = [
        family_by_id.get(item["id"], item) for item in document["families"]
    ] + [family for family in families if family["id"] not in present_family_ids]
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
            print("tone-core semantic registry is stale", file=sys.stderr)
            return 1
        print("tone-core semantic registry matches installed Tone Studio")
        return 0
    args.semantics.write_text(rendered, encoding="utf-8")
    print("extracted tone core: 1 identity + 3 routing + 5 panel mirrors")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
