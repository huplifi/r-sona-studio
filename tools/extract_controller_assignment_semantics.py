#!/usr/bin/env python3
"""Extract KATANA-100 footswitch and expression-function assignments."""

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
from extract_flat_effect_semantics import entries_for_group, flat_family, validate_specs  # noqa: E402
from extract_modfx_semantics import (  # noqa: E402
    DEFAULT_HTML_ROOT,
    ExtractionError,
    sha256,
    source_descriptor,
)
from extract_time_effect_semantics import resource_list  # noqa: E402


def validate_gafc_capability(model_info_text: str) -> None:
    try:
        base = model_info_text.split("function ModelConfigKtn(code, name)", 1)[1].split(
            "ModelConfigKtn.prototype", 1
        )[0]
        model_info_text.split("function ModelConfigKtn100Gen3(code)", 1)[1].split(
            "ModelConfigKtn100Gen3.prototype", 1
        )[0]
    except IndexError as exc:
        raise ExtractionError("cannot find KATANA-100 capability model") from exc
    if not re.search(r"gafc:\s*true", base):
        raise ExtractionError("KATANA-100 GA-FC capability changed")


def select_spec(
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
    schema: dict[str, Any], schema_hash: str, resource_text: str, model_info_text: str
) -> list[dict[str, Any]]:
    catalog = ParameterCatalog(schema, schema_hash).document()
    validate_gafc_capability(model_info_text)
    expression_functions = resource_list(
        resource_text,
        [
            "VOLUME", "FOOT VOLUME", "PEDAL FX", "PEDAL FX/FV", "BOOSTER",
            "MOD", "FX", "DELAY", "DELAY2", "REVERB",
        ],
        "expression-pedal function",
    )
    gafc_functions = resource_list(
        resource_text,
        [
            "BANK A/B", "PEDAL FX ON/OFF", "SEND/RETURN ON/OFF", "EQ ON/OFF",
            "DELAY TAP", "DELAY2 TAP", "BOOSTER SOLO ON/OFF", "SOLO ON/OFF",
            "GLOBAL EQ ON/OFF", "EQ2 ON/OFF",
        ],
        "GA-FC footswitch function",
    )
    amp_fs_functions = resource_list(
        resource_text, ["CH 1/2", "BANK A/B", "SOLO ON/OFF"],
        "amp footswitch function",
    )
    source_ids = [
        "tone-studio-address-map",
        "tone-studio-controller-assignment-resources",
        "tone-studio-katana-100-capabilities",
    ]

    amp_fs = [
        select_spec(
            "PRMID_PATCH_ASSIGN_FS_FS1_TIP", "Tip Function", 0, 2,
            amp_fs_functions, "footswitch-assignment",
            "Assigns the connected dual footswitch's tip contact.",
        ),
        select_spec(
            "PRMID_PATCH_ASSIGN_FS_FS1_RING", "Ring Function", 0, 2,
            amp_fs_functions, "footswitch-assignment",
            "Assigns the connected dual footswitch's ring contact.",
        ),
    ]
    amp_expression = [
        select_spec(
            "PRMID_PATCH_ASSIGN_EXPPDL_FUNC_FUNCTION", "Function", 0, 9,
            expression_functions, "expression-function",
            "Chooses the function of the expression pedal connected to the amp.",
        )
    ]
    gafc_fs = [
        select_spec(
            f"PRMID_PATCH_ASSIGN_GAFCFS_FS{number}", f"Footswitch {number}", 0, 9,
            gafc_functions, "footswitch-assignment",
            f"Assigns GA-FC footswitch {number} for this controller bank.",
        )
        for number in range(1, 4)
    ]

    families = [
        flat_family(
            "amp-footswitch-assignments", "Amp footswitch assignments",
            "PATCH_ASSIGN_FS", "PATCH%ASSIGN_FS", amp_fs,
        ),
        flat_family(
            "amp-expression-function", "Amp expression-pedal function",
            "PATCH_ASSIGN_EXPPDL_FUNC", "PATCH%ASSIGN_EXPPDL_FUNC", amp_expression,
        ),
        flat_family(
            "gafc-footswitch-assignments", "GA-FC footswitch assignments",
            "PATCH_ASSIGN_GAFCFS", "PATCH%ASSIGN_GAFCFS({slot})", gafc_fs,
        ),
    ]
    families[2]["slots"] = [1, 2]
    validate_specs(
        "amp-footswitch-assignments",
        entries_for_group(catalog, "PATCH_ASSIGN_FS"), amp_fs,
    )
    validate_specs(
        "amp-expression-function",
        entries_for_group(catalog, "PATCH_ASSIGN_EXPPDL_FUNC"), amp_expression,
    )
    validate_specs(
        "gafc-footswitch-assignments",
        entries_for_group(catalog, "PATCH_ASSIGN_GAFCFS"), gafc_fs,
    )

    for pedal_number in range(1, 4):
        group = f"PATCH_ASSIGN_GAFCEXPPDL{pedal_number}_FUNC"
        parameter_id = f"PRMID_{group}_FUNCTION"
        specs = [
            select_spec(
                parameter_id, "Function", 0, 9, expression_functions,
                "expression-function",
                f"Chooses the function of GA-FC expression pedal {pedal_number}.",
            )
        ]
        validate_specs(
            f"gafc-expression-{pedal_number}-function",
            entries_for_group(catalog, group), specs,
        )
        family = flat_family(
            f"gafc-expression-{pedal_number}-function",
            f"GA-FC expression pedal {pedal_number} function",
            group,
            f"PATCH%ASSIGN_GAFCEXPPDL{pedal_number}_FUNC({{slot}})",
            specs,
        )
        family["slots"] = [1, 2]
        families.append(family)

    for family in families:
        family["sourceIds"] = source_ids
    return families


def build_document(existing: dict[str, Any], schema_path: Path, html_root: Path) -> dict[str, Any]:
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    schema_hash = sha256(schema_path)
    resource_path = html_root / "js/config/resource.js"
    model_info_path = html_root / "js/businesslogic/ktn/model_info.js"
    families = build_families(
        schema,
        schema_hash,
        resource_path.read_text(encoding="utf-8"),
        model_info_path.read_text(encoding="utf-8"),
    )
    document = json.loads(json.dumps(existing))
    if document.get("schemaSha256") != schema_hash:
        raise ExtractionError("semantic registry and schema hashes differ")
    source = source_descriptor(
        "tone-studio-controller-assignment-resources",
        "BOSS TONE STUDIO for KATANA Gen 3/html/js/config/resource.js",
        "Footswitch and expression-pedal function lists",
        sha256(resource_path),
        ["amp footswitch functions", "GA-FC footswitch functions", "expression functions"],
    )
    existing_source_ids = {item["id"] for item in document["sources"]}
    document["sources"] = [
        source if item["id"] == source["id"] else item for item in document["sources"]
    ]
    if source["id"] not in existing_source_ids:
        document["sources"].append(source)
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
            print("Controller assignment semantic registry is stale", file=sys.stderr)
            return 1
        print("Controller assignment registry matches installed Tone Studio")
        return 0
    args.semantics.write_text(rendered, encoding="utf-8")
    print("extracted KATANA-100 controller assignments: 15 complete controls")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
