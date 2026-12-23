"""Normalized controller events and pure mapping into safe control intents.

Input adapters never write to the amp. They emit NormalizedEvent values; this
module transforms them into intents that a separate, allowlisted executor may
later apply through the normal validation and preview paths.
"""

from __future__ import annotations

import copy
import math
from dataclasses import dataclass
from typing import Any

try:  # Package import in tests; direct import when run as service/control.py.
    from .policy import (  # type: ignore[import-not-found]
        TargetPolicyError,
        controller_parameter_catalog,
        require_controller_parameter,
        require_exact_parameter_value,
    )
except ImportError:
    from policy import (  # type: ignore[no-redef]
        TargetPolicyError,
        controller_parameter_catalog,
        require_controller_parameter,
        require_exact_parameter_value,
    )


EVENT_KINDS = {"absolute", "relative", "trigger"}
BEHAVIORS = {"continuous", "momentary", "press", "toggle"}
ACTION_ALLOWLIST = {
    "bank.toggle",
    "channel.select",
    "panel.select",
    "effect.toggle",
    "tap",
}
PROFILE_KEYS = {"$schema", "format", "formatVersion", "profileId", "name", "description", "mappings"}
MAPPING_KEYS = {"id", "source", "target", "behavior", "transform"}
SOURCE_KEYS = {"sourceId", "controlId", "eventKind"}
TRANSFORM_KEYS = {
    "outputMin", "outputMax", "relativeStep", "deadZone", "invert", "exponent"
}
EFFECT_ACTIONS = {"booster", "mod", "fx", "delay", "reverb"}
TAP_TARGETS = {"delay1", "delay2"}


class ControlMappingError(ValueError):
    """A controller event or mapping is invalid or unsupported."""


@dataclass(frozen=True)
class NormalizedEvent:
    source_id: str
    control_id: str
    kind: str
    value: float
    timestamp_ms: int

    def __post_init__(self) -> None:
        if (
            not isinstance(self.source_id, str)
            or not isinstance(self.control_id, str)
            or not self.source_id
            or not self.control_id
            or len(self.source_id) > 256
            or len(self.control_id) > 256
        ):
            raise ControlMappingError("controller source and control IDs are required")
        if not isinstance(self.kind, str) or self.kind not in EVENT_KINDS:
            raise ControlMappingError(f"unsupported controller event kind: {self.kind}")
        if (
            isinstance(self.value, bool)
            or not isinstance(self.value, (int, float))
            or not math.isfinite(self.value)
        ):
            raise ControlMappingError("controller value must be finite")
        minimum = -1.0 if self.kind == "relative" else 0.0
        if self.value < minimum or self.value > 1.0:
            raise ControlMappingError(
                f"{self.kind} controller value must be in {minimum}..1"
            )
        if (
            isinstance(self.timestamp_ms, bool)
            or not isinstance(self.timestamp_ms, int)
            or self.timestamp_ms < 0
        ):
            raise ControlMappingError("controller timestamp must be a non-negative integer")


@dataclass(frozen=True)
class ControlIntent:
    mapping_id: str
    target_kind: str
    value: int | float | bool
    block: str | None = None
    parameter: str | None = None
    action: str | None = None
    arguments: dict[str, Any] | None = None
    previous_value: int | None = None


