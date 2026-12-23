#!/usr/bin/env python3
"""Extract a reproducible Katana Gen 3 protocol schema from Tone Studio.

The installed application contains the authoritative wire addresses, value
encodings, ranges, defaults, and preset block list. This script converts those
JavaScript definitions into portable JSON and a small generated C header used
by the protocol probe. It does not copy Tone Studio application logic or UI
assets.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path
from typing import Any


DEFAULT_APP_ROOT = Path(
    "/Applications/BOSS/KATANA Gen 3/"
    "BOSS TONE STUDIO for KATANA Gen 3.app/Contents/Resources/html"
)

SIZE_WIDTHS = {
    "INTEGER1x1": 1,
    "INTEGER1x2": 1,
    "INTEGER1x3": 1,
    "INTEGER1x4": 1,
    "INTEGER1x5": 1,
    "INTEGER1x6": 1,
    "INTEGER1x7": 1,
    "INTEGER2x4": 2,
    "INTEGER2x7": 2,
    "INTEGER4x4": 4,
}

PARAMETER_RE = re.compile(
    r"\{\s*addr:0x(?P<addr>[0-9A-Fa-f]+),\s*"
    r"size:\s*(?P<size>[^,]+),\s*"
    r"ofs:\s*(?P<ofs>[^,]+),\s*"
    r"init:\s*(?P<init>[^,]+),\s*"
    r"min:\s*(?P<min>[^,]+),\s*"
    r"max:\s*(?P<max>[^,]+),\s*"
    r"name:'(?P<name>[^']*)'\s*\}"
)

GROUP_ITEM_RE = re.compile(
    r"\{\s*addr:0x(?P<addr>[0-9A-Fa-f]+),\s*"
    r"size:\s*0,\s*child:(?P<child>[A-Z0-9_]+),\s*"
    r"name:'(?P<name>[^']*)'\s*\}"
)


def strip_comments(text: str) -> str:
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL)
    return re.sub(r"//[^\n]*", "", text)


def parse_arrays(text: str) -> dict[str, str]:
    arrays: dict[str, str] = {}
    for match in re.finditer(
        r"\bvar\s+([A-Z0-9_]+)\s*=\s*\[(.*?)\n\s*\];",
        text,
        flags=re.DOTALL,
    ):
        arrays[match.group(1)] = match.group(2)
    return arrays


def parse_scalar(value: str) -> int | str:
    value = value.strip()
    if len(value) >= 2 and value[0] == "'" and value[-1] == "'":
        return value[1:-1]
    return int(value, 0)


def literal_wire_bytes(value: str | int) -> list[int]:
    number = int(value, 16) if isinstance(value, str) else value
    result = [(number >> shift) & 0xFF for shift in (24, 16, 8, 0)]
    if any(byte > 0x7F for byte in result):
        raise ValueError(f"not a Roland 7-bit wire address: {number:08X}")
    return result


def wire_to_int28(wire: list[int]) -> int:
    value = 0
    for byte in wire:
        value = (value * 128) + byte
    return value


def int28_to_wire(value: int) -> list[int]:
    if value < 0 or value >= 128**4:
        raise ValueError(f"28-bit address out of range: {value}")
    wire = [0, 0, 0, 0]
    for index in range(3, -1, -1):
        wire[index] = value & 0x7F
        value >>= 7
    return wire


def wire_hex(wire: list[int], separator: str = " ") -> str:
    return separator.join(f"{byte:02X}" for byte in wire)


def parse_parameters(body: str) -> list[dict[str, Any]]:
    parameters: list[dict[str, Any]] = []
    for match in PARAMETER_RE.finditer(body):
        size_token = match.group("size").strip()
        width = SIZE_WIDTHS.get(size_token)
        if width is None:
            width = int(size_token, 0)
            encoding = "ASCII" if width == 16 else "BYTES"
        else:
            encoding = size_token

        offset_wire = literal_wire_bytes(match.group("addr"))
        parameters.append(
            {
                "id": match.group("name"),
                "offset": wire_hex(offset_wire),
                "offset_int": wire_to_int28(offset_wire),
                "encoding": encoding,
                "width": width,
                "value_offset": parse_scalar(match.group("ofs")),
                "initial": parse_scalar(match.group("init")),
                "minimum": parse_scalar(match.group("min")),
                "maximum": parse_scalar(match.group("max")),
            }
        )
    return parameters


def parse_group_items(body: str) -> list[dict[str, Any]]:
    return [
        {
            "name": match.group("name"),
            "child": match.group("child"),
            "address_wire": literal_wire_bytes(match.group("addr")),
        }
        for match in GROUP_ITEM_RE.finditer(body)
    ]


def array_body(text: str, expression: str) -> str:
    match = re.search(
        rf"{re.escape(expression)}\s*=\s*\[(.*?)\n\s*\];",
        text,
        flags=re.DOTALL,
    )
    if match is None:
        raise ValueError(f"array not found: {expression}")
    return match.group(1)


def parse_preset_block_set(text: str) -> list[str]:
    clean = strip_comments(text)
    match = re.search(
        r"this\.blockSetCom\s*=\s*\[(.*?)\n\s*\];",
        clean,
        flags=re.DOTALL,
    )
    if match is None:
        raise ValueError("active blockSetCom not found")
    return re.findall(r"'([^']+)'", match.group(1))


def parse_editor_block_sets(text: str) -> dict[str, list[str]]:
    """Return the active block lists used by each Tone Studio editor domain."""
    clean = strip_comments(text)
    result: dict[str, list[str]] = {}
    for match in re.finditer(
        r"function\s+EditorSetting(?P<name>[A-Za-z0-9_]+)\(\)\s*\{"
        r"(?P<body>.*?)EditorSetting\.call\(this,",
        clean,
        flags=re.DOTALL,
    ):
        paths: list[str] = []
        for array in re.finditer(
            r"this\.blockSet[A-Za-z0-9_]*\s*=\s*\[(.*?)\]\s*;?",
            match.group("body"),
            flags=re.DOTALL,
        ):
            paths.extend(re.findall(r"'([^']+)'", array.group(1)))
        result[match.group("name").lower()] = paths
    if "patch" not in result or "system" not in result:
        raise ValueError("active patch/system editor block sets not found")
    return result


def parse_product_value(text: str, key: str) -> str:
    match = re.search(rf"\b{re.escape(key)}:\s*'([^']+)'", text)
    if match is None:
        raise ValueError(f"product setting not found: {key}")
    return match.group(1)


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_if_changed(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists() and path.read_text(encoding="utf-8") == content:
        return
    path.write_text(content, encoding="utf-8")


def header_rows(blocks: list[dict[str, Any]]) -> str:
    rows = []
    for block in blocks:
        wire = block["address_bytes"]
        rows.append(
            "    {\n"
            f'        "{block["path"]}",\n'
            "        { " + ", ".join(f"0x{x:02X}" for x in wire) + " },\n"
            f'        {block["size"]}u\n'
            "    },"
        )
    return "\n".join(rows)


def make_header(
    preset_blocks: list[dict[str, Any]], system_blocks: list[dict[str, Any]]
) -> str:
    preset_rows = header_rows(preset_blocks)
    system_rows = header_rows(system_blocks)

    return """/* Generated by tools/extract_tone_studio_schema.py. Do not edit. */
