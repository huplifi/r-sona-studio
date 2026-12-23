#!/usr/bin/env python3
"""Extract controller parameter-target matrices from installed Tone Studio.

Tone Studio stores one target selector for each effect model. Expression-pedal
assignments add minimum and maximum matrices whose canonical range, value
offset, enum labels, and display format depend on that target selector. This
extractor joins the app's explicit assignment table to the already validated
effect semantics and emits exact cross-selector gates for the active model.
"""

from __future__ import annotations

import argparse
import copy
import json
import re
import sys
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from service.catalog import ParameterCatalog  # noqa: E402
from service.editor_manifest import EditorManifest  # noqa: E402
from service.semantics import SemanticRegistry  # noqa: E402
from extract_modfx_semantics import (  # noqa: E402
    DEFAULT_HTML_ROOT,
    ExtractionError,
    sha256,
    source_descriptor,
)


FAMILY_ID = "controller-parameter-assignments"
BASE_TARGETS = {"booster": (0, "Booster"), "delay": (1, "Delay"), "reverb": (2, "Reverb")}


def extract_object_blocks(section: str) -> dict[str, str]:
    starts = list(re.finditer(r"^\t\t([a-z0-9_]+): \{", section, re.MULTILINE))
    result: dict[str, str] = {}
    for index, match in enumerate(starts):
        end = starts[index + 1].start() if index + 1 < len(starts) else len(section)
        result[match.group(1)] = section[match.end():end]
    return result


def parse_target_options(body: str, target_id: str) -> list[dict[str, Any]]:
    try:
        param_text = body.split("param: [", 1)[1].split("\n\t\t\t],", 1)[0]
    except IndexError as exc:
        raise ExtractionError(f"cannot find assignment parameters for {target_id}") from exc
    pattern = re.compile(
        r"\{\s*(?:name:\s*'([^']+)'|id:\s*'([^']+)')[^}]*\}\s*,?"
        r"\s*//\s*([A-Z0-9_]+)"
    )
    options = []
    for line in param_text.splitlines():
        if line.lstrip().startswith("//"):
            continue
        match = pattern.search(line)
        if match is None:
            continue
        name, item_id, comment_id = match.groups()
        options.append({
            "value": len(options),
            "name": name,
            "itemId": item_id,
            "commentId": comment_id,
        })
    if not options or options[0]["name"] != "PRESET":
        raise ExtractionError(f"assignment target {target_id} has no leading PRESET")
    return options


def parse_assignment_table(text: str) -> dict[int, tuple[str, list[dict[str, Any]]]]:
    try:
        base_section = text.split("this.config = {", 1)[1].split(
            "this.configModFx = {", 1
        )[0]
        modfx_section = text.split("this.configModFx = {", 1)[1]
    except IndexError as exc:
        raise ExtractionError("cannot find Tone Studio assignment configuration") from exc

    result: dict[int, tuple[str, list[dict[str, Any]]]] = {}
    base_blocks = extract_object_blocks(base_section)
    for target_id, (offset, _) in BASE_TARGETS.items():
        body = base_blocks.get(target_id)
        if body is None:
            raise ExtractionError(f"missing base assignment target {target_id}")
        result[offset] = (target_id, parse_target_options(body, target_id))

    for target_id, body in extract_object_blocks(modfx_section).items():
        offset_match = re.search(r"ofs_knobs_detail:\s*(\d+)", body)
        if offset_match is None:
            raise ExtractionError(f"assignment target {target_id} has no matrix offset")
        offset = int(offset_match.group(1))
        if offset in result:
            raise ExtractionError(f"duplicate assignment matrix offset {offset}")
        result[offset] = (target_id, parse_target_options(body, target_id))

    if set(result) != set(range(34)):
        raise ExtractionError(
            f"expected assignment matrix offsets 0..33, found {sorted(result)}"
        )
    return result


def packed_offset(raw: str) -> int:
    result = 0
    for octet in raw.split():
        value = int(octet, 16)
        if value >= 0x80:
            raise ExtractionError(f"non-7-bit local offset {raw}")
        result = result * 0x80 + value
    return result


