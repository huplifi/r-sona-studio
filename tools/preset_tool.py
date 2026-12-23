#!/usr/bin/env python3
"""Lossless Katana Gen 3 tone-file and Tone Studio liveset conversion."""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any


TONE_FORMAT = "katana-gen3-tone"
TONE_FORMAT_VERSION = 1
SYSTEM_FORMAT = "katana-gen3-system-settings"
SYSTEM_FORMAT_VERSION = 1
TSL_DEVICE = "KATANA Gen3"
TSL_FORMAT_REVISION = "0000"
NAME_BLOCK = "PATCH%COM"
NAME_PARAMETER = "PRMID_PATCH_COM_NAME"

# Small, deliberately curated semantic layer for the first CLI prototype.
# Wire coverage comes from the generated schema; these labels make the most
# important non-numeric selectors readable without pretending every enum has
# already been documented.
ENUM_LABELS: dict[str, dict[int, str]] = {
    "PRMID_PATCH_FX_TYPE": dict(enumerate([
        "T.WAH", "AUTO WAH", "PEDAL WAH", "COMP", "LIMITER",
        "GRAPHIC EQ", "PARAMETRIC EQ", "GUITAR SIM", "SLOW GEAR",
        "WAVE SYNTH", "OCTAVE", "PITCH SHIFTER", "HARMONIST",
        "AC.PROCESSOR", "PHASER", "FLANGER", "TREMOLO", "ROTARY",
        "UNI-V", "SLICER", "VIBRATO", "RING MOD", "HUMANIZER",
        "CHORUS", "AC.GUITAR SIM", "PHASER 90E", "FLANGER 117E",
        "WAH 95E", "DC-30", "HEAVY OCTAVE", "PEDAL BEND",
    ])),
    "PRMID_PATCH_EQ_EACH_POSITION": {0: "AMP IN", 1: "AMP OUT"},
    "PRMID_PATCH_EQ_EACH_TYPE": {0: "PARAMETRIC EQ", 1: "GE-10"},
    "PRMID_SYSTEM_GLOBAL_COM_GLOBAL_EQ_SW": {0: "OFF", 1: "ON"},
    "PRMID_SYSTEM_GLOBAL_COM_GLOBAL_EQ_SELECT": {
        0: "GREEN",
        1: "RED",
        2: "ORANGE",
    },
    "PRMID_SYSTEM_GLOBAL_EACH_POSITION": {
        0: "INPUT",
        1: "OUTPUT",
        2: "LINE OUT",
        3: "SP OUT",
    },
    "PRMID_SYSTEM_GLOBAL_EACH_TYPE": {0: "PARAMETRIC EQ", 1: "GE-10"},
    "PRMID_PATCH_PEDALFX_COM_POSITION": {0: "BEFORE AMP", 1: "AFTER AMP"},
    "PRMID_PATCH_SENDRETURN_POSITION": {0: "POST FV", 1: "POST REV", 2: "PRE FV"},
    "PRMID_SYSTEM_COM_STEREOEXPAND_SW": {0: "OFF", 1: "ON"},
    "PRMID_SYSTEM_USB_COM_LOOPBACK": {0: "OFF", 1: "ON"},
    "PRMID_SYSTEM_LINEOUT_COM_SELECT": {0: "M1", 1: "M2"},
    "PRMID_SYSTEM_LINEOUT_COM_LINEOUT_AIRFEEL_MODE": {
        0: "REC",
        1: "LIVE",
        2: "BLEND",
    },
    "PRMID_SYSTEM_LINEOUT_COM_SW": {0: "OFF", 1: "ON"},
    "PRMID_SYSTEM_LINEOUT_MIC_TYPE": {
        0: "DYN57",
        1: "DYN421",
        2: "CND451",
        3: "CND87",
        4: "RBN121",
    },
    "PRMID_SYSTEM_LINEOUT_MIC_DISTANCE": {value: f"{value} cm" for value in range(21)},
    "PRMID_SYSTEM_LINEOUT_MIC_POSITION": {value: f"{value} cm" for value in range(11)},
    "PRMID_SYSTEM_POWERAMPIN_HPF_TYPE": {
        0: "FLAT",
        1: "-6 dB/oct",
        2: "-12 dB/oct",
        3: "-18 dB/oct",
        4: "-24 dB/oct",
    },
    "PRMID_SYSTEM_MIDI_COM_CHANNEL": {
        value: f"Ch.{value + 1}" for value in range(16)
    },
}

GAFC_FUNCTIONS = [
    "BANK A/B", "PEDAL FX ON/OFF", "SEND/RETURN ON/OFF", "EQ ON/OFF",
    "DELAY TAP", "DELAY2 TAP", "BOOSTER SOLO ON/OFF", "SOLO ON/OFF",
    "GLOBAL EQ ON/OFF", "EQ2 ON/OFF",
]
for _parameter_id in (
    "PRMID_SYSTEM_GAFC_SW1_FUNCTION",
    "PRMID_SYSTEM_GAFC_SW2_FUNCTION",
    "PRMID_SYSTEM_GAFC_SW3_FUNCTION",
    "PRMID_SYSTEM_GAFC_SW4_FUNCTION",
    "PRMID_SYSTEM_GAFC_PANEL_FUNCTION",
):
    ENUM_LABELS[_parameter_id] = dict(enumerate(GAFC_FUNCTIONS))