#ifndef KATANA_GEN3_BLOCKS_H
#define KATANA_GEN3_BLOCKS_H

#define KATANA_GEN3_SCHEMA_VERSION 1u
#define KATANA_GEN3_MAX_RQ1_DATA 128u

typedef struct {
    const char *path;
    uint8_t address[4];
    uint16_t size;
} KatanaBlockDefinition;

static const KatanaBlockDefinition katana_gen3_preset_blocks[] = {
""" + preset_rows + """
};

static const size_t katana_gen3_preset_block_count =
    sizeof(katana_gen3_preset_blocks) /
    sizeof(katana_gen3_preset_blocks[0]);

static const KatanaBlockDefinition katana_gen3_system_blocks[] = {
""" + system_rows + """
};

static const size_t katana_gen3_system_block_count =
    sizeof(katana_gen3_system_blocks) /
    sizeof(katana_gen3_system_blocks[0]);

#endif
"""


def extract(app_root: Path) -> tuple[dict[str, Any], str]:
    js_root = app_root / "js"
    address_path = js_root / "config" / "address_map.js"
    editor_path = js_root / "config" / "editor_setting.js"
    librarian_path = js_root / "config" / "librarian_setting.js"
    product_path = js_root / "config" / "product_setting.js"

    address_text = address_path.read_text(encoding="utf-8-sig")
    editor_text = editor_path.read_text(encoding="utf-8-sig")
    librarian_text = librarian_path.read_text(encoding="utf-8-sig")
    product_text = product_path.read_text(encoding="utf-8-sig")

    arrays = parse_arrays(strip_comments(address_text))
    parameter_groups: dict[str, dict[str, Any]] = {}
    group_definitions: dict[str, list[dict[str, Any]]] = {}

    for name, body in arrays.items():
        parameters = parse_parameters(body)
        group_items = parse_group_items(body)
        if parameters:
            size = max(
                parameter["offset_int"] + parameter["width"]
                for parameter in parameters
            )
            parameter_groups[name] = {
                "size": size,
                "parameters": parameters,
            }
        elif group_items:
            group_definitions[name] = group_items

    layout_items = parse_group_items(array_body(address_text, "this.layout"))
    root_items = parse_group_items(array_body(address_text, "this.root"))

    blocks: list[dict[str, Any]] = []

    def walk(group_name: str, path: str, base: int) -> None:
        for item in group_definitions[group_name]:
            item_base = base + wire_to_int28(item["address_wire"])
            item_path = f"{path}%{item['name']}"
            child = item["child"]
            if child in parameter_groups:
                blocks.append(
                    {
                        "path": item_path,
                        "parameter_group": child,
                        "address": wire_hex(int28_to_wire(item_base)),
                        "address_int": item_base,
                        "size": parameter_groups[child]["size"],
                    }
                )
            else:
                walk(child, item_path, item_base)

    for root in layout_items:
        base = wire_to_int28(root["address_wire"])
        walk(root["child"], root["name"], base)

    blocks_by_path = {block["path"]: block for block in blocks}
    editor_block_sets = parse_editor_block_sets(editor_text)
    for domain, paths in editor_block_sets.items():
        for path in paths:
            canonical_path = re.sub(r"^PATCH\(\d+\)%", "PATCH%", path)
            if canonical_path not in blocks_by_path:
                raise ValueError(
                    f"{domain} editor block is missing from address map: {path}"
                )
    preset_paths = parse_preset_block_set(librarian_text)
    preset_blocks: list[dict[str, Any]] = []
    for path in preset_paths:
        if path not in blocks_by_path:
            raise ValueError(f"preset block is missing from address map: {path}")
        block = dict(blocks_by_path[path])
        block["address_bytes"] = int28_to_wire(block["address_int"])
        preset_blocks.append(block)

    known_system_paths = [
        block["path"] for block in blocks if block["path"].startswith("SYSTEM%")
    ]
    # Product safety boundary: Power Control is intentionally protocol-known
    # but excluded from capture, editable documents, APIs, and future UI.
    system_paths = [
        path for path in known_system_paths if path != "SYSTEM%POWERADJUST"
    ]
    system_blocks: list[dict[str, Any]] = []
    for path in system_paths:
        block = dict(blocks_by_path[path])
        block["address_bytes"] = int28_to_wire(block["address_int"])
        system_blocks.append(block)

    memory_roots = []
    for root in root_items:
        if root["child"] != "PATCH":
            continue
        address_int = wire_to_int28(root["address_wire"])
        memory_roots.append(
            {
                "name": root["name"],
                "address": wire_hex(root["address_wire"]),
                "address_int": address_int,
            }
        )

    model_id = parse_product_value(product_text, "modelId")
    schema = {
        "schema_version": 1,
        "device": {
            "name": parse_product_value(product_text, "name"),
            "model_id": " ".join(
                model_id[index : index + 2]
                for index in range(0, len(model_id), 2)
            ),
            "tone_studio_version": parse_product_value(product_text, "version"),
            "tone_studio_build": parse_product_value(product_text, "build"),
        },
        "sources": {
            "address_map": {
                "file": "js/config/address_map.js",
                "sha256": sha256(address_path),
            },
            "editor_setting": {
                "file": "js/config/editor_setting.js",
                "sha256": sha256(editor_path),
            },
            "librarian_setting": {
                "file": "js/config/librarian_setting.js",
                "sha256": sha256(librarian_path),
            },
            "product_setting": {
                "file": "js/config/product_setting.js",
                "sha256": sha256(product_path),
            },
            "manuals": [
                "KTN3_reference_eng02_W.pdf",
                "BTS_KTN3_PC_eng02_W.pdf",
            ],
        },
        "address_encoding": "four 7-bit bytes, most significant first",
        "value_encodings": {
            "INTEGER1x7": "one 7-bit byte",
            "INTEGER2x4": "two 4-bit nibbles, most significant first",
            "INTEGER2x7": "two 7-bit bytes, most significant first",
            "INTEGER4x4": "four 4-bit nibbles, most significant first",
            "ASCII": "fixed-width ASCII bytes",
        },
        "model_capabilities": {
            "KATANA-100": {
                "model_code": "06",
                "panel": True,
                "memory_count": 8,
                "memories": [
                    "A: CH1",
                    "A: CH2",
                    "A: CH3",
                    "A: CH4",
                    "B: CH1",
                    "B: CH2",
                    "B: CH3",
                    "B: CH4",
                ],
                "manual_source": "KTN3_reference_eng02_W.pdf pages 2-3 and 19",
            }
        },
        "memory_roots": memory_roots,
        "parameter_groups": parameter_groups,
        "blocks": blocks,
        "editor_block_sets": editor_block_sets,
        "preset_block_set": preset_paths,
        "known_system_block_set": known_system_paths,
        "system_block_set": system_paths,
    }

    return schema, make_header(preset_blocks, system_blocks)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--app-root", type=Path, default=DEFAULT_APP_ROOT)
    parser.add_argument(
        "--schema-output", type=Path, default=Path("schema/katana_gen3.json")
    )
    parser.add_argument(
        "--header-output",
        type=Path,
        default=Path("generated/katana_gen3_blocks.h"),
    )
    args = parser.parse_args()

    schema, header = extract(args.app_root)
    schema_text = json.dumps(schema, indent=2, ensure_ascii=True) + "\n"
    write_if_changed(args.schema_output, schema_text)
    write_if_changed(args.header_output, header)

    print(
        f"wrote {args.schema_output}: "
        f"{len(schema['parameter_groups'])} parameter groups, "
        f"{sum(len(group['parameters']) for group in schema['parameter_groups'].values())} "
        f"parameter definitions, {len(schema['preset_block_set'])} preset blocks, "
        f"{len(schema['system_block_set'])} system blocks"
    )
    print(f"wrote {args.header_output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
