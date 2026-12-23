"""Validated human semantics layered over the extracted protocol catalog.

The protocol schema owns addresses, ranges, and canonical values.  This module
adds labels, presentation hints, and algorithm gates without becoming another
owner of tone state.  A semantic family is accepted only when it covers every
parameter in its schema group and agrees exactly with the extracted ranges.
"""

from __future__ import annotations

import copy
import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any


SEMANTICS_FORMAT = "katana-gen3-human-semantics"
SEMANTICS_VERSION = 1


class SemanticRegistryError(ValueError):
    """Raised when semantic claims disagree with the forensic catalog."""


class SemanticRegistry:
    def __init__(self, document: Mapping[str, Any]) -> None:
        if not isinstance(document, Mapping):
            raise SemanticRegistryError("semantic registry must be an object")
        self._document = copy.deepcopy(dict(document))
        if self._document.get("format") != SEMANTICS_FORMAT:
            raise SemanticRegistryError("unsupported semantic registry format")
        if self._document.get("formatVersion") != SEMANTICS_VERSION:
            raise SemanticRegistryError("unsupported semantic registry version")
        if not isinstance(self._document.get("families"), list):
            raise SemanticRegistryError("semantic registry has no families list")
        if not isinstance(self._document.get("sources"), list):
            raise SemanticRegistryError("semantic registry has no sources list")

    @classmethod
    def load(cls, path: Path) -> "SemanticRegistry":
        try:
            document = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise SemanticRegistryError(
                f"cannot load semantic registry {path}: {exc}"
            ) from exc
        return cls(document)

    def overlays(
        self, catalog: Mapping[str, Any]
    ) -> tuple[dict[str, dict[str, Any]], dict[str, Any]]:
        """Validate against ``catalog`` and return immutable control overlays."""

        if self._document.get("schemaSha256") != catalog.get("schemaSha256"):
            raise SemanticRegistryError(
                "semantic registry schema hash does not match parameter catalog"
            )
        entries = catalog.get("entries")
        if not isinstance(entries, list):
            raise SemanticRegistryError("parameter catalog has no entries list")
        entry_by_key = {
            entry["key"]: entry
            for entry in entries
            if isinstance(entry, Mapping) and isinstance(entry.get("key"), str)
        }
        if len(entry_by_key) != len(entries):
            raise SemanticRegistryError("parameter catalog keys are incomplete or duplicate")

        source_ids = self._source_ids()
        overlays: dict[str, dict[str, Any]] = {}
        family_summaries: list[dict[str, Any]] = []
        seen_family_ids: set[str] = set()
        for family in self._document["families"]:
            if (
                isinstance(family, Mapping)
                and family.get("kind") == "assignment-matrix"
            ):
                family_overlays, summary = self._assignment_matrix_overlays(
                    family, entry_by_key, source_ids
                )
            elif isinstance(family, Mapping) and family.get("kind") == "flat":
                family_overlays, summary = self._flat_family_overlays(
                    family, entry_by_key, source_ids
                )
            else:
                family_overlays, summary = self._family_overlays(
                    family, entry_by_key, source_ids
                )
            family_id = summary["id"]
            if family_id in seen_family_ids:
                raise SemanticRegistryError(f"duplicate semantic family: {family_id}")
            seen_family_ids.add(family_id)
            duplicate_keys = sorted(set(overlays) & set(family_overlays))
            if duplicate_keys:
                raise SemanticRegistryError(
                    f"semantic families overlap controls: {duplicate_keys}"
                )
            overlays.update(family_overlays)
            family_summaries.append(summary)

        metadata = {
            "format": self._document["format"],
            "formatVersion": self._document["formatVersion"],
            "schemaSha256": self._document["schemaSha256"],
            "sources": copy.deepcopy(self._document["sources"]),
            "families": family_summaries,
            "completeControls": len(overlays),
            "completeHumanSemanticControls": sum(
                overlay["semantics"]["humanSemantics"] == "complete"
                for overlay in overlays.values()
            ),
            "completeModelGateControls": sum(
                overlay["semantics"]["modelGate"] == "complete"
                for overlay in overlays.values()
            ),
        }
        return copy.deepcopy(overlays), metadata

    def _source_ids(self) -> set[str]:
        result: set[str] = set()
        for source in self._document["sources"]:
            if not isinstance(source, Mapping) or not isinstance(source.get("id"), str):
                raise SemanticRegistryError("every semantic source requires an id")
            source_id = source["id"]
            if source_id in result:
                raise SemanticRegistryError(f"duplicate semantic source: {source_id}")
            result.add(source_id)
        return result

    @staticmethod
    def _flat_family_overlays(
        family: Any,
        entry_by_key: Mapping[str, Mapping[str, Any]],
        known_source_ids: set[str],
    ) -> tuple[dict[str, dict[str, Any]], dict[str, Any]]:
        """Validate a complete family whose controls have no model selector."""

        if not isinstance(family, Mapping):
            raise SemanticRegistryError("semantic family must be an object")
        required = {
            "id", "label", "parameterGroup", "blockTemplate", "slots",
            "sourceIds", "parameters",
        }
        missing = sorted(required - set(family))
        if missing:
            raise SemanticRegistryError(
                f"flat semantic family {family.get('id', '<unknown>')} missing {missing}"
            )
        family_id = family["id"]
        if not isinstance(family_id, str) or not family_id:
            raise SemanticRegistryError("flat semantic family id must be non-empty")
        slots = family["slots"]
        if (
            not isinstance(slots, list) or not slots
            or any(not isinstance(slot, int) for slot in slots)
            or len(slots) != len(set(slots))
        ):
            raise SemanticRegistryError(
                f"flat family {family_id} requires unique integer slots"
            )
        block_template = family["blockTemplate"]
        if (
            not isinstance(block_template, str) or not block_template
            or "{slot}" not in block_template and len(slots) != 1
        ):
            raise SemanticRegistryError(
                f"flat family {family_id} has invalid blockTemplate"
            )
        source_ids = family["sourceIds"]
        if (
            not isinstance(source_ids, list) or not source_ids
            or any(not isinstance(item, str) for item in source_ids)
            or len(source_ids) != len(set(source_ids))
        ):
            raise SemanticRegistryError(f"flat family {family_id} has invalid sourceIds")
        unknown_sources = sorted(set(source_ids) - known_source_ids)
        if unknown_sources:
            raise SemanticRegistryError(
                f"flat family {family_id} references unknown sources: {unknown_sources}"
            )

        parameter_specs = family["parameters"]
        if not isinstance(parameter_specs, list) or not parameter_specs:
            raise SemanticRegistryError(f"flat family {family_id} has no parameters")
        spec_by_id: dict[str, Mapping[str, Any]] = {}
        for spec in parameter_specs:
            if not isinstance(spec, Mapping) or not isinstance(spec.get("id"), str):
                raise SemanticRegistryError(
                    f"flat family {family_id} has an invalid parameter descriptor"
                )
            if spec["id"] in spec_by_id:
                raise SemanticRegistryError(
                    f"flat family {family_id} duplicates parameter {spec['id']}"
                )
            spec_by_id[spec["id"]] = spec
        group = family["parameterGroup"]
        group_parameter_ids = {
            entry["parameter"] for entry in entry_by_key.values()
            if entry.get("parameterGroup") == group
        }
        if set(spec_by_id) != group_parameter_ids:
            raise SemanticRegistryError(
                f"flat family {family_id} is not complete; "
                f"missing={sorted(group_parameter_ids - set(spec_by_id))}, "
                f"extra={sorted(set(spec_by_id) - group_parameter_ids)}"
            )

        human_semantics = family.get("humanSemantics", "complete")
        label_source = family.get("labelSource", "official-semantics")
        result: dict[str, dict[str, Any]] = {}
        for slot in slots:
            block = block_template.format(slot=slot)
            for parameter_id, spec in spec_by_id.items():
                key = f"{block}/{parameter_id}"
                entry = entry_by_key.get(key)
                if entry is None or entry.get("parameterGroup") != group:
                    raise SemanticRegistryError(
                        f"flat family {family_id} parameter does not exist: {key}"
                    )
                for bound in ("minimum", "maximum"):
                    if bound in spec and spec[bound] != entry[bound]:
                        raise SemanticRegistryError(
                            f"flat family {family_id} {parameter_id} {bound} disagrees with schema"
                        )
                control_enums = copy.deepcopy(
                    spec.get("enumValues", entry.get("enumValues", []))
                )
                if control_enums and {
                    item.get("value") for item in control_enums if isinstance(item, Mapping)
                } != set(range(entry["minimum"], entry["maximum"] + 1)):
                    raise SemanticRegistryError(
                        f"flat family {family_id} {parameter_id} enum is incomplete"
                    )
                result[key] = {
                    "editor": {
                        "kind": spec.get("editorKind", "number"),
                        "source": "human-semantics",
                        "label": spec.get("label", parameter_id),
                        "labelSource": label_source,
                        "description": spec.get("summary"),
                        "role": spec.get("role"),
                        "display": copy.deepcopy(spec.get("display", {})),
                        "enumValues": control_enums,
                        "enumCoverage": "complete" if control_enums else "none",
                    },
                    "semantics": {
                        "humanSemantics": human_semantics,
                        "modelGate": "complete",
                        "gateResolution": "complete",
                        "family": family_id,
                        "sourceIds": copy.deepcopy(source_ids),
                        "gate": {
                            "kind": "always-applicable",
                            "family": family_id,
                            "applicability": "always",
                        },
                    },
                }
        return result, {
            "id": family_id,
            "label": family["label"],
            "kind": "flat",
            "parameterGroup": group,
            "selectorBlockTemplate": None,
            "selectorOverlay": False,
            "slots": copy.deepcopy(slots),
            "algorithms": 0,
            "detailParametersPerSlot": len(spec_by_id),
            "parametersPerSlot": len(spec_by_id),
            "controls": len(result),
            "coverage": human_semantics,
            "modelGateCoverage": "complete",
        }

    @staticmethod
    def _assignment_matrix_overlays(
        family: Any,
        entry_by_key: Mapping[str, Mapping[str, Any]],
        known_source_ids: set[str],
    ) -> tuple[dict[str, dict[str, Any]], dict[str, Any]]:
        """Validate controller target matrices with selector-dependent bounds.

        The amp stores one target selector for every supported effect model and,
        for expression pedals, one minimum and maximum value beside it.  Only a
        subset is active at once.  The generated family therefore carries an
        explicit boolean selector expression for each matrix row and a dynamic
        editor contract for each bound.  The broad schema range remains the
        wire fallback; the dynamic cases describe the audible parameter's
        canonical range, value offset, enum labels, and display format.
        """

        if not isinstance(family, Mapping):
            raise SemanticRegistryError("assignment matrix family must be an object")
        required = {"id", "label", "sourceIds", "targets", "instances"}
        missing = sorted(required - set(family))
        if missing:
            raise SemanticRegistryError(
                f"assignment matrix {family.get('id', '<unknown>')} missing {missing}"
            )
        family_id = family["id"]
        if not isinstance(family_id, str) or not family_id:
            raise SemanticRegistryError("assignment matrix id must be non-empty")
        source_ids = family["sourceIds"]
        if (
            not isinstance(source_ids, list)
            or not source_ids
            or any(not isinstance(item, str) for item in source_ids)
            or len(source_ids) != len(set(source_ids))
        ):
            raise SemanticRegistryError(
                f"assignment matrix {family_id} has invalid sourceIds"
            )
        unknown_sources = sorted(set(source_ids) - known_source_ids)
        if unknown_sources:
            raise SemanticRegistryError(
                f"assignment matrix {family_id} references unknown sources: "
                f"{unknown_sources}"
            )

        targets = family["targets"]
        if not isinstance(targets, list) or not targets:
            raise SemanticRegistryError(
                f"assignment matrix {family_id} has no targets"
            )
        target_ids: list[str] = []
        for target in targets:
            if (
                not isinstance(target, Mapping)
                or not isinstance(target.get("id"), str)
                or not isinstance(target.get("label"), str)
                or not isinstance(target.get("options"), list)
                or not target["options"]
            ):
                raise SemanticRegistryError(
                    f"assignment matrix {family_id} has an invalid target"
                )
            target_ids.append(target["id"])
            option_values = [option.get("value") for option in target["options"]]
            if (
                any(not isinstance(value, int) for value in option_values)
                or option_values != list(range(len(option_values)))
            ):
                raise SemanticRegistryError(
                    f"assignment matrix {family_id} target {target['id']} "
                    "options must cover 0..N in order"
                )
            for option in target["options"]:
                if (
                    not isinstance(option, Mapping)
                    or not isinstance(option.get("label"), str)
                    or not isinstance(option.get("minimum"), int)
                    or not isinstance(option.get("maximum"), int)
                    or option["minimum"] > option["maximum"]
                    or not isinstance(option.get("valueOffset"), int)
                    or not isinstance(option.get("editorKind"), str)
                    or not isinstance(option.get("display"), Mapping)
                    or not isinstance(option.get("enumValues"), list)
                ):
                    raise SemanticRegistryError(
                        f"assignment matrix {family_id} target {target['id']} "
                        "has an invalid option contract"
                    )
        if len(target_ids) != len(set(target_ids)):
            raise SemanticRegistryError(
                f"assignment matrix {family_id} has duplicate target ids"
            )
        target_contracts = {
            target["id"]: {
                "label": target["label"],
                "cases": copy.deepcopy(target["options"]),
            }
            for target in targets
        }

        def concrete_expression(expression: Any, slot: int) -> dict[str, Any]:
            if not isinstance(expression, Mapping):
                raise SemanticRegistryError(
                    f"assignment matrix {family_id} gate must be an object"
                )
            if set(expression) == {"constant"}:
                if expression["constant"] is not True:
                    raise SemanticRegistryError(
                        f"assignment matrix {family_id} only permits a true constant gate"
                    )
                return {"constant": True}
            operators = [name for name in ("allOf", "anyOf") if name in expression]
            if operators:
                if len(operators) != 1 or set(expression) != {operators[0]}:
                    raise SemanticRegistryError(
                        f"assignment matrix {family_id} gate has mixed operators"
                    )
                children = expression[operators[0]]
                if not isinstance(children, list) or not children:
                    raise SemanticRegistryError(
                        f"assignment matrix {family_id} gate operator is empty"
                    )
                return {
                    operators[0]: [concrete_expression(child, slot) for child in children]
                }
            if set(expression) != {"selectorKey", "values"}:
                raise SemanticRegistryError(
                    f"assignment matrix {family_id} gate condition is invalid"
                )
            selector_template = expression["selectorKey"]
            values = expression["values"]
            if (
                not isinstance(selector_template, str)
                or not isinstance(values, list)
                or not values
                or any(not isinstance(value, int) for value in values)
                or len(values) != len(set(values))
            ):
                raise SemanticRegistryError(
                    f"assignment matrix {family_id} gate selector is invalid"
                )
            selector_key = selector_template.format(slot=slot)
            selector = entry_by_key.get(selector_key)
            if selector is None:
                raise SemanticRegistryError(
                    f"assignment matrix {family_id} selector does not exist: "
                    f"{selector_key}"
                )
            valid_values = set(range(selector["minimum"], selector["maximum"] + 1))
            if not set(values).issubset(valid_values):
                raise SemanticRegistryError(
                    f"assignment matrix {family_id} selector values are outside "
                    f"{selector_key} range"
                )
            return {"selectorKey": selector_key, "values": copy.deepcopy(values)}

        def section_controls(
            instance: Mapping[str, Any], section_name: str, slot: int
        ) -> tuple[str, list[str], list[Mapping[str, Any]]]:
            section = instance.get(section_name)
            if not isinstance(section, Mapping):
                raise SemanticRegistryError(
                    f"assignment matrix {family_id} instance {instance.get('id')} "
                    f"has no {section_name} section"
                )
            group = section.get("parameterGroup")
            block_template = section.get("blockTemplate")
            parameter_ids = section.get("parameterIds")
            if (
                not isinstance(group, str)
                or not isinstance(block_template, str)
                or not isinstance(parameter_ids, list)
                or len(parameter_ids) != len(targets)
                or any(not isinstance(item, str) for item in parameter_ids)
                or len(parameter_ids) != len(set(parameter_ids))
            ):
                raise SemanticRegistryError(
                    f"assignment matrix {family_id} instance {instance.get('id')} "
                    f"has invalid {section_name} metadata"
                )
            expected_ids = {
                entry["parameter"]
                for entry in entry_by_key.values()
                if entry.get("parameterGroup") == group
            }
            if set(parameter_ids) != expected_ids:
                raise SemanticRegistryError(
                    f"assignment matrix {family_id} instance {instance.get('id')} "
                    f"{section_name} does not completely cover {group}"
                )
            block = block_template.format(slot=slot)
            entries: list[Mapping[str, Any]] = []
            for parameter_id in parameter_ids:
                key = f"{block}/{parameter_id}"
                entry = entry_by_key.get(key)
                if entry is None or entry.get("parameterGroup") != group:
                    raise SemanticRegistryError(
                        f"assignment matrix {family_id} parameter does not exist: {key}"
                    )
                entries.append(entry)
            return block, parameter_ids, entries

        instances = family["instances"]
        if not isinstance(instances, list) or not instances:
            raise SemanticRegistryError(
                f"assignment matrix {family_id} has no instances"
            )
        result: dict[str, dict[str, Any]] = {}
        condition_contracts: dict[str, dict[str, Any]] = {}
        instance_ids: set[str] = set()
        for instance in instances:
            if (
                not isinstance(instance, Mapping)
                or not isinstance(instance.get("id"), str)
                or not isinstance(instance.get("label"), str)
                or not isinstance(instance.get("slots"), list)
                or not instance["slots"]
                or any(not isinstance(slot, int) for slot in instance["slots"])
                or len(instance["slots"]) != len(set(instance["slots"]))
                or not isinstance(instance.get("targetGates"), list)
                or len(instance["targetGates"]) != len(targets)
            ):
                raise SemanticRegistryError(
                    f"assignment matrix {family_id} has an invalid instance"
                )
            instance_id = instance["id"]
            if instance_id in instance_ids:
                raise SemanticRegistryError(
                    f"assignment matrix {family_id} duplicates instance {instance_id}"
                )
            instance_ids.add(instance_id)
            for slot in instance["slots"]:
                detail_block, detail_ids, detail_entries = section_controls(
                    instance, "detail", slot
                )
                minimum = instance.get("minimum")
                maximum = instance.get("maximum")
                if (minimum is None) != (maximum is None):
                    raise SemanticRegistryError(
                        f"assignment matrix {family_id} instance {instance_id} "
                        "must define both minimum and maximum"
                    )
                bound_sections: list[
                    tuple[str, str, list[str], list[Mapping[str, Any]]]
                ] = []
                if minimum is not None:
                    min_block, min_ids, min_entries = section_controls(
                        instance, "minimum", slot
                    )
                    max_block, max_ids, max_entries = section_controls(
                        instance, "maximum", slot
                    )
                    bound_sections = [
                        ("Minimum", min_block, min_ids, min_entries),
                        ("Maximum", max_block, max_ids, max_entries),
                    ]

                for index, target in enumerate(targets):
                    expression = concrete_expression(
                        instance["targetGates"][index], slot
                    )
                    condition_id = f"{instance_id}:{slot}:{target['id']}"
                    if condition_id in condition_contracts:
                        raise SemanticRegistryError(
                            f"assignment matrix {family_id} duplicates condition "
                            f"{condition_id}"
                        )
                    condition_contracts[condition_id] = expression
                    gate = {
                        "kind": (
                            "always-applicable"
                            if expression == {"constant": True}
                            else "condition-expression"
                        ),
                        "family": family_id,
                        "conditionId": condition_id,
                        "applicability": (
                            "always" if expression == {"constant": True}
                            else "cross-selector-expression"
                        ),
                    }
                    detail_entry = detail_entries[index]
                    options = target["options"]
                    if (
                        detail_entry["minimum"] != 0
                        or detail_entry["maximum"] != len(options) - 1
                    ):
                        raise SemanticRegistryError(
                            f"assignment matrix {family_id} target {target['id']} "
                            "selector range disagrees with options"
                        )
                    detail_key = f"{detail_block}/{detail_ids[index]}"
                    enum_values = [
                        {
                            "value": option["value"],
                            "label": option["label"],
                            **(
                                {"sourceControlKey": option["sourceControlKey"]}
                                if option.get("sourceControlKey")
                                else {}
                            ),
                        }
                        for option in options
                    ]
                    result[detail_key] = {
                        "editor": {
                            "kind": "select",
                            "source": "human-semantics",
                            "label": f"{target['label']} Target",
                            "labelSource": "tone-studio-app-extracted",
                            "description": (
                                f"Chooses the {target['label']} parameter controlled "
                                f"by {instance['label']}."
                            ),
                            "role": "controller-parameter-target",
                            "display": {
                                "primaryFormat": "label",
                                "rawValueAvailable": True,
                            },
                            "enumValues": enum_values,
                            "enumCoverage": "complete",
                        },
                        "semantics": {
                            "humanSemantics": "labels-and-gates-complete",
                            "modelGate": "complete",
                            "gateResolution": "complete",
                            "family": family_id,
                            "sourceIds": copy.deepcopy(source_ids),
                            "gate": copy.deepcopy(gate),
                        },
                    }

                    for bound_label, bound_block, bound_ids, bound_entries in bound_sections:
                        bound_entry = bound_entries[index]
                        dynamic_cases: list[dict[str, Any]] = []
                        for option in options:
                            raw_minimum = option["minimum"] + option["valueOffset"]
                            raw_maximum = option["maximum"] + option["valueOffset"]
                            if (
                                raw_minimum < bound_entry["minimum"]
                                or raw_maximum > bound_entry["maximum"]
                            ):
                                raise SemanticRegistryError(
                                    f"assignment matrix {family_id} {target['id']} "
                                    f"{bound_label.lower()} option {option['value']} "
                                    "does not fit its stored range"
                                )
                            dynamic_cases.append(copy.deepcopy(dict(option)))
                        bound_key = f"{bound_block}/{bound_ids[index]}"
                        result[bound_key] = {
                            "editor": {
                                "kind": "number",
                                "source": "human-semantics",
                                "label": f"{target['label']} {bound_label}",
                                "labelSource": "tone-studio-app-extracted",
                                "description": (
                                    f"Sets the {bound_label.lower()} value for the "
                                    f"selected {target['label']} target."
                                ),
                                "role": "controller-parameter-bound",
                                "display": {
                                    "primaryFormat": "dynamic",
                                    "rawValueAvailable": True,
                                },
                                "enumValues": [],
                                "enumCoverage": "none",
                                "dynamicEditor": {
                                    "selectorKey": detail_key,
                                    "targetContractId": target["id"],
                                },
                            },
                            "semantics": {
                                "humanSemantics": "labels-and-gates-complete",
                                "modelGate": "complete",
                                "gateResolution": "complete",
                                "family": family_id,
                                "sourceIds": copy.deepcopy(source_ids),
                                "gate": copy.deepcopy(gate),
                            },
                        }

        parameter_groups = sorted({
            section["parameterGroup"]
            for instance in instances
            for section in (
                instance.get("detail"),
                instance.get("minimum"),
                instance.get("maximum"),
            )
            if isinstance(section, Mapping)
        })
        return result, {
            "id": family_id,
            "label": family["label"],
            "kind": "assignment-matrix",
            "parameterGroup": None,
            "parameterGroups": parameter_groups,
            "selectorBlockTemplate": None,
            "selectorOverlay": False,
            "slots": sum(len(instance["slots"]) for instance in instances),
            "instances": len(instances),
            "targets": len(targets),
            "targetContracts": target_contracts,
            "conditionContracts": condition_contracts,
            "algorithms": 0,
            "detailParametersPerSlot": len(targets),
            "parametersPerSlot": None,
            "controls": len(result),
            "coverage": "labels-and-gates-complete",
            "modelGateCoverage": "complete",
        }

    @staticmethod
    def _family_overlays(
        family: Any,
        entry_by_key: Mapping[str, Mapping[str, Any]],
        known_source_ids: set[str],
    ) -> tuple[dict[str, dict[str, Any]], dict[str, Any]]:
        if not isinstance(family, Mapping):
            raise SemanticRegistryError("semantic family must be an object")
        required = {
            "id", "label", "parameterGroup", "blockTemplate", "slots",
            "selectorParameter", "sourceIds", "algorithms", "parameters",
        }
        missing = sorted(required - set(family))
        if missing:
            raise SemanticRegistryError(
                f"semantic family {family.get('id', '<unknown>')} missing {missing}"
            )
        family_id = family["id"]
        if not isinstance(family_id, str) or not family_id:
            raise SemanticRegistryError("semantic family id must be a non-empty string")
        slots = family["slots"]
        if (
            not isinstance(slots, list)
            or not slots
            or any(not isinstance(slot, int) for slot in slots)
            or len(slots) != len(set(slots))
        ):
            raise SemanticRegistryError(f"family {family_id} requires unique integer slots")
        block_template = family["blockTemplate"]
        if (
            not isinstance(block_template, str)
            or not block_template
            or "{slot}" not in block_template and len(slots) != 1
        ):
            raise SemanticRegistryError(f"family {family_id} has invalid blockTemplate")
        selector_block_template = family.get("selectorBlockTemplate", block_template)
        if (
            not isinstance(selector_block_template, str)
            or not selector_block_template
            or "{slot}" not in selector_block_template and len(slots) != 1
        ):
            raise SemanticRegistryError(
                f"family {family_id} has invalid selectorBlockTemplate"
            )
        split_selector = selector_block_template != block_template
        selector_overlay = family.get("selectorOverlay", True)
        if not isinstance(selector_overlay, bool):
            raise SemanticRegistryError(
                f"family {family_id} selectorOverlay must be boolean"
            )
        if not split_selector and not selector_overlay:
            raise SemanticRegistryError(
                f"family {family_id} cannot omit its in-block selector overlay"
            )
        source_ids = family["sourceIds"]
        if (
            not isinstance(source_ids, list)
            or not source_ids
            or any(not isinstance(item, str) for item in source_ids)
            or len(source_ids) != len(set(source_ids))
        ):
            raise SemanticRegistryError(f"family {family_id} has invalid sourceIds")
        unknown_sources = sorted(set(source_ids) - known_source_ids)
        if unknown_sources:
            raise SemanticRegistryError(
                f"family {family_id} references unknown sources: {unknown_sources}"
            )

        algorithms = family["algorithms"]
        if not isinstance(algorithms, list) or not algorithms:
            raise SemanticRegistryError(f"family {family_id} has no algorithms")
        values: list[int] = []
        algorithm_ids: list[str] = []
        enum_values: list[dict[str, Any]] = []
        for algorithm in algorithms:
            if (
                not isinstance(algorithm, Mapping)
                or not isinstance(algorithm.get("value"), int)
                or not isinstance(algorithm.get("id"), str)
                or not isinstance(algorithm.get("label"), str)
            ):
                raise SemanticRegistryError(
                    f"family {family_id} has an invalid algorithm descriptor"
                )
            values.append(algorithm["value"])
            algorithm_ids.append(algorithm["id"])
            enum_values.append({
                "value": algorithm["value"],
                "label": algorithm["label"],
                "id": algorithm["id"],
                "summary": algorithm.get("summary"),
            })
        if len(values) != len(set(values)) or len(algorithm_ids) != len(set(algorithm_ids)):
            raise SemanticRegistryError(
                f"family {family_id} has duplicate algorithm values or ids"
            )
        algorithm_value_by_id = dict(zip(algorithm_ids, values, strict=True))

        parameter_specs = family["parameters"]
        if not isinstance(parameter_specs, list) or not parameter_specs:
            raise SemanticRegistryError(f"family {family_id} has no parameters")
        spec_by_id: dict[str, Mapping[str, Any]] = {}
        for spec in parameter_specs:
            if not isinstance(spec, Mapping) or not isinstance(spec.get("id"), str):
                raise SemanticRegistryError(
                    f"family {family_id} has an invalid parameter descriptor"
                )
            if spec["id"] in spec_by_id:
                raise SemanticRegistryError(
                    f"family {family_id} duplicates parameter {spec['id']}"
                )
            spec_by_id[spec["id"]] = spec

        group = family["parameterGroup"]
        group_parameter_ids = {
            entry["parameter"]
            for entry in entry_by_key.values()
            if entry.get("parameterGroup") == group
        }
        if set(spec_by_id) != group_parameter_ids:
            missing_specs = sorted(group_parameter_ids - set(spec_by_id))
            extra_specs = sorted(set(spec_by_id) - group_parameter_ids)
            raise SemanticRegistryError(
                f"family {family_id} is not complete; "
                f"missing={missing_specs}, extra={extra_specs}"
            )
        selector_parameter = family["selectorParameter"]
        if not isinstance(selector_parameter, str) or not selector_parameter:
            raise SemanticRegistryError(
                f"family {family_id} selectorParameter must be a non-empty string"
            )
        if not split_selector and selector_parameter not in spec_by_id:
            raise SemanticRegistryError(
                f"family {family_id} selector is not a defined parameter"
            )
        if split_selector and selector_parameter in spec_by_id:
            raise SemanticRegistryError(
                f"family {family_id} split selector must not duplicate detail parameters"
            )

        human_semantics = family.get("humanSemantics", "complete")
        label_source = family.get("labelSource", "official-semantics")
        if not isinstance(human_semantics, str) or not human_semantics:
            raise SemanticRegistryError(
                f"family {family_id} has invalid humanSemantics"
            )
        if not isinstance(label_source, str) or not label_source:
            raise SemanticRegistryError(f"family {family_id} has invalid labelSource")
        selector_editor = family.get("selectorEditor", {})
        if not isinstance(selector_editor, Mapping):
            raise SemanticRegistryError(f"family {family_id} has invalid selectorEditor")

        result: dict[str, dict[str, Any]] = {}
        for slot in slots:
            block = block_template.format(slot=slot)
            selector_block = selector_block_template.format(slot=slot)
            selector_key = f"{selector_block}/{selector_parameter}"
            selector_entry = entry_by_key.get(selector_key)
            if selector_entry is None:
                raise SemanticRegistryError(
                    f"family {family_id} selector does not exist: {selector_key}"
                )
            expected_values = set(range(
                selector_entry["minimum"], selector_entry["maximum"] + 1
            ))
            if set(values) != expected_values:
                raise SemanticRegistryError(
                    f"family {family_id} algorithms do not cover selector range "
                    f"{selector_entry['minimum']}..{selector_entry['maximum']}"
                )

            if split_selector and selector_overlay:
                result[selector_key] = {
                    "editor": {
                        "kind": selector_editor.get("editorKind", "select"),
                        "source": "human-semantics",
                        "label": selector_editor.get("label", "Type"),
                        "labelSource": label_source,
                        "description": selector_editor.get("summary"),
                        "role": selector_editor.get("role", "algorithm-selector"),
                        "display": copy.deepcopy(selector_editor.get("display", {})),
                        "enumValues": copy.deepcopy(enum_values),
                        "enumCoverage": "complete",
                    },
                    "semantics": {
                        "humanSemantics": human_semantics,
                        "modelGate": "complete",
                        "gateResolution": "complete",
                        "family": family_id,
                        "sourceIds": copy.deepcopy(source_ids),
                        "gate": {
                            "kind": "algorithm-selector",
                            "family": family_id,
                            "selectorKey": selector_key,
                            "values": copy.deepcopy(values),
                            "applicability": "all-defined-algorithms",
                        },
                    },
                }

            for parameter_id, spec in spec_by_id.items():
                key = f"{block}/{parameter_id}"
                entry = entry_by_key.get(key)
                if entry is None or entry.get("parameterGroup") != group:
                    raise SemanticRegistryError(
                        f"family {family_id} parameter does not exist: {key}"
                    )
                for bound in ("minimum", "maximum"):
                    if bound in spec and spec[bound] != entry[bound]:
                        raise SemanticRegistryError(
                            f"family {family_id} {parameter_id} {bound} "
                            f"disagrees with schema"
                        )
                parameter_enums = spec.get("enumValues")
                if parameter_id == selector_parameter:
                    control_enums = enum_values
                elif parameter_enums is None:
                    control_enums = copy.deepcopy(entry.get("enumValues", []))
                else:
                    control_enums = copy.deepcopy(parameter_enums)
                    enum_set = {
                        item.get("value") for item in control_enums
                        if isinstance(item, Mapping)
                    }
                    if enum_set != set(range(entry["minimum"], entry["maximum"] + 1)):
                        raise SemanticRegistryError(
                            f"family {family_id} {parameter_id} enum is incomplete"
                        )
                applicable_algorithm_ids = spec.get("algorithmIds")
                if applicable_algorithm_ids is None:
                    applicable_values = copy.deepcopy(values)
                    applicability = "all-defined-algorithms"
                else:
                    if (
                        not isinstance(applicable_algorithm_ids, list)
                        or not applicable_algorithm_ids
                        or any(
                            not isinstance(item, str)
                            for item in applicable_algorithm_ids
                        )
                        or len(applicable_algorithm_ids)
                        != len(set(applicable_algorithm_ids))
                    ):
                        raise SemanticRegistryError(
                            f"family {family_id} {parameter_id} has invalid algorithmIds"
                        )
                    unknown_algorithm_ids = sorted(
                        set(applicable_algorithm_ids) - set(algorithm_ids)
                    )
                    if unknown_algorithm_ids:
                        raise SemanticRegistryError(
                            f"family {family_id} {parameter_id} references unknown "
                            f"algorithms: {unknown_algorithm_ids}"
                        )
                    applicable_values = [
                        algorithm_value_by_id[item]
                        for item in applicable_algorithm_ids
                    ]
                    applicability = "algorithm-specific"
                gate_kind = (
                    "algorithm-selector"
                    if parameter_id == selector_parameter
                    else "active-for-selector-values"
                )
                result[key] = {
                    "editor": {
                        "kind": spec.get("editorKind", "number"),
                        "source": "human-semantics",
                        "label": spec.get("label", parameter_id),
                        "labelSource": label_source,
                        "description": spec.get("summary"),
                        "role": spec.get("role"),
                        "display": copy.deepcopy(spec.get("display", {})),
                        "enumValues": control_enums,
                        "enumCoverage": "complete" if control_enums else "none",
                    },
                    "semantics": {
                        "humanSemantics": human_semantics,
                        "modelGate": "complete",
                        "gateResolution": "complete",
                        "family": family_id,
                        "sourceIds": copy.deepcopy(source_ids),
                        "gate": {
                            "kind": gate_kind,
                            "family": family_id,
                            "selectorKey": selector_key,
                            "values": applicable_values,
                            "algorithmIds": copy.deepcopy(
                                applicable_algorithm_ids or algorithm_ids
                            ),
                            "applicability": applicability,
                        },
                    },
                }

        return result, {
            "id": family_id,
            "label": family["label"],
            "parameterGroup": group,
            "selectorBlockTemplate": selector_block_template,
            "selectorOverlay": selector_overlay,
            "slots": copy.deepcopy(slots),
            "algorithms": len(algorithms),
            "detailParametersPerSlot": len(spec_by_id) - int(not split_selector),
            "parametersPerSlot": len(spec_by_id) + int(
                split_selector and selector_overlay
            ),
            "controls": len(result),
            "coverage": human_semantics,
            "modelGateCoverage": "complete",
        }
