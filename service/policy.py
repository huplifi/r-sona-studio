"""Shared product safety policy for editable and controller targets.

The forensic schema describes more than the product may write. Presence in the
schema is never sufficient authority for a controller or device operation.
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import preset_tool  # noqa: E402


POWER_CONTROL_BLOCK = "SYSTEM%POWERADJUST"
KATANA_100_UNSUPPORTED_TONE_BLOCKS = frozenset({
    "PATCH%SOLO_DELAY",
    "PATCH%PATCH_KNOB_SOLO_DELAY_READONLY",
})
INTEGER_ENCODINGS = {"INTEGER1x7", "INTEGER2x4", "INTEGER2x7", "INTEGER4x4"}


class TargetPolicyError(ValueError):
    """A target exists in the protocol but is not eligible for this operation."""


def controller_parameter_catalog(
    schema: dict[str, Any],
) -> dict[tuple[str, str], dict[str, Any]]:
    """Return numeric, editable current-tone targets approved for controller POC use."""

    all_parameters = preset_tool.parameter_metadata(schema)
    preset_blocks = set(schema.get("preset_block_set", []))
    return {
        (block, parameter): metadata
        for (block, parameter), metadata in all_parameters.items()
        if block in preset_blocks
        and block not in KATANA_100_UNSUPPORTED_TONE_BLOCKS
        and "READONLY" not in block
        and not parameter.startswith("CMDID_")
        and metadata.get("encoding") in INTEGER_ENCODINGS
    }


def require_controller_parameter(
    catalog: dict[tuple[str, str], dict[str, Any]],
    block: object,
    parameter: object,
) -> dict[str, Any]:
    if not isinstance(block, str) or not isinstance(parameter, str):
        raise TargetPolicyError("controller parameter target IDs must be strings")
    metadata = catalog.get((block, parameter))
    if metadata is None:
        raise TargetPolicyError(
            f"parameter is not an approved controller target: {(block, parameter)}"
        )
    return metadata


def require_exact_parameter_value(
    metadata: dict[str, Any], value: object, *, label: str
) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise TargetPolicyError(f"{label} must be an exact integer")
    minimum = int(metadata["minimum"])
    maximum = int(metadata["maximum"])
    if value < minimum or value > maximum:
        raise TargetPolicyError(
            f"{label} must be in the verified range {minimum}..{maximum}"
        )
    return value