MIDI_CC_VALUES = list(range(1, 32)) + list(range(64, 96))
MIDI_PC_PARAMETERS = (
    "PRMID_SYSTEM_MIDI_PC_PANEL",
    "PRMID_SYSTEM_MIDI_PC_CH1A",
    "PRMID_SYSTEM_MIDI_PC_CH2A",
    "PRMID_SYSTEM_MIDI_PC_CH3A",
    "PRMID_SYSTEM_MIDI_PC_CH4A",
    "PRMID_SYSTEM_MIDI_PC_CH1B",
    "PRMID_SYSTEM_MIDI_PC_CH2B",
    "PRMID_SYSTEM_MIDI_PC_CH3B",
    "PRMID_SYSTEM_MIDI_PC_CH4B",
)
for _parameter_id in (
    "PRMID_SYSTEM_MIDI_CC_BOOSTER",
    "PRMID_SYSTEM_MIDI_CC_MOD",
    "PRMID_SYSTEM_MIDI_CC_FX",
    "PRMID_SYSTEM_MIDI_CC_DELAY",
    "PRMID_SYSTEM_MIDI_CC_REVERB",
    "PRMID_SYSTEM_MIDI_CC_SENDRETURN",
    "PRMID_SYSTEM_MIDI_CC_EXPPEDAL",
    "PRMID_SYSTEM_MIDI_CC_GAFC_EXPPEDAL1",
    "PRMID_SYSTEM_MIDI_CC_GAFC_EXPPEDAL2",
    "PRMID_SYSTEM_MIDI_CC_GAFC_EXPPEDAL3",
    "PRMID_SYSTEM_MIDI_CC_GAFC_FS1",
    "PRMID_SYSTEM_MIDI_CC_GAFC_FS2",
    "PRMID_SYSTEM_MIDI_CC_GAFC_FS3",
    "PRMID_SYSTEM_MIDI_CC_GAFC_EXPAND_EXPPEDAL1",
    "PRMID_SYSTEM_MIDI_CC_GAFC_EXPAND_EXPPEDAL2",
    "PRMID_SYSTEM_MIDI_CC_GAFC_EXPAND_EXPPEDAL3",
    "PRMID_SYSTEM_MIDI_CC_GAFC_EXPAND_FS1",
    "PRMID_SYSTEM_MIDI_CC_GAFC_EXPAND_FS2",
    "PRMID_SYSTEM_MIDI_CC_GAFC_EXPAND_FS3",
):
    ENUM_LABELS[_parameter_id] = {
        index: f"CC#{cc}" for index, cc in enumerate(MIDI_CC_VALUES)
    }
for _parameter_id in MIDI_PC_PARAMETERS:
    ENUM_LABELS[_parameter_id] = {
        value: f"Program {value + 1}" for value in range(128)
    }

CHAIN_BASE_PATTERNS = [
    ["BOOSTER", "AMP", "MOD", "FX", "FV", "DELAY1", "DELAY2", "REVERB"],
    ["BOOSTER", "MOD", "AMP", "FX", "FV", "DELAY1", "DELAY2", "REVERB"],
    ["BOOSTER", "MOD", "FX", "AMP", "FV", "DELAY1", "DELAY2", "REVERB"],
    ["BOOSTER", "MOD", "FX", "DELAY1", "AMP", "FV", "DELAY2", "REVERB"],
    ["MOD", "BOOSTER", "AMP", "FX", "FV", "DELAY1", "DELAY2", "REVERB"],
    ["MOD", "BOOSTER", "FX", "AMP", "FV", "DELAY1", "DELAY2", "REVERB"],
    ["MOD", "BOOSTER", "FX", "DELAY1", "AMP", "FV", "DELAY2", "REVERB"],
    ["MOD", "FX", "BOOSTER", "AMP", "FV", "DELAY1", "DELAY2", "REVERB"],
    ["MOD", "FX", "BOOSTER", "DELAY1", "AMP", "FV", "DELAY2", "REVERB"],
]


class PresetError(ValueError):
    pass


def load_json(path: Path) -> dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise PresetError(f"cannot read {path}: {exc}") from exc
    if not isinstance(data, dict):
        raise PresetError(f"{path} must contain a JSON object")
    return data


def write_json(path: Path, data: dict[str, Any], *, pretty: bool) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if pretty:
        text = json.dumps(data, indent=2, ensure_ascii=True) + "\n"
    else:
        text = json.dumps(data, separators=(",", ":"), ensure_ascii=True)
    path.write_text(text, encoding="utf-8")


def schema_hash(schema_path: Path) -> str:
    return hashlib.sha256(schema_path.read_bytes()).hexdigest()


