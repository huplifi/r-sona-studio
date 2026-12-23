"""Classified forensic parameter catalog generated from the protocol schema."""

from __future__ import annotations

import copy
from collections import Counter
from typing import Any

try:  # Package import in tests; direct import when run as service/catalog.py.
    from .policy import (  # type: ignore[import-not-found]
        KATANA_100_UNSUPPORTED_TONE_BLOCKS,
        POWER_CONTROL_BLOCK,
        controller_parameter_catalog,
    )
except ImportError:
    from policy import (  # type: ignore[no-redef]
        KATANA_100_UNSUPPORTED_TONE_BLOCKS,
        POWER_CONTROL_BLOCK,
        controller_parameter_catalog,
    )

import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import preset_tool  # noqa: E402


CATALOG_FORMAT = "katana-gen3-parameter-catalog"
CATALOG_VERSION = 1


class ParameterCatalog:
    def __init__(self, schema: dict[str, Any], schema_sha256: str) -> None:
        self.schema = schema
        self.schema_sha256 = schema_sha256
        self._controller_targets = set(controller_parameter_catalog(schema))
        self._document = self._build()

    def document(self) -> dict[str, Any]:
        return copy.deepcopy(self._document)

    def summary(self) -> dict[str, Any]:
        return copy.deepcopy(self._document["summary"])

    def _build(self) -> dict[str, Any]:
        groups = self.schema["parameter_groups"]
        editor_sets = {
            name: set(paths)
            for name, paths in self.schema.get("editor_block_sets", {}).items()
        }
        preset = set(self.schema["preset_block_set"])
        known_system = set(self.schema["known_system_block_set"])
        safe_system = set(self.schema["system_block_set"])
        stored_names = editor_sets.get("patchname", set())
        status = editor_sets.get("status", set())
        setup = editor_sets.get("setup", set())

        entries: list[dict[str, Any]] = []
        for block in self.schema["blocks"]:
            path = block["path"]
            scope, classification, product_supported, editable, write_policy = (
                self._classify_block(
                    path,
                    preset=preset,
                    known_system=known_system,
                    safe_system=safe_system,
                    stored_names=stored_names,
                    status=status,
                    setup=setup,
                )
            )
            group_id = block["parameter_group"]
            for parameter in groups[group_id]["parameters"]:
                parameter_id = parameter["id"]
                read_only = "READONLY" in path or "READONLY" in parameter_id
                entry_editable = editable and not read_only
                entry_classification = "read-only" if read_only else classification
                if path == POWER_CONTROL_BLOCK:
                    ui_requirement = "safety-excluded-inspect-only"
                elif entry_editable:
                    ui_requirement = "editable-path-required"
                else:
                    ui_requirement = "inspect-path-required"
                labels = preset_tool.ENUM_LABELS.get(parameter_id, {})
                entries.append({
                    "key": f"{path}/{parameter_id}",
                    "block": path,
                    "parameter": parameter_id,
                    "parameterGroup": group_id,
                    "scope": scope,
                    "classification": entry_classification,
                    "productSupported": product_supported,
                    "editableDocument": entry_editable,
                    "deviceWritePolicy": "not-editable" if read_only else write_policy,
                    "controllerEligible": (path, parameter_id) in self._controller_targets,
                    "uiRequirement": ui_requirement,
                    "blockAddress": block["address"],
                    "localOffset": parameter["offset"],
                    "encoding": parameter["encoding"],
                    "width": parameter["width"],
                    "valueOffset": parameter["value_offset"],
                    "initial": parameter["initial"],
                    "minimum": parameter["minimum"],
                    "maximum": parameter["maximum"],
                    "enumValues": [
                        {"value": value, "label": label}
                        for value, label in sorted(labels.items())
                    ],
                    "evidence": ["APP-EXTRACTED"],
                    "humanSemantics": "partial-or-pending",
                    "modelGate": "unclassified",
                })

        scope_counts = Counter(entry["scope"] for entry in entries)
        class_counts = Counter(entry["classification"] for entry in entries)
        ui_counts = Counter(entry["uiRequirement"] for entry in entries)
        return {
            "format": CATALOG_FORMAT,
            "formatVersion": CATALOG_VERSION,
            "schemaSha256": self.schema_sha256,
            "device": self.schema["device"]["name"],
            "summary": {
                "parameterInstances": len(entries),
                "parameterDefinitions": sum(
                    len(group["parameters"])
                    for group in groups.values()
                ),
                "scopeCounts": dict(sorted(scope_counts.items())),
                "classificationCounts": dict(sorted(class_counts.items())),
                "uiRequirementCounts": dict(sorted(ui_counts.items())),
                "controllerEligible": sum(
                    1 for entry in entries if entry["controllerEligible"]
                ),
                "unclassifiedUiEntries": sum(
                    1 for entry in entries if not entry["uiRequirement"]
                ),
            },
            "entries": entries,
        }

    @staticmethod
    def _classify_block(
        path: str,
        *,
        preset: set[str],
        known_system: set[str],
        safe_system: set[str],
        stored_names: set[str],
        status: set[str],
        setup: set[str],
    ) -> tuple[str, str, bool, bool, str]:
        if path in preset:
            if path in KATANA_100_UNSUPPORTED_TONE_BLOCKS:
                return "tone", "model-superset", False, False, "not-editable"
            return "tone", "editable", True, True, "preview-gated"
        if path in known_system:
            if path == POWER_CONTROL_BLOCK:
                return "system", "safety-excluded", False, False, "forbidden"
            if path in safe_system:
                return "system", "system-write-gated", True, True, "disabled"
        if path in stored_names:
            return "amp-memory", "read-only-index", False, False, "not-editable"
        if path in status:
            return "runtime", "read-only-status", False, False, "not-editable"
        if path in setup:
            return "device-setup", "selection-state", False, False, "action-gated"
        if path.startswith("TEMP%"):
            return "runtime", "physical-knob-mirror", False, False, "not-editable"
        if path.startswith("COMMAND%"):
            return "command", "command-only", False, False, "forbidden"
        return "protocol", "unclassified-protocol", False, False, "forbidden"