def source_control_for_item(
    item_id: str,
    items: dict[str, Any],
    catalog_entries: list[dict[str, Any]],
    controls: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    item = items.get(item_id)
    if not isinstance(item, dict) or not isinstance(item.get("pid"), str):
        raise ExtractionError(f"Tone Studio item {item_id} has no parameter mapping")
    try:
        block, raw_offset = item["pid"].rsplit("%", 1)
        offset = int(raw_offset)
    except (ValueError, IndexError) as exc:
        raise ExtractionError(f"invalid Tone Studio pid for {item_id}: {item['pid']}") from exc
    matches = [
        entry for entry in catalog_entries
        if entry["block"] == block and packed_offset(entry["localOffset"]) == offset
    ]
    if len(matches) != 1:
        raise ExtractionError(
            f"expected one catalog control for {item_id} at {block}%{offset}, "
            f"found {len(matches)}"
        )
    control = controls[matches[0]["key"]]
    return control


def option_contract(value: int, option: dict[str, Any], control: dict[str, Any] | None) -> dict[str, Any]:
    if control is None:
        return {
            "value": value,
            "label": "Preset",
            "minimum": 0,
            "maximum": 100,
            "valueOffset": 0,
            "editorKind": "range",
            "display": {"primaryFormat": "native", "rawValueAvailable": True},
            "enumValues": [],
        }
    editor = control["editor"]
    contract = control["valueContract"]
    label = editor["label"]
    if editor.get("labelSource") == "stable-id-fallback":
        comment_parts = option["commentId"].split("_")
        parameter_parts = control["parameter"].split("_")
        common: list[str] = []
        for left, right in zip(reversed(comment_parts), reversed(parameter_parts)):
            if left != right:
                break
            common.append(left)
        if not common:
            raise ExtractionError(
                f"cannot derive assignment label from {option['commentId']} and "
                f"{control['parameter']}"
            )
        label = " ".join(reversed(common)).title()
    return {
        "value": value,
        "label": label,
        "minimum": contract["minimum"],
        "maximum": contract["maximum"],
        "valueOffset": control["wireEvidence"]["valueOffset"],
        "editorKind": editor["kind"],
        "display": copy.deepcopy(editor.get("display", {})),
        "enumValues": copy.deepcopy(editor.get("enumValues", [])),
        "sourceControlKey": control["key"],
    }


def condition(selector_key: str, values: list[int]) -> dict[str, Any]:
    return {"selectorKey": selector_key, "values": values}


def modfx_gate(
    algorithm_value: int, function_key: str | None
) -> dict[str, Any]:
    clauses = []
    for stage, function_value, color_parameter, first_slot in (
        ("mod", 5, "PRMID_PATCH_COLOR_MOD_COLOR", 1),
        ("fx", 6, "PRMID_PATCH_COLOR_FX_COLOR", 4),
    ):
        del stage  # The name documents the two otherwise symmetric branches.
        for color_value in range(3):
            requirements = [
                condition(f"PATCH%COLOR/{color_parameter}", [color_value]),
                condition(
                    f"PATCH%FX({first_slot + color_value})/PRMID_PATCH_FX_TYPE",
                    [algorithm_value],
                ),
            ]
            if function_key is not None:
                requirements.insert(0, condition(function_key, [function_value]))
            clauses.append({"allOf": requirements})
    return {"anyOf": clauses}


def target_gate(target: dict[str, Any], function_key: str | None) -> dict[str, Any]:
    target_id = target["id"]
    if target_id in BASE_TARGETS:
        if function_key is None:
            return {"constant": True}
        values = {"booster": [4], "delay": [7, 8], "reverb": [9]}[target_id]
        return condition(function_key, values)
    return modfx_gate(target["algorithmValue"], function_key)


def group_section(
    schema: dict[str, Any], group: str, block_template: str
) -> dict[str, Any]:
    definitions = schema["parameter_groups"].get(group, {}).get("parameters")
    if not isinstance(definitions, list) or len(definitions) != 34:
        raise ExtractionError(f"assignment group {group} does not contain 34 parameters")
    return {
        "parameterGroup": group,
        "blockTemplate": block_template,
        "parameterIds": [item["id"] for item in definitions],
    }


def build_instance(
    schema: dict[str, Any],
    targets: list[dict[str, Any]],
    *,
    instance_id: str,
    label: str,
    slots: list[int],
    stem: str,
    block_stem: str,
    function_group: str | None,
    function_block: str | None,
    bounds: bool,
) -> dict[str, Any]:
    def block_with_suffix(suffix: str) -> str:
        marker = "({slot})"
        if block_stem.endswith(marker):
            return f"{block_stem[:-len(marker)]}_{suffix}{marker}"
        return f"{block_stem}_{suffix}"

    function_key = None
    if function_group is not None and function_block is not None:
        definitions = schema["parameter_groups"][function_group]["parameters"]
        if len(definitions) != 1:
            raise ExtractionError(f"function group {function_group} is not a singleton")
        function_key = f"{function_block}/{definitions[0]['id']}"
    instance = {
        "id": instance_id,
        "label": label,
        "slots": slots,
        "detail": group_section(schema, f"{stem}_DETAIL", block_with_suffix("DETAIL")),
        "targetGates": [target_gate(target, function_key) for target in targets],
    }
    if bounds:
        instance["minimum"] = group_section(
            schema, f"{stem}_MIN", block_with_suffix("MIN")
        )
        instance["maximum"] = group_section(
            schema, f"{stem}_MAX", block_with_suffix("MAX")
        )
    return instance


def build_family(
    schema: dict[str, Any],
    schema_hash: str,
    semantics: dict[str, Any],
    assignment_text: str,
    items: dict[str, Any],
) -> dict[str, Any]:
    catalog = ParameterCatalog(schema, schema_hash).document()
    base_semantics = copy.deepcopy(semantics)
    base_semantics["families"] = [
        family for family in base_semantics["families"] if family.get("id") != FAMILY_ID
    ]
    manifest = EditorManifest(
        catalog, semantics=SemanticRegistry(base_semantics)
    ).document(scope="tone")
    controls = {control["key"]: control for control in manifest["controls"]}
    table = parse_assignment_table(assignment_text)
    modfx_family = next(
        family for family in base_semantics["families"] if family["id"] == "mod-fx"
    )
    algorithm_by_id = {algorithm["id"]: algorithm for algorithm in modfx_family["algorithms"]}

    targets: list[dict[str, Any]] = []
    source_ids = {
        "tone-studio-address-map",
        "tone-studio-controller-assignment-table",
        "tone-studio-controller-item-map",
    }
    for offset in range(34):
        config_id, raw_options = table[offset]
        cases = []
        algorithm_id = None
        algorithm_value = None
        for option in raw_options:
            control = None
            if option["itemId"] is not None:
                control = source_control_for_item(
                    option["itemId"], items, catalog["entries"], controls
                )
                source_ids.update(control["semantics"].get("sourceIds", []))
                gate = control["semantics"].get("gate", {})
                option_algorithms = gate.get("algorithmIds", [])
                if option_algorithms and config_id not in BASE_TARGETS:
                    if len(option_algorithms) != 1:
                        raise ExtractionError(
                            f"source option has multiple algorithms: {control['key']}"
                        )
                    if algorithm_id is None:
                        algorithm_id = option_algorithms[0]
                    elif algorithm_id != option_algorithms[0]:
                        raise ExtractionError(f"mixed algorithms in assignment target {config_id}")
            cases.append(option_contract(option["value"], option, control))

        if config_id in BASE_TARGETS:
            label = BASE_TARGETS[config_id][1]
            stable_id = config_id
        else:
            if algorithm_id is None or algorithm_id not in algorithm_by_id:
                raise ExtractionError(f"cannot resolve MOD/FX algorithm for {config_id}")
            algorithm = algorithm_by_id[algorithm_id]
            label = algorithm["label"].title()
            stable_id = algorithm_id
            algorithm_value = algorithm["value"]
        target = {"id": stable_id, "label": label, "options": cases}
        if algorithm_value is not None:
            target["algorithmValue"] = algorithm_value
        targets.append(target)

    instances = [{
        "id": "panel-knobs",
        "label": "panel effect knobs",
        "slots": [1],
        "detail": group_section(
            schema, "PATCH_ASSIGN_KNOBS", "PATCH%ASSIGN_KNOBS"
        ),
        "targetGates": [target_gate(target, None) for target in targets],
    }]
    instances.append(build_instance(
        schema,
        targets,
        instance_id="amp-expression",
        label="the amp expression pedal",
        slots=[1],
        stem="PATCH_ASSIGN_EXPPDL",
        block_stem="PATCH%ASSIGN_EXPPDL",
        function_group="PATCH_ASSIGN_EXPPDL_FUNC",
        function_block="PATCH%ASSIGN_EXPPDL_FUNC",
        bounds=True,
    ))
    for pedal_number in range(1, 4):
        stem = f"PATCH_ASSIGN_GAFCEXPPDL{pedal_number}"
        block_stem = f"PATCH%ASSIGN_GAFCEXPPDL{pedal_number}"
        instances.append(build_instance(
            schema,
            targets,
            instance_id=f"gafc-expression-{pedal_number}",
            label=f"GA-FC expression pedal {pedal_number}",
            slots=[1, 2],
            stem=stem,
            block_stem=f"{block_stem}({{slot}})",
            function_group=f"{stem}_FUNC",
            function_block=f"{block_stem}_FUNC({{slot}})",
            bounds=True,
        ))

    return {
        "kind": "assignment-matrix",
        "id": FAMILY_ID,
        "label": "Controller parameter assignments",
        "sourceIds": sorted(source_ids),
        "targets": targets,
        "instances": instances,
    }


def build_document(
    existing: dict[str, Any], schema_path: Path, html_root: Path
) -> dict[str, Any]:
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    schema_hash = sha256(schema_path)
    if existing.get("schemaSha256") != schema_hash:
        raise ExtractionError("semantic registry and schema hashes differ")
    assignment_path = html_root / "js/businesslogic/ktn/assign_setting.js"
    item_path = html_root / "export/item.json"
    assignment_text = assignment_path.read_text(encoding="utf-8")
    items = json.loads(item_path.read_text(encoding="utf-8"))
    family = build_family(schema, schema_hash, existing, assignment_text, items)

    document = copy.deepcopy(existing)
    new_sources = [
        source_descriptor(
            "tone-studio-controller-assignment-table",
            "BOSS TONE STUDIO for KATANA Gen 3/html/js/businesslogic/ktn/assign_setting.js",
            "Controller assignment target table",
            sha256(assignment_path),
            ["34 target families", "target parameter order", "dynamic range sources"],
        ),
        source_descriptor(
            "tone-studio-controller-item-map",
            "BOSS TONE STUDIO for KATANA Gen 3/html/export/item.json",
            "Tone Studio UI item to parameter map",
            sha256(item_path),
            ["assignment target source parameters", "canonical value offsets"],
        ),
    ]
    source_by_id = {source["id"]: source for source in new_sources}
    existing_source_ids = {source["id"] for source in document["sources"]}
    document["sources"] = [
        source_by_id.get(source["id"], source) for source in document["sources"]
    ] + [
        source for source in new_sources if source["id"] not in existing_source_ids
    ]
    document["families"] = [
        family if item["id"] == FAMILY_ID else item for item in document["families"]
    ]
    if not any(item["id"] == FAMILY_ID for item in existing["families"]):
        document["families"].append(family)
    return document


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--html-root", type=Path, default=DEFAULT_HTML_ROOT)
    parser.add_argument("--schema", type=Path, default=ROOT / "schema" / "katana_gen3.json")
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
            print("Controller parameter assignment registry is stale", file=sys.stderr)
            return 1
        print("Controller parameter assignments match installed Tone Studio")
        return 0
    args.semantics.write_text(rendered, encoding="utf-8")
    print("extracted controller parameter assignments: 34 targets, 748 controls")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