def schema_indexes(schema: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    try:
        blocks = {block["path"]: block for block in schema["blocks"]}
        groups = schema["parameter_groups"]
        preset_blocks = schema["preset_block_set"]
    except (KeyError, TypeError) as exc:
        raise PresetError("invalid protocol schema") from exc

    missing = [path for path in preset_blocks if path not in blocks]
    if missing:
        raise PresetError(f"schema references missing blocks: {', '.join(missing)}")
    return blocks, groups


def _raw_integer(data: list[str], parameter: dict[str, Any]) -> int:
    offset = parameter["offset_int"]
    width = parameter["width"]
    try:
        values = [int(value, 16) for value in data[offset : offset + width]]
    except (TypeError, ValueError) as exc:
        raise PresetError(f"invalid hex data for {parameter['id']}") from exc
    if len(values) != width or any(value < 0 or value > 0x7F for value in values):
        raise PresetError(f"invalid data width or 7-bit byte for {parameter['id']}")

    encoding = parameter["encoding"]
    if encoding == "INTEGER1x7":
        return values[0]
    if encoding == "INTEGER2x4":
        if any(value > 0x0F for value in values):
            raise PresetError(f"invalid 4-bit nibble for {parameter['id']}")
        return (values[0] << 4) | values[1]
    if encoding == "INTEGER2x7":
        return (values[0] << 7) | values[1]
    if encoding == "INTEGER4x4":
        if any(value > 0x0F for value in values):
            raise PresetError(f"invalid 4-bit nibble for {parameter['id']}")
        return (values[0] << 12) | (values[1] << 8) | (values[2] << 4) | values[3]
    raise PresetError(f"unsupported integer encoding {encoding}")


def decode_parameter(data: list[str], parameter: dict[str, Any]) -> int | str:
    if parameter["encoding"] == "ASCII":
        offset = parameter["offset_int"]
        width = parameter["width"]
        try:
            values = [int(value, 16) for value in data[offset : offset + width]]
        except (TypeError, ValueError) as exc:
            raise PresetError(f"invalid ASCII data for {parameter['id']}") from exc
        if len(values) != width or any(value < 0 or value > 0x7F for value in values):
            raise PresetError(f"invalid ASCII data for {parameter['id']}")
        return "".join(chr(value) for value in values)

    return _raw_integer(data, parameter) - parameter["value_offset"]


def encode_parameter(value: int | str, parameter: dict[str, Any]) -> list[str]:
    parameter_id = parameter["id"]
    encoding = parameter["encoding"]
    if encoding == "ASCII":
        if not isinstance(value, str):
            raise PresetError(f"{parameter_id} must be a string")
        if len(value) > parameter["width"]:
            raise PresetError(f"{parameter_id} exceeds {parameter['width']} characters")
        codes = [ord(char) for char in value]
        if any(code < parameter["minimum"] or code > parameter["maximum"] for code in codes):
            raise PresetError(f"{parameter_id} contains unsupported characters")
        codes.extend([0x20] * (parameter["width"] - len(codes)))
        return [f"{code:02X}" for code in codes]

    if isinstance(value, bool) or not isinstance(value, int):
        raise PresetError(f"{parameter_id} must be an integer")
    if value < parameter["minimum"] or value > parameter["maximum"]:
        raise PresetError(
            f"{parameter_id} value {value} is outside "
            f"{parameter['minimum']}..{parameter['maximum']}"
        )
    raw = value + parameter["value_offset"]
    if encoding == "INTEGER1x7":
        values = [raw]
    elif encoding == "INTEGER2x4":
        values = [(raw >> 4) & 0x0F, raw & 0x0F]
    elif encoding == "INTEGER2x7":
        values = [(raw >> 7) & 0x7F, raw & 0x7F]
    elif encoding == "INTEGER4x4":
        values = [(raw >> 12) & 0x0F, (raw >> 8) & 0x0F, (raw >> 4) & 0x0F, raw & 0x0F]
    else:
        raise PresetError(f"unsupported encoding {encoding} for {parameter_id}")
    return [f"{part:02X}" for part in values]


def validate_block_param_set(
    param_set: dict[str, Any], schema: dict[str, Any], block_set_key: str
) -> None:
    blocks, _ = schema_indexes(schema)
    expected = schema[block_set_key]
    if list(param_set) != expected:
        missing = [path for path in expected if path not in param_set]
        extra = [path for path in param_set if path not in expected]
        if missing or extra:
            raise PresetError(f"paramSet block mismatch; missing={missing}, extra={extra}")
        raise PresetError("paramSet blocks are not in canonical schema order")

    for path in expected:
        data = param_set[path]
        if not isinstance(data, list) or len(data) != blocks[path]["size"]:
            raise PresetError(f"{path} must contain {blocks[path]['size']} bytes")
        for value in data:
            if not isinstance(value, str) or len(value) != 2:
                raise PresetError(f"{path} contains a malformed byte")
            try:
                byte = int(value, 16)
            except ValueError as exc:
                raise PresetError(f"{path} contains a malformed byte") from exc
            if byte > 0x7F:
                raise PresetError(f"{path} contains a non-7-bit byte")


def validate_param_set(param_set: dict[str, Any], schema: dict[str, Any]) -> None:
    validate_block_param_set(param_set, schema, "preset_block_set")


def param_set_to_tone(
    param_set: dict[str, Any],
    schema: dict[str, Any],
    *,
    provenance: dict[str, Any] | None = None,
) -> dict[str, Any]:
    validate_param_set(param_set, schema)
    blocks, groups = schema_indexes(schema)
    parameters: dict[str, dict[str, int | str]] = {}
    tone_name = ""

    for path in schema["preset_block_set"]:
        block = blocks[path]
        group = groups[block["parameter_group"]]
        decoded: dict[str, int | str] = {}
        for parameter in group["parameters"]:
            value = decode_parameter(param_set[path], parameter)
            if path == NAME_BLOCK and parameter["id"] == NAME_PARAMETER:
                tone_name = str(value).rstrip(" ")
            else:
                decoded[parameter["id"]] = value
        if decoded:
            parameters[path] = decoded

    tone: dict[str, Any] = {
        "$schema": "../schema/tone_file.schema.json",
        "format": TONE_FORMAT,
        "formatVersion": TONE_FORMAT_VERSION,
        "device": TSL_DEVICE,
        "toneName": tone_name,
        "description": "",
        "tags": [],
        "provenance": provenance or {},
        "parameters": parameters,
    }
    return tone


def tone_to_param_set(tone: dict[str, Any], schema: dict[str, Any]) -> dict[str, list[str]]:
    required_keys = {
        "format", "formatVersion", "device", "toneName", "description",
        "tags", "provenance", "parameters",
    }
    allowed_keys = required_keys | {"$schema"}
    missing_keys = sorted(required_keys - set(tone))
    extra_keys = sorted(set(tone) - allowed_keys)
    if missing_keys or extra_keys:
        raise PresetError(
            f"tone document shape mismatch; missing={missing_keys}, extra={extra_keys}"
        )
    if tone.get("format") != TONE_FORMAT or tone.get("formatVersion") != TONE_FORMAT_VERSION:
        raise PresetError("unsupported tone-file format or version")
    if tone.get("device") != TSL_DEVICE:
        raise PresetError(f"tone file is not for {TSL_DEVICE}")
    if "$schema" in tone and not isinstance(tone["$schema"], str):
        raise PresetError("$schema must be a string")
    tone_name = tone.get("toneName")
    if not isinstance(tone_name, str):
        raise PresetError("toneName must be a string")
    if not isinstance(tone.get("description"), str):
        raise PresetError("description must be a string")
    tags = tone.get("tags")
    if (
        not isinstance(tags, list)
        or any(not isinstance(tag, str) for tag in tags)
        or len(tags) != len(set(tags))
    ):
        raise PresetError("tags must be an array of unique strings")
    if not isinstance(tone.get("provenance"), dict):
        raise PresetError("provenance must be an object")
    parameters = tone.get("parameters")
    if not isinstance(parameters, dict):
        raise PresetError("parameters must be an object")

    blocks, groups = schema_indexes(schema)
    expected_paths = [path for path in schema["preset_block_set"] if path != NAME_BLOCK]
    if list(parameters) != expected_paths:
        missing = [path for path in expected_paths if path not in parameters]
        extra = [path for path in parameters if path not in expected_paths]
        if missing or extra:
            raise PresetError(f"tone block mismatch; missing={missing}, extra={extra}")
        raise PresetError("tone blocks are not in canonical schema order")

    param_set: dict[str, list[str]] = {}
    for path in schema["preset_block_set"]:
        block = blocks[path]
        group = groups[block["parameter_group"]]
        data = ["00"] * block["size"]
        supplied = parameters.get(path, {})
        expected_ids = [parameter["id"] for parameter in group["parameters"]]

        if path == NAME_BLOCK:
            supplied = {NAME_PARAMETER: tone_name}
        elif not isinstance(supplied, dict):
            raise PresetError(f"{path} must be an object")

        if list(supplied) != expected_ids:
            missing = [parameter_id for parameter_id in expected_ids if parameter_id not in supplied]
            extra = [parameter_id for parameter_id in supplied if parameter_id not in expected_ids]
            if missing or extra:
                raise PresetError(f"{path} parameter mismatch; missing={missing}, extra={extra}")
            raise PresetError(f"{path} parameters are not in canonical schema order")

        for parameter in group["parameters"]:
            encoded = encode_parameter(supplied[parameter["id"]], parameter)
            offset = parameter["offset_int"]
            data[offset : offset + parameter["width"]] = encoded
        param_set[path] = data

    validate_param_set(param_set, schema)
    return param_set


def param_set_to_system(
    param_set: dict[str, Any],
    schema: dict[str, Any],
    *,
    provenance: dict[str, Any] | None = None,
) -> dict[str, Any]:
    validate_block_param_set(param_set, schema, "system_block_set")
    blocks, groups = schema_indexes(schema)
    parameters: dict[str, dict[str, int | str]] = {}
    for path in schema["system_block_set"]:
        group = groups[blocks[path]["parameter_group"]]
        parameters[path] = {
            parameter["id"]: decode_parameter(param_set[path], parameter)
            for parameter in group["parameters"]
        }
    return {
        "$schema": "../schema/system_file.schema.json",
        "format": SYSTEM_FORMAT,
        "formatVersion": SYSTEM_FORMAT_VERSION,
        "device": TSL_DEVICE,
        "description": "",
        "provenance": provenance or {},
        "parameters": parameters,
    }


def system_to_param_set(
    document: dict[str, Any], schema: dict[str, Any]
) -> dict[str, list[str]]:
    required_keys = {
        "format", "formatVersion", "device", "description", "provenance",
        "parameters",
    }
    allowed_keys = required_keys | {"$schema"}
    missing_keys = sorted(required_keys - set(document))
    extra_keys = sorted(set(document) - allowed_keys)
    if missing_keys or extra_keys:
        raise PresetError(
            f"system document shape mismatch; missing={missing_keys}, extra={extra_keys}"
        )
    if (
        document.get("format") != SYSTEM_FORMAT
        or document.get("formatVersion") != SYSTEM_FORMAT_VERSION
    ):
        raise PresetError("unsupported system-settings format or version")
    if document.get("device") != TSL_DEVICE:
        raise PresetError(f"system settings are not for {TSL_DEVICE}")
    if "$schema" in document and not isinstance(document["$schema"], str):
        raise PresetError("$schema must be a string")
    if not isinstance(document.get("description"), str):
        raise PresetError("description must be a string")
    if not isinstance(document.get("provenance"), dict):
        raise PresetError("provenance must be an object")
    parameters = document.get("parameters")
    if not isinstance(parameters, dict):
        raise PresetError("parameters must be an object")

    blocks, groups = schema_indexes(schema)
    expected_paths = schema["system_block_set"]
    if list(parameters) != expected_paths:
        missing = [path for path in expected_paths if path not in parameters]
        extra = [path for path in parameters if path not in expected_paths]
        if missing or extra:
            raise PresetError(
                f"system block mismatch; missing={missing}, extra={extra}"
            )
        raise PresetError("system blocks are not in canonical schema order")

    param_set: dict[str, list[str]] = {}
    for path in expected_paths:
        block = blocks[path]
        group = groups[block["parameter_group"]]
        supplied = parameters[path]
        if not isinstance(supplied, dict):
            raise PresetError(f"{path} must be an object")
        expected_ids = [parameter["id"] for parameter in group["parameters"]]
        if list(supplied) != expected_ids:
            missing = [parameter_id for parameter_id in expected_ids if parameter_id not in supplied]
            extra = [parameter_id for parameter_id in supplied if parameter_id not in expected_ids]
            if missing or extra:
                raise PresetError(
                    f"{path} parameter mismatch; missing={missing}, extra={extra}"
                )
            raise PresetError(f"{path} parameters are not in canonical schema order")

        data = ["00"] * block["size"]
        for parameter in group["parameters"]:
            encoded = encode_parameter(supplied[parameter["id"]], parameter)
            offset = parameter["offset_int"]
            data[offset : offset + parameter["width"]] = encoded
        param_set[path] = data

    validate_block_param_set(param_set, schema, "system_block_set")
    return param_set


def system_snapshot_to_document(
    snapshot: dict[str, Any], schema: dict[str, Any], schema_path: Path
) -> dict[str, Any]:
    if snapshot.get("format") != "katana-gen3-system-snapshot":
        raise PresetError("input is not a Katana Gen 3 system snapshot")
    try:
        captured = snapshot["system"]["paramSet"]
    except (KeyError, TypeError) as exc:
        raise PresetError("snapshot has no system paramSet") from exc
    if not isinstance(captured, dict):
        raise PresetError("snapshot system paramSet is not an object")
    missing = [path for path in schema["system_block_set"] if path not in captured]
    if missing:
        raise PresetError(f"system snapshot is missing blocks: {missing}")
    # Deliberately drop protocol-known, product-excluded blocks such as Power
    # Control when importing an older or external raw capture.
    param_set = {
        path: captured[path] for path in schema["system_block_set"]
    }
    provenance = {
        "kind": "amp-system-snapshot",
        "capturedAtUtc": snapshot.get("capturedAtUtc", ""),
        "schemaSha256": schema_hash(schema_path),
    }
    return param_set_to_system(param_set, schema, provenance=provenance)


def snapshot_to_tone(snapshot: dict[str, Any], schema: dict[str, Any], schema_path: Path) -> dict[str, Any]:
    if snapshot.get("format") != "katana-gen3-current-patch-snapshot":
        raise PresetError("input is not a Katana Gen 3 current-patch snapshot")
    try:
        param_set = snapshot["patch"]["paramSet"]
    except (KeyError, TypeError) as exc:
        raise PresetError("snapshot has no patch paramSet") from exc

    provenance = {
        "kind": "amp-snapshot",
        "capturedAtUtc": snapshot.get("capturedAtUtc", ""),
        "sourcePatch": snapshot.get("currentPatchLabel", ""),
        "schemaSha256": schema_hash(schema_path),
    }
    return param_set_to_tone(param_set, schema, provenance=provenance)


def tone_to_tsl(tone: dict[str, Any], schema: dict[str, Any], liveset_name: str | None) -> dict[str, Any]:
    param_set = tone_to_param_set(tone, schema)
    name = liveset_name if liveset_name is not None else tone["toneName"]
    if not name:
        name = "Katana Gen 3 tones"
    return {
        "name": name[:64],
        "formatRev": TSL_FORMAT_REVISION,
        "device": TSL_DEVICE,
        "data": [[{
            "memo": {"memo": tone.get("description", ""), "isToneCentralPatch": False},
            "paramSet": param_set,
        }]],
    }


def tsl_patch(tsl: dict[str, Any], patch_index: int) -> dict[str, Any]:
    if tsl.get("device") != TSL_DEVICE or tsl.get("formatRev") != TSL_FORMAT_REVISION:
        raise PresetError("unsupported Tone Studio device or liveset revision")
    try:
        patches = tsl["data"][0]
        patch = patches[patch_index]
        param_set = patch["paramSet"]
    except (KeyError, IndexError, TypeError) as exc:
        raise PresetError(f"liveset has no patch at index {patch_index}") from exc
    if not isinstance(param_set, dict):
        raise PresetError("liveset patch paramSet must be an object")
    return patch


def tsl_to_tone(
    tsl: dict[str, Any],
    schema: dict[str, Any],
    schema_path: Path,
    patch_index: int,
) -> dict[str, Any]:
    patch = tsl_patch(tsl, patch_index)
    provenance = {
        "kind": "tone-studio-liveset",
        "livesetName": tsl.get("name", ""),
        "patchIndex": patch_index,
        "schemaSha256": schema_hash(schema_path),
    }
    tone = param_set_to_tone(patch["paramSet"], schema, provenance=provenance)
    memo = patch.get("memo", "")
    if isinstance(memo, dict):
        memo = memo.get("memo", "")
    if isinstance(memo, str):
        tone["description"] = memo
    return tone


def document_param_set(
    document: dict[str, Any], schema: dict[str, Any], schema_path: Path
) -> tuple[dict[str, list[str]], str]:
    if document.get("format") == "katana-gen3-current-patch-snapshot":
        try:
            result = document["patch"]["paramSet"]
        except (KeyError, TypeError) as exc:
            raise PresetError("snapshot has no patch paramSet") from exc
        validate_param_set(result, schema)
        return result, "preset_block_set"
    if document.get("format") == "katana-gen3-system-snapshot":
        try:
            result = document["system"]["paramSet"]
        except (KeyError, TypeError) as exc:
            raise PresetError("snapshot has no system paramSet") from exc
        validate_block_param_set(result, schema, "system_block_set")
        return result, "system_block_set"
    if document.get("format") == TONE_FORMAT:
        return tone_to_param_set(document, schema), "preset_block_set"
    if document.get("format") == SYSTEM_FORMAT:
        return system_to_param_set(document, schema), "system_block_set"
    if document.get("device") == TSL_DEVICE and "data" in document:
        result = tsl_patch(document, 0)["paramSet"]
        validate_param_set(result, schema)
        return result, "preset_block_set"
    raise PresetError("unsupported document type")


def extract_param_set(
    document: dict[str, Any], schema: dict[str, Any], schema_path: Path
) -> dict[str, list[str]]:
    return document_param_set(document, schema, schema_path)[0]


def decode_document(
    document: dict[str, Any], schema: dict[str, Any], schema_path: Path
) -> dict[str, dict[str, int | str]]:
    param_set, block_set_key = document_param_set(document, schema, schema_path)
    blocks, groups = schema_indexes(schema)
    decoded: dict[str, dict[str, int | str]] = {}
    for path in schema[block_set_key]:
        group = groups[blocks[path]["parameter_group"]]
        decoded[path] = {
            parameter["id"]: decode_parameter(param_set[path], parameter)
            for parameter in group["parameters"]
        }
    return decoded


def parameter_metadata(schema: dict[str, Any]) -> dict[tuple[str, str], dict[str, Any]]:
    blocks, groups = schema_indexes(schema)
    return {
        (block["path"], parameter["id"]): parameter
        for block in schema["blocks"]
        for parameter in groups[block["parameter_group"]]["parameters"]
    }


def matching_parameters(
    decoded: dict[str, dict[str, int | str]], match: str | None
) -> list[tuple[str, str, int | str]]:
    needle = match.casefold() if match else ""
    return [
        (block, parameter, value)
        for block, parameters in decoded.items()
        for parameter, value in parameters.items()
        if not needle or needle in f"{block} {parameter}".casefold()
    ]


def format_value(parameter_id: str, value: int | str) -> str:
    if isinstance(value, str):
        return json.dumps(value.rstrip(" "))
    label = ENUM_LABELS.get(parameter_id, {}).get(value)
    if parameter_id in {
        "PRMID_SYSTEM_USB_COM_OUT_LEV",
        "PRMID_SYSTEM_USB_COM_MIX_LEV",
        "PRMID_SYSTEM_USB_COM_2_OUT_LEV",
    }:
        label = f"{value * 2}%"
    elif parameter_id in {
        "PRMID_SYSTEM_USB_COM_INPUT_LEVEL",
        "PRMID_SYSTEM_POWERAMPIN_LEVEL",
    }:
        label = f"{value} dB"
    return f"{value} ({label})" if label else str(value)


def set_document_parameter(
    document: dict[str, Any], block: str, parameter: str, value: int | str,
    schema: dict[str, Any]
) -> None:
    if (
        document.get("format") == TONE_FORMAT
        and block == NAME_BLOCK
        and parameter == NAME_PARAMETER
    ):
        document["toneName"] = value
    else:
        try:
            existing = document["parameters"][block]
        except (KeyError, TypeError) as exc:
            raise PresetError(f"document has no block {block}") from exc
        if parameter not in existing:
            raise PresetError(f"{block} has no parameter {parameter}")
        existing[parameter] = value
    if document.get("format") == TONE_FORMAT:
        tone_to_param_set(document, schema)
    elif document.get("format") == SYSTEM_FORMAT:
        system_to_param_set(document, schema)
    else:
        raise PresetError("set requires an editable tone or system-settings file")


def set_tone_parameter(
    tone: dict[str, Any], block: str, parameter: str, value: int | str,
    schema: dict[str, Any]
) -> None:
    set_document_parameter(tone, block, parameter, value, schema)


def resolve_chain(
    decoded: dict[str, dict[str, int | str]]
) -> tuple[list[str], dict[str, int]]:
    try:
        selectors = {
            "pattern": int(decoded["PATCH%OTHER"]["PRMID_PATCH_OTHER_CHAIN"]),
            "pedalFxPosition": int(
                decoded["PATCH%PEDALFX_COM"]["PRMID_PATCH_PEDALFX_COM_POSITION"]
            ),
            "sendReturnPosition": int(
                decoded["PATCH%SENDRETURN"]["PRMID_PATCH_SENDRETURN_POSITION"]
            ),
            "eq1Position": int(
                decoded["PATCH%EQ_EACH(1)"]["PRMID_PATCH_EQ_EACH_POSITION"]
            ),
            "eq2Position": int(
                decoded["PATCH%EQ_EACH(2)"]["PRMID_PATCH_EQ_EACH_POSITION"]
            ),
        }
    except (KeyError, TypeError, ValueError) as exc:
        raise PresetError("document does not contain a complete tone chain") from exc

    pattern = selectors["pattern"]
    pedal_position = selectors["pedalFxPosition"]
    send_return_position = selectors["sendReturnPosition"]
    eq1_position = selectors["eq1Position"]
    eq2_position = selectors["eq2Position"]
    if pattern not in range(9):
        raise PresetError(f"unsupported chain pattern {pattern}")
    if pedal_position not in (0, 1):
        raise PresetError(f"unsupported Pedal FX position {pedal_position}")
    if send_return_position not in (0, 1, 2):
        raise PresetError(f"unsupported Send/Return position {send_return_position}")
    if eq1_position not in (0, 1) or eq2_position not in (0, 1):
        raise PresetError("unsupported EQ position")

    chain = list(CHAIN_BASE_PATTERNS[pattern])
    if pedal_position == 0:
        chain.insert(0, "PEDAL FX")
    else:
        chain.insert(chain.index("AMP") + 1, "PEDAL FX")

    if send_return_position == 0:
        chain.insert(chain.index("FV") + 1, "SEND/RETURN")
    elif send_return_position == 1:
        chain.append("SEND/RETURN")
    else:
        anchor = "PEDAL FX" if pedal_position == 1 else "AMP"
        chain.insert(chain.index(anchor) + 1, "SEND/RETURN")

    eq_flow = {
        (0, 0): ["EQ1", "EQ2", "AMP"],
        (1, 1): ["AMP", "EQ1", "EQ2"],
        (0, 1): ["EQ1", "AMP", "EQ2"],
        (1, 0): ["EQ2", "AMP", "EQ1"],
    }[(eq1_position, eq2_position)]
    amp_index = chain.index("AMP")
    chain[amp_index : amp_index + 1] = eq_flow
    return chain, selectors


def compare_param_sets(left: dict[str, list[str]], right: dict[str, list[str]]) -> list[str]:
    differences: list[str] = []
    for path in left:
        if path not in right:
            differences.append(f"{path}: missing from right")
            continue
        if len(left[path]) != len(right[path]):
            differences.append(f"{path}: size {len(left[path])} != {len(right[path])}")
            continue
        for offset, (a, b) in enumerate(zip(left[path], right[path])):
            if a.upper() != b.upper():
                differences.append(f"{path}+0x{offset:04X}: {a.upper()} != {b.upper()}")
    for path in right:
        if path not in left:
            differences.append(f"{path}: missing from left")
    return differences


def default_schema_path() -> Path:
    return Path(__file__).resolve().parents[1] / "schema" / "katana_gen3.json"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--schema", type=Path, default=default_schema_path())
    commands = parser.add_subparsers(dest="command", required=True)

    from_snapshot = commands.add_parser("from-snapshot", help="decode an amp snapshot to editable tone JSON")
    from_snapshot.add_argument("input", type=Path)
    from_snapshot.add_argument("output", type=Path)

    from_system_snapshot = commands.add_parser(
        "from-system-snapshot",
        help="decode a read-only amp SYSTEM snapshot to editable JSON",
    )
    from_system_snapshot.add_argument("input", type=Path)
    from_system_snapshot.add_argument("output", type=Path)

    from_tsl = commands.add_parser("from-tsl", help="decode a Tone Studio .tsl patch to editable tone JSON")
    from_tsl.add_argument("input", type=Path)
    from_tsl.add_argument("output", type=Path)
    from_tsl.add_argument("--patch", type=int, default=0)

    to_tsl = commands.add_parser("to-tsl", help="encode editable tone JSON as a Tone Studio liveset")
    to_tsl.add_argument("input", type=Path)
    to_tsl.add_argument("output", type=Path)
    to_tsl.add_argument("--liveset-name")
    to_tsl.add_argument("--pretty", action="store_true")

    validate = commands.add_parser(
        "validate", help="validate an editable tone or system-settings JSON file"
    )
    validate.add_argument("input", type=Path)

    compare = commands.add_parser("compare", help="compare preset bytes across snapshot, tone, or .tsl files")
    compare.add_argument("left", type=Path)
    compare.add_argument("right", type=Path)

    inspect = commands.add_parser(
        "inspect", help="show decoded logical values, ranges, and known enum labels"
    )
    inspect.add_argument("input", type=Path)
    inspect.add_argument("--match", help="case-insensitive block or parameter filter")

    diff = commands.add_parser("diff", help="show logical parameter differences")
    diff.add_argument("left", type=Path)
    diff.add_argument("right", type=Path)
    diff.add_argument("--match", help="case-insensitive block or parameter filter")

    set_value = commands.add_parser(
        "set", help="change one named value in an editable document"
    )
    set_value.add_argument("input", type=Path)
    set_value.add_argument("output", type=Path)
    set_value.add_argument("block")
    set_value.add_argument("parameter")
    set_value.add_argument("value")

    chain = commands.add_parser(
        "chain", help="resolve the constrained Tone Studio effect-chain order"
    )
    chain.add_argument("input", type=Path)
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        schema = load_json(args.schema)
        if args.command == "from-snapshot":
            tone = snapshot_to_tone(load_json(args.input), schema, args.schema)
            write_json(args.output, tone, pretty=True)
            print(f"wrote editable tone: {args.output}")
        elif args.command == "from-system-snapshot":
            system = system_snapshot_to_document(
                load_json(args.input), schema, args.schema
            )
            write_json(args.output, system, pretty=True)
            print(f"wrote editable system settings: {args.output}")
        elif args.command == "from-tsl":
            tone = tsl_to_tone(load_json(args.input), schema, args.schema, args.patch)
            write_json(args.output, tone, pretty=True)
            print(f"wrote editable tone: {args.output}")
        elif args.command == "to-tsl":
            tsl = tone_to_tsl(load_json(args.input), schema, args.liveset_name)
            write_json(args.output, tsl, pretty=args.pretty)
            print(f"wrote Tone Studio liveset: {args.output}")
        elif args.command == "validate":
            document = load_json(args.input)
            if document.get("format") == TONE_FORMAT:
                tone_to_param_set(document, schema)
                kind = "tone"
            elif document.get("format") == SYSTEM_FORMAT:
                system_to_param_set(document, schema)
                kind = "system settings"
            else:
                raise PresetError("validate requires an editable tone or system file")
            print(f"valid editable {kind}: {args.input}")
        elif args.command == "compare":
            left = extract_param_set(load_json(args.left), schema, args.schema)
            right = extract_param_set(load_json(args.right), schema, args.schema)
            differences = compare_param_sets(left, right)
            if differences:
                print("parameter payloads differ:", file=sys.stderr)
                for difference in differences[:100]:
                    print(f"  {difference}", file=sys.stderr)
                if len(differences) > 100:
                    print(f"  ... {len(differences) - 100} more", file=sys.stderr)
                return 1
            print("parameter payloads are byte-identical")
        elif args.command == "inspect":
            decoded = decode_document(load_json(args.input), schema, args.schema)
            metadata = parameter_metadata(schema)
            matches = matching_parameters(decoded, args.match)
            for block, parameter, value in matches:
                definition = metadata[(block, parameter)]
                if definition["encoding"] == "ASCII":
                    constraint = f"ASCII, max {definition['width']} chars"
                else:
                    constraint = f"{definition['minimum']}..{definition['maximum']}"
                print(
                    f"{block} / {parameter} = {format_value(parameter, value)} "
                    f"[{constraint}]"
                )
            print(f"{len(matches)} parameter(s)")
        elif args.command == "diff":
            left_decoded = decode_document(load_json(args.left), schema, args.schema)
            right_decoded = decode_document(load_json(args.right), schema, args.schema)
            left_values = {
                (block, parameter): value
                for block, parameters in left_decoded.items()
                for parameter, value in parameters.items()
            }
            right_values = {
                (block, parameter): value
                for block, parameters in right_decoded.items()
                for parameter, value in parameters.items()
            }
            needle = args.match.casefold() if args.match else ""
            keys = sorted(set(left_values) | set(right_values))
            differences = 0
            for block, parameter in keys:
                if needle and needle not in f"{block} {parameter}".casefold():
                    continue
                left_value = left_values.get((block, parameter), "<missing>")
                right_value = right_values.get((block, parameter), "<missing>")
                if left_value != right_value:
                    print(
                        f"{block} / {parameter}: "
                        f"{format_value(parameter, left_value)} -> "
                        f"{format_value(parameter, right_value)}"
                    )
                    differences += 1
            print(f"{differences} changed parameter(s)")
        elif args.command == "set":
            document = load_json(args.input)
            try:
                value = json.loads(args.value)
            except json.JSONDecodeError:
                value = args.value
            set_document_parameter(
                document, args.block, args.parameter, value, schema
            )
            write_json(args.output, document, pretty=True)
            print(f"wrote edited document: {args.output}")
        elif args.command == "chain":
            decoded = decode_document(load_json(args.input), schema, args.schema)
            resolved, selectors = resolve_chain(decoded)
            print(" -> ".join(resolved))
            print(
                "selectors: "
                + ", ".join(f"{key}={value}" for key, value in selectors.items())
            )
        return 0
    except PresetError as exc:
        parser.error(str(exc))
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
