"""Resolve verified semantic controller actions into workbench parameter edits.

Actions that imply device selection, timing, or SYSTEM state remain explicit
unresolved results until their transport and safety contracts are verified.
"""

from __future__ import annotations

from typing import Any


EFFECT_SWITCH_TARGETS = {
    "booster": ("PATCH%SW", "PRMID_PATCH_SW_BOOSTER_SW"),
    "mod": ("PATCH%SW", "PRMID_PATCH_SW_MOD_SW"),
    "fx": ("PATCH%SW", "PRMID_PATCH_SW_FX_SW"),
    "delay": ("PATCH%SW", "PRMID_PATCH_SW_DELAY_SW"),
    "reverb": ("PATCH%SW", "PRMID_PATCH_SW_REVERB_SW"),
}


class ActionResolutionError(ValueError):
    """A supposedly validated semantic action has an invalid payload or state."""


def resolve_workbench_action(
    action: str, arguments: dict[str, Any], document: dict[str, Any]
) -> dict[str, Any]:
    if action == "effect.toggle":
        effect = arguments.get("effect")
        target = EFFECT_SWITCH_TARGETS.get(effect)
        if target is None:
            raise ActionResolutionError(f"unsupported effect toggle target: {effect}")
        block, parameter = target
        try:
            before = document["parameters"][block][parameter]
        except (KeyError, TypeError) as exc:
            raise ActionResolutionError(
                f"workbench tone has no effect switch target {block} / {parameter}"
            ) from exc
        if isinstance(before, bool) or before not in {0, 1}:
            raise ActionResolutionError(
                f"effect switch {block} / {parameter} is not Boolean state"
            )
        return {
            "status": "resolved",
            "action": action,
            "arguments": dict(arguments),
            "block": block,
            "parameter": parameter,
            "before": before,
            "value": 1 - before,
        }

    return {
        "status": "unresolved",
        "action": action,
        "arguments": dict(arguments),
        "reason": "action requires a separately verified device/session resolver",
    }