class ControllerMapper:
    def __init__(self, schema: dict[str, Any], profile: dict[str, Any]):
        self.schema = schema
        self.profile = profile
        self.parameter_metadata = controller_parameter_catalog(schema)
        self.mappings = self._validate_profile(profile)

    def map_event(
        self,
        event: NormalizedEvent,
        *,
        current_values: dict[tuple[str, str], int | float] | None = None,
    ) -> list[ControlIntent]:
        intents: list[ControlIntent] = []
        for mapping in self.mappings:
            source = mapping["source"]
            if (
                source["sourceId"] not in {"*", event.source_id}
                or source["controlId"] != event.control_id
                or source["eventKind"] != event.kind
            ):
                continue
            behavior = mapping.get("behavior", "continuous")
            active, normalized = self._behavior_value(behavior, event)
            if not active:
                continue
            target = mapping["target"]
            if target["kind"] == "action":
                intents.append(ControlIntent(
                    mapping_id=mapping["id"],
                    target_kind="action",
                    action=target["action"],
                    arguments=target.get("arguments", {}),
                    value=normalized,
                ))
            else:
                block = target["block"]
                parameter = target["parameter"]
                current = None if current_values is None else current_values.get((block, parameter))
                value = self._parameter_value(mapping, event, normalized, current)
                intents.append(ControlIntent(
                    mapping_id=mapping["id"],
                    target_kind="parameter",
                    block=block,
                    parameter=parameter,
                    value=value,
                    previous_value=current,
                ))
        return intents

    def _validate_profile(self, profile: dict[str, Any]) -> list[dict[str, Any]]:
        if not isinstance(profile, dict):
            raise ControlMappingError("controller profile must be an object")
        self._require_exact_keys(
            profile,
            PROFILE_KEYS,
            context="controller profile",
            required={"format", "formatVersion", "profileId", "name", "mappings"},
        )
        if profile.get("format") != "katana-controller-profile" or profile.get("formatVersion") != 1:
            raise ControlMappingError("unsupported controller profile format")
        for field in ("profileId", "name"):
            if not isinstance(profile.get(field), str) or not profile[field]:
                raise ControlMappingError(f"controller profile requires {field}")
        if "$schema" in profile and not isinstance(profile["$schema"], str):
            raise ControlMappingError("controller profile $schema must be a string")
        if "description" in profile and not isinstance(profile["description"], str):
            raise ControlMappingError("controller profile description must be a string")
        mappings = profile.get("mappings")
        if not isinstance(mappings, list):
            raise ControlMappingError("controller profile mappings must be an array")
        seen: set[str] = set()
        for mapping in mappings:
            if not isinstance(mapping, dict):
                raise ControlMappingError("every controller mapping must be an object")
            self._require_exact_keys(
                mapping, MAPPING_KEYS, context="controller mapping", required={"id", "source", "target"}
            )
            if not isinstance(mapping.get("id"), str) or not mapping["id"] or len(mapping["id"]) > 128:
                raise ControlMappingError("every controller mapping requires an ID")
            if mapping["id"] in seen:
                raise ControlMappingError(f"duplicate controller mapping ID: {mapping['id']}")
            seen.add(mapping["id"])
            source = mapping.get("source")
            if (
                not isinstance(source, dict)
                or not isinstance(source.get("eventKind"), str)
                or source.get("eventKind") not in EVENT_KINDS
            ):
                raise ControlMappingError(f"invalid source for mapping: {mapping['id']}")
            self._require_exact_keys(
                source,
                SOURCE_KEYS,
                context=f"source for {mapping['id']}",
                required=SOURCE_KEYS,
            )
            if (
                not isinstance(source.get("sourceId"), str)
                or not isinstance(source.get("controlId"), str)
                or not source["sourceId"]
                or not source["controlId"]
                or len(source["sourceId"]) > 256
                or len(source["controlId"]) > 256
            ):
                raise ControlMappingError(f"incomplete source for mapping: {mapping['id']}")
            behavior = mapping.get("behavior", "continuous")
            if not isinstance(behavior, str) or behavior not in BEHAVIORS:
                raise ControlMappingError(f"invalid behavior for mapping: {mapping['id']}")
            if source["eventKind"] in {"absolute", "relative"} and behavior != "continuous":
                raise ControlMappingError(
                    f"{source['eventKind']} mappings must use continuous behavior: {mapping['id']}"
                )
            if source["eventKind"] == "trigger" and behavior == "continuous":
                raise ControlMappingError(
                    f"trigger mappings require momentary, press, or toggle behavior: {mapping['id']}"
                )
            target = mapping.get("target")
            if (
                not isinstance(target, dict)
                or not isinstance(target.get("kind"), str)
                or target.get("kind") not in {"parameter", "action"}
            ):
                raise ControlMappingError(f"invalid target for mapping: {mapping['id']}")
            if target["kind"] == "action":
                self._validate_action_target(mapping, target)
            else:
                self._require_exact_keys(
                    target,
                    {"kind", "block", "parameter"},
                    context=f"target for {mapping['id']}",
                    required={"kind", "block", "parameter"},
                )
                try:
                    metadata = require_controller_parameter(
                        self.parameter_metadata,
                        target.get("block"),
                        target.get("parameter"),
                    )
                except TargetPolicyError as exc:
                    raise ControlMappingError(str(exc)) from exc
                self._validate_transform(mapping, metadata)
        return copy.deepcopy(mappings)

    def _validate_action_target(
        self, mapping: dict[str, Any], target: dict[str, Any]
    ) -> None:
        self._require_exact_keys(
            target,
            {"kind", "action", "arguments"},
            context=f"action target for {mapping['id']}",
            required={"kind", "action"},
        )
        action = target.get("action")
        if not isinstance(action, str) or action not in ACTION_ALLOWLIST:
            raise ControlMappingError(f"action is not allowlisted: {action}")
        if mapping["source"]["eventKind"] != "trigger" or mapping.get("behavior") != "press":
            raise ControlMappingError(
                f"semantic actions require a trigger with press behavior: {mapping['id']}"
            )
        transform = mapping.get("transform", {})
        if not isinstance(transform, dict) or transform:
            raise ControlMappingError(f"semantic actions do not accept transforms: {mapping['id']}")
        arguments = target.get("arguments", {})
        if not isinstance(arguments, dict):
            raise ControlMappingError(f"action arguments must be an object: {mapping['id']}")
        if action in {"bank.toggle", "panel.select"}:
            self._require_exact_keys(arguments, set(), context=f"arguments for {action}")
        elif action == "channel.select":
            self._require_exact_keys(
                arguments,
                {"channel"},
                context=f"arguments for {action}",
                required={"channel"},
            )
            channel = arguments.get("channel")
            if isinstance(channel, bool) or not isinstance(channel, int) or channel not in range(1, 5):
                raise ControlMappingError("channel.select channel must be 1..4 in the current bank")
        elif action == "effect.toggle":
            self._require_exact_keys(
                arguments,
                {"effect"},
                context=f"arguments for {action}",
                required={"effect"},
            )
            effect = arguments.get("effect")
            if not isinstance(effect, str) or effect not in EFFECT_ACTIONS:
                raise ControlMappingError(
                    f"effect.toggle effect must be one of {sorted(EFFECT_ACTIONS)}"
                )
        elif action == "tap":
            self._require_exact_keys(
                arguments,
                {"target"},
                context=f"arguments for {action}",
                required={"target"},
            )
            tap_target = arguments.get("target")
            if not isinstance(tap_target, str) or tap_target not in TAP_TARGETS:
                raise ControlMappingError(f"tap target must be one of {sorted(TAP_TARGETS)}")

    def _validate_transform(
        self, mapping: dict[str, Any], metadata: dict[str, Any]
    ) -> None:
        transform = mapping.get("transform", {})
        if not isinstance(transform, dict):
            raise ControlMappingError(f"transform must be an object: {mapping['id']}")
        self._require_exact_keys(
            transform, TRANSFORM_KEYS, context=f"transform for {mapping['id']}"
        )
        minimum = int(metadata["minimum"])
        maximum = int(metadata["maximum"])
        output_min = self._exact_int(transform.get("outputMin", minimum), "outputMin", mapping["id"])
        output_max = self._exact_int(transform.get("outputMax", maximum), "outputMax", mapping["id"])
        if output_min < minimum or output_max > maximum or output_min > output_max:
            raise ControlMappingError(
                f"mapping output must remain in {minimum}..{maximum}: {mapping['id']}"
            )
        if "invert" in transform and not isinstance(transform["invert"], bool):
            raise ControlMappingError(f"invert must be Boolean: {mapping['id']}")
        event_kind = mapping["source"]["eventKind"]
        if event_kind == "relative":
            if "deadZone" in transform or "exponent" in transform:
                raise ControlMappingError(
                    f"relative mappings do not use deadZone or exponent: {mapping['id']}"
                )
            step = self._finite_number(
                transform.get("relativeStep", 1.0), "relativeStep", mapping["id"]
            )
            if step <= 0:
                raise ControlMappingError(f"relativeStep must be positive: {mapping['id']}")
        elif "relativeStep" in transform:
            raise ControlMappingError(
                f"relativeStep is only valid for relative events: {mapping['id']}"
            )
        dead_zone = self._finite_number(
            transform.get("deadZone", 0.0), "deadZone", mapping["id"]
        )
        if dead_zone < 0 or dead_zone >= 0.5:
            raise ControlMappingError(f"deadZone must be in 0..0.5: {mapping['id']}")
        exponent = self._finite_number(
            transform.get("exponent", 1.0), "exponent", mapping["id"]
        )
        if exponent <= 0:
            raise ControlMappingError(f"exponent must be positive: {mapping['id']}")

    @staticmethod
    def _require_exact_keys(
        value: dict[str, Any],
        allowed: set[str],
        *,
        context: str,
        required: set[str] | None = None,
    ) -> None:
        required = set() if required is None else required
        missing = sorted(required - set(value))
        extra = sorted(set(value) - allowed)
        if missing or extra:
            raise ControlMappingError(
                f"{context} shape mismatch; missing={missing}, extra={extra}"
            )

    @staticmethod
    def _exact_int(value: object, label: str, mapping_id: str) -> int:
        if isinstance(value, bool) or not isinstance(value, int):
            raise ControlMappingError(f"{label} must be an integer: {mapping_id}")
        return value

    @staticmethod
    def _finite_number(value: object, label: str, mapping_id: str) -> float:
        if (
            isinstance(value, bool)
            or not isinstance(value, (int, float))
            or not math.isfinite(value)
        ):
            raise ControlMappingError(f"{label} must be finite: {mapping_id}")
        return float(value)

    def _behavior_value(
        self, behavior: str, event: NormalizedEvent
    ) -> tuple[bool, float]:
        if behavior == "continuous":
            return True, event.value
        pressed = event.value >= 0.5
        if behavior == "momentary":
            return True, 1.0 if pressed else 0.0
        if behavior == "press":
            return (True, 1.0) if pressed else (False, 0.0)
        return ((True, 1.0) if pressed else (False, 0.0))

    def _parameter_value(
        self,
        mapping: dict[str, Any],
        event: NormalizedEvent,
        normalized: float,
        current: int | float | None,
    ) -> int:
        target = mapping["target"]
        metadata = self.parameter_metadata[(target["block"], target["parameter"])]
        transform = mapping.get("transform", {})
        output_min = int(transform.get("outputMin", metadata["minimum"]))
        output_max = int(transform.get("outputMax", metadata["maximum"]))

        if current is not None:
            try:
                current = require_exact_parameter_value(
                    metadata, current, label=f"current value for {mapping['id']}"
                )
            except TargetPolicyError as exc:
                raise ControlMappingError(str(exc)) from exc

        if mapping.get("behavior") == "toggle":
            if current is None:
                raise ControlMappingError(
                    f"toggle mapping requires the current parameter value: {mapping['id']}"
                )
            return output_min if current == output_max else output_max

        if event.kind == "relative":
            if current is None:
                raise ControlMappingError(
                    f"relative mapping requires the current parameter value: {mapping['id']}"
                )
            step = float(transform.get("relativeStep", 1.0))
            direction = -1.0 if transform.get("invert", False) else 1.0
            return round(max(output_min, min(output_max, current + event.value * step * direction)))

        value = normalized
        dead_zone = float(transform.get("deadZone", 0.0))
        if dead_zone < 0 or dead_zone >= 0.5:
            raise ControlMappingError(f"deadZone must be in 0..0.5: {mapping['id']}")
        if value <= dead_zone:
            value = 0.0
        elif value >= 1.0 - dead_zone:
            value = 1.0
        elif dead_zone:
            value = (value - dead_zone) / (1.0 - 2.0 * dead_zone)
        if transform.get("invert", False):
            value = 1.0 - value
        exponent = float(transform.get("exponent", 1.0))
        if exponent <= 0 or not math.isfinite(exponent):
            raise ControlMappingError(f"exponent must be positive: {mapping['id']}")
        value = value**exponent
        return round(output_min + value * (output_max - output_min))
