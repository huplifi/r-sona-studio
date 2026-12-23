"""Read-only editor contracts derived from the forensic parameter catalog.

The manifest is deliberately less opinionated than a finished human semantics
layer.  It guarantees that every catalogued parameter has a reachable generic
control or inspect path, while reporting incomplete labels and model gates
instead of guessing them.  Composite editors are projections over atomic
control keys; they never become another owner of parameter values.
"""

from __future__ import annotations

import copy
from collections import Counter, defaultdict
from collections.abc import Mapping, Sequence
from typing import Any

try:  # Package import in tests; direct import when run as a service module.
    from .catalog import ParameterCatalog  # type: ignore[import-not-found]
    from .semantics import SemanticRegistry  # type: ignore[import-not-found]
except ImportError:
    from catalog import ParameterCatalog  # type: ignore[no-redef]
    from semantics import SemanticRegistry  # type: ignore[no-redef]


EDITOR_MANIFEST_FORMAT = "katana-gen3-editor-manifest"
EDITOR_MANIFEST_VERSION = 2


class EditorManifestError(ValueError):
    """Raised when a catalog or composite cannot form an exact manifest."""


class EditorManifest:
    """Build immutable generic editor descriptors from ``ParameterCatalog``.

    ``additional_composites`` may add a specialized visual projection.  A
    composite is intentionally restricted to metadata and ``controlKeys``.
    Values remain owned by the tone/system document and are not accepted here.
    """

    _COMPOSITE_KEYS = {
        "id",
        "kind",
        "scope",
        "label",
        "controlKeys",
        "semanticCoverage",
        "gateStatus",
    }
    _EQ_GROUPS = {
        "PATCH_EQ_GE10": "graphic-eq",
        "PATCH_EQ_PEQ": "parametric-eq",
        "SYSTEM_GLOBAL_GE10": "graphic-eq",
        "SYSTEM_GLOBAL_PEQ": "parametric-eq",
    }
    _FX_EQ_PREFIXES = {
        "graphic-eq": "PRMID_PATCH_FX_DETAIL_GEQ_",
        "parametric-eq": "PRMID_PATCH_FX_DETAIL_PEQ_",
    }

    def __init__(
        self,
        catalog: ParameterCatalog | Mapping[str, Any],
        *,
        semantics: SemanticRegistry | Mapping[str, Any] | None = None,
        additional_composites: Sequence[Mapping[str, Any]] = (),
    ) -> None:
        if isinstance(catalog, ParameterCatalog):
            document = catalog.document()
        elif isinstance(catalog, Mapping):
            document = copy.deepcopy(dict(catalog))
        else:
            raise EditorManifestError("catalog must be ParameterCatalog or a mapping")

        if not isinstance(document.get("entries"), list):
            raise EditorManifestError("catalog has no entries list")
        self._catalog = document
        self._controls = [self._control(entry) for entry in document["entries"]]
        self._semantic_metadata: dict[str, Any] | None = None
        if semantics is not None:
            registry = (
                semantics
                if isinstance(semantics, SemanticRegistry)
                else SemanticRegistry(semantics)
            )
            overlays, self._semantic_metadata = registry.overlays(document)
            for control in self._controls:
                overlay = overlays.get(control["key"])
                if overlay is not None:
                    control["editor"].update(copy.deepcopy(overlay["editor"]))
                    control["semantics"].update(copy.deepcopy(overlay["semantics"]))
        self._control_by_key = self._index_controls(self._controls)

        builtins = self._eq_composites(self._controls)
        supplied = [self._composite(item) for item in additional_composites]
        self._composites = self._index_composites([*builtins, *supplied])

    def document(self, *, scope: str | None = "tone") -> dict[str, Any]:
        """Return a detached manifest for one catalog scope or every scope."""

        if scope is not None and not isinstance(scope, str):
            raise EditorManifestError("scope must be a string or None")

        controls = [
            copy.deepcopy(control)
            for control in self._controls
            if scope is None or control["scope"] == scope
        ]
        keys = {control["key"] for control in controls}
        composites = [
            copy.deepcopy(composite)
            for composite in self._composites.values()
            if (scope is None or composite["scope"] == scope)
            and set(composite["controlKeys"]).issubset(keys)
        ]

        interaction_counts = Counter(
            control["editor"]["interaction"] for control in controls
        )
        semantic_counts = Counter(
            control["semantics"]["humanSemantics"] for control in controls
        )
        gate_counts = Counter(
            control["semantics"]["modelGate"] for control in controls
        )
        result = {
            "format": EDITOR_MANIFEST_FORMAT,
            "formatVersion": EDITOR_MANIFEST_VERSION,
            "device": self._catalog.get("device"),
            "schemaSha256": self._catalog.get("schemaSha256"),
            "scope": scope or "all",
            "summary": {
                "controls": len(controls),
                "editableControls": interaction_counts["edit"],
                "inspectOnlyControls": interaction_counts["inspect"],
                "safetyExcludedControls": sum(
                    control["policy"]["safetyExcluded"] for control in controls
                ),
                "composites": len(composites),
                "humanSemanticCoverage": dict(sorted(semantic_counts.items())),
                "modelGateCoverage": dict(sorted(gate_counts.items())),
                "unreachableControls": 0,
            },
            "controls": controls,
            "composites": composites,
        }
        if self._semantic_metadata is not None:
            result["semanticRegistry"] = copy.deepcopy(self._semantic_metadata)
        return result

    @staticmethod
    def _index_controls(controls: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
        result: dict[str, dict[str, Any]] = {}
        for control in controls:
            key = control["key"]
            if key in result:
                raise EditorManifestError(f"duplicate catalog control key: {key}")
            result[key] = control
        return result

    @classmethod
    def _control(cls, entry: Any) -> dict[str, Any]:
        if not isinstance(entry, Mapping):
            raise EditorManifestError("catalog entry must be an object")
        required = {
            "key",
            "block",
            "parameter",
            "parameterGroup",
            "scope",
            "classification",
            "productSupported",
            "editableDocument",
            "deviceWritePolicy",
            "controllerEligible",
            "uiRequirement",
            "encoding",
            "width",
            "valueOffset",
            "initial",
            "minimum",
            "maximum",
            "enumValues",
        }
        missing = sorted(required - set(entry))
        if missing:
            raise EditorManifestError(
                f"catalog entry {entry.get('key', '<unknown>')} missing {missing}"
            )

        editable = bool(entry["editableDocument"])
        required_edit_path = entry["uiRequirement"] == "editable-path-required"
        if editable != required_edit_path:
            raise EditorManifestError(
                f"catalog policy mismatch for {entry['key']}: "
                "editableDocument and uiRequirement disagree"
            )

        enum_values = copy.deepcopy(entry["enumValues"])
        enum_coverage = cls._enum_coverage(
            enum_values, entry["minimum"], entry["maximum"]
        )
        if entry["encoding"] == "ASCII" or isinstance(entry["initial"], str):
            kind = "text"
        elif enum_coverage == "complete":
            kind = "select"
        else:
            # A numeric fallback is exact.  A switch, dial, percentage, or
            # frequency control would assert semantics the catalog does not yet
            # contain.
            kind = "number"

        human_semantics = str(entry.get("humanSemantics") or "pending")
        model_gate = str(entry.get("modelGate") or "unclassified")
        safety_excluded = (
            entry["uiRequirement"] == "safety-excluded-inspect-only"
            or entry["deviceWritePolicy"] == "forbidden"
            and entry["classification"] == "safety-excluded"
        )
        return {
            "key": entry["key"],
            "block": entry["block"],
            "parameter": entry["parameter"],
            "parameterGroup": entry["parameterGroup"],
            "scope": entry["scope"],
            "editor": {
                "kind": kind,
                "interaction": "edit" if editable else "inspect",
                "source": "generic-fallback",
                "label": entry["parameter"],
                "labelSource": "stable-id-fallback",
                "enumValues": enum_values,
                "enumCoverage": enum_coverage,
            },
            "valueContract": {
                "initial": entry["initial"],
                "minimum": entry["minimum"],
                "maximum": entry["maximum"],
            },
            "policy": {
                "classification": entry["classification"],
                "productSupported": bool(entry["productSupported"]),
                "editableDocument": editable,
                "deviceWritePolicy": entry["deviceWritePolicy"],
                "controllerEligible": bool(entry["controllerEligible"]),
                "uiRequirement": entry["uiRequirement"],
                "safetyExcluded": safety_excluded,
            },
            "semantics": {
                "humanSemantics": human_semantics,
                "modelGate": model_gate,
                "gateResolution": (
                    "pending" if model_gate == "unclassified" else "classified"
                ),
            },
            "wireEvidence": {
                "blockAddress": entry.get("blockAddress"),
                "localOffset": entry.get("localOffset"),
                "encoding": entry["encoding"],
                "width": entry["width"],
                "valueOffset": entry["valueOffset"],
            },
            "evidence": copy.deepcopy(entry.get("evidence", [])),
        }

    @staticmethod
    def _enum_coverage(
        enum_values: Any, minimum: Any, maximum: Any
    ) -> str:
        if not isinstance(enum_values, list) or not enum_values:
            return "none"
        values = {
            item.get("value")
            for item in enum_values
            if isinstance(item, Mapping) and "value" in item
        }
        if isinstance(minimum, int) and isinstance(maximum, int):
            expected = set(range(minimum, maximum + 1))
            return "complete" if values == expected else "partial"
        return "partial"

    @classmethod
    def _eq_composites(
        cls, controls: list[dict[str, Any]]
    ) -> list[dict[str, Any]]:
        by_block: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for control in controls:
            by_block[control["block"]].append(control)

        result: list[dict[str, Any]] = []
        for block, block_controls in by_block.items():
            group = block_controls[0]["parameterGroup"]
            if group in cls._EQ_GROUPS:
                result.append(cls._builtin_composite(
                    block,
                    block_controls[0]["scope"],
                    cls._EQ_GROUPS[group],
                    block_controls,
                ))
            elif group == "PATCH_FX_DETAIL":
                for kind, prefix in cls._FX_EQ_PREFIXES.items():
                    matching_controls = [
                        control
                        for control in block_controls
                        if control["parameter"].startswith(prefix)
                    ]
                    if matching_controls:
                        result.append(cls._builtin_composite(
                            block,
                            block_controls[0]["scope"],
                            kind,
                            matching_controls,
                        ))
        return result

    @staticmethod
    def _builtin_composite(
        block: str,
        scope: str,
        kind: str,
        controls: list[dict[str, Any]],
    ) -> dict[str, Any]:
        human_statuses = {
            control["semantics"]["humanSemantics"] for control in controls
        }
        model_gates = {
            control["semantics"]["modelGate"] for control in controls
        }
        gate_status = "complete" if model_gates == {"complete"} else "pending"
        semantic_coverage = (
            next(iter(human_statuses))
            if len(human_statuses) == 1
            else "mixed"
        )
        return {
            "id": f"{scope}:{block}:{kind}",
            "kind": kind,
            "scope": scope,
            "label": block,
            "controlKeys": [control["key"] for control in controls],
            "semanticCoverage": semantic_coverage,
            "gateStatus": gate_status,
        }

    def _composite(self, item: Mapping[str, Any]) -> dict[str, Any]:
        if not isinstance(item, Mapping):
            raise EditorManifestError("composite must be an object")
        extra = sorted(set(item) - self._COMPOSITE_KEYS)
        required = {"id", "kind", "scope", "label", "controlKeys"}
        missing = sorted(required - set(item))
        if missing or extra:
            raise EditorManifestError(
                f"composite shape mismatch; missing={missing}, extra={extra}"
            )
        keys = item["controlKeys"]
        if (
            not isinstance(keys, list)
            or not keys
            or any(not isinstance(key, str) for key in keys)
            or len(keys) != len(set(keys))
        ):
            raise EditorManifestError(
                f"composite {item['id']} requires unique controlKeys"
            )
        unknown = sorted(set(keys) - set(self._control_by_key))
        if unknown:
            raise EditorManifestError(
                f"composite {item['id']} references unknown controls: {unknown}"
            )
        scopes = {self._control_by_key[key]["scope"] for key in keys}
        if scopes != {item["scope"]}:
            raise EditorManifestError(
                f"composite {item['id']} crosses or misstates scope: {sorted(scopes)}"
            )
        result = dict(item)
        result.setdefault("semanticCoverage", "pending")
        result.setdefault("gateStatus", "pending")
        return copy.deepcopy(result)

    @staticmethod
    def _index_composites(
        composites: list[dict[str, Any]]
    ) -> dict[str, dict[str, Any]]:
        result: dict[str, dict[str, Any]] = {}
        for composite in composites:
            composite_id = composite["id"]
            if composite_id in result:
                raise EditorManifestError(
                    f"duplicate composite id: {composite_id}"
                )
            result[composite_id] = composite
        return result
