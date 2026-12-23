"""Canonical effect presentation catalog and managed local image assets.

This module deliberately owns presentation metadata only. Canonical algorithm
identity comes from generated, verified editor-family manifests; tone state,
Draft history, retained hardware slots, and device operations never enter this
store.
"""

from __future__ import annotations

import copy
import hashlib
import json
import os
import re
import threading
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Iterable


CATALOG_FORMAT = "katana-gen3-effect-presentation-catalog"
CATALOG_VERSION = 1
PRESENTATION_FORMAT = "katana-gen3-effect-presentation-overrides"
PRESENTATION_VERSION = 1
MAX_IMAGE_BYTES = 3 * 1024 * 1024
BUILTIN_ICONS = frozenset({
    "bolt",
    "echo",
    "filter",
    "grid",
    "orbit",
    "space",
    "spark",
    "wave",
})
DEFAULT_EFFECT_MANIFESTS = (
    "editor-manifest.booster.json",
    "editor-manifest.mod-fx.json",
    "editor-manifest.patch-eq-controls.json",
    "editor-manifest.pedal-fx-controls.json",
    "editor-manifest.delay.json",
    "editor-manifest.reverb.json",
)
FAMILY_LABELS = {
    "patch-eq-controls": "EQ",
    "pedal-fx-controls": "Pedal FX",
}
_IDENTITY_RE = re.compile(r"^[a-z0-9][a-z0-9-]*:[a-z0-9][a-z0-9-]*$")
_ASSET_ID_RE = re.compile(r"^asset-[0-9a-f]{64}$")
_ACCENT_RE = re.compile(r"^#[0-9a-fA-F]{6}$")


class EffectCatalogError(ValueError):
    """Raised when a requested presentation or asset mutation is invalid."""

    def __init__(self, message: str, *, code: str = "effect_catalog_error") -> None:
        super().__init__(message)
        self.code = code


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def _atomic_write(path: Path, payload: bytes) -> None:
    """Replace one file only after its complete payload reaches disk."""

    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        with temporary.open("xb") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
        try:
            directory_fd = os.open(path.parent, os.O_RDONLY)
        except OSError:
            return
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
    finally:
        try:
            temporary.unlink()
        except FileNotFoundError:
            pass


def _image_type(data: bytes) -> tuple[str, str]:
    if len(data) >= 24 and data.startswith(b"\x89PNG\r\n\x1a\n") and data[12:16] == b"IHDR":
        return "image/png", "png"
    if len(data) >= 4 and data.startswith(b"\xff\xd8\xff") and data.endswith(b"\xff\xd9"):
        return "image/jpeg", "jpg"
    if (
        len(data) >= 16
        and data.startswith(b"RIFF")
        and data[8:12] == b"WEBP"
        and int.from_bytes(data[4:8], "little") + 8 == len(data)
    ):
        return "image/webp", "webp"
    raise EffectCatalogError(
        "image must be a valid PNG, JPEG, or WebP file",
        code="unsupported_effect_asset",
    )


class EffectCatalog:
    """Read-only canonical identities plus crash-safe app-local presentation."""

    def __init__(
        self,
        manifest_paths: Iterable[Path],
        *,
        metadata_path: Path,
        asset_root: Path,
    ) -> None:
        self.manifest_paths = tuple(Path(path) for path in manifest_paths)
        self.metadata_path = Path(metadata_path)
        self.asset_root = Path(asset_root)
        self._lock = threading.RLock()
        self._families, self._algorithms, self.schema_sha256 = self._read_manifests()
        self._presentations, self._load_warnings = self._read_presentations()

    @classmethod
    def from_generated_root(
        cls,
        generated_root: Path,
        *,
        metadata_path: Path,
        asset_root: Path,
    ) -> "EffectCatalog":
        root = Path(generated_root)
        return cls(
            (root / name for name in DEFAULT_EFFECT_MANIFESTS),
            metadata_path=metadata_path,
            asset_root=asset_root,
        )

    def document(self) -> dict[str, Any]:
        with self._lock:
            families = []
            for family in self._families:
                algorithms = [
                    self._presented_algorithm(self._algorithms[identity])
                    for identity in family["algorithmIdentities"]
                ]
                families.append({
                    key: copy.deepcopy(value)
                    for key, value in family.items()
                    if key != "algorithmIdentities"
                } | {"algorithms": algorithms})
            return {
                "format": CATALOG_FORMAT,
                "formatVersion": CATALOG_VERSION,
                "device": "KATANA Gen3",
                "schemaSha256": self.schema_sha256,
                "families": families,
                "summary": {
                    "families": len(families),
                    "algorithms": len(self._algorithms),
                    "customizedAlgorithms": len(self._presentations),
                },
                "builtInIcons": sorted(BUILTIN_ICONS),
                "persistence": "local-service",
                "loadWarnings": list(self._load_warnings),
            }

    def save_presentation(
        self,
        identity: str,
        presentation: dict[str, Any],
    ) -> dict[str, Any]:
        with self._lock:
            self._require_identity(identity)
            normalized = self._normalize_presentation(presentation, strict=True)
            next_presentations = copy.deepcopy(self._presentations)
            if normalized:
                next_presentations[identity] = normalized
            else:
                next_presentations.pop(identity, None)
            self._write_presentations(next_presentations)
            self._presentations = next_presentations
            self._load_warnings = []
            return self._presented_algorithm(self._algorithms[identity])

    def reset_presentation(self, identity: str) -> dict[str, Any]:
        with self._lock:
            self._require_identity(identity)
            if identity in self._presentations:
                next_presentations = copy.deepcopy(self._presentations)
                del next_presentations[identity]
                self._write_presentations(next_presentations)
                self._presentations = next_presentations
                self._load_warnings = []
            return self._presented_algorithm(self._algorithms[identity])

    def import_asset(self, data: bytes) -> dict[str, Any]:
        if not isinstance(data, bytes):
            raise EffectCatalogError(
                "effect asset must be binary data", code="invalid_effect_asset"
            )
        if not data or len(data) > MAX_IMAGE_BYTES:
            raise EffectCatalogError(
                f"effect asset must be between 1 and {MAX_IMAGE_BYTES} bytes",
                code="invalid_effect_asset_size",
            )
        mime_type, extension = _image_type(data)
        digest = hashlib.sha256(data).hexdigest()
        asset_id = f"asset-{digest}"
        path = self.asset_root / f"{asset_id}.{extension}"
        with self._lock:
            if not path.exists():
                _atomic_write(path, data)
        return {
            "assetId": asset_id,
            "mimeType": mime_type,
            "bytes": len(data),
            "managed": True,
        }

    def resolve_asset(self, asset_id: str) -> dict[str, Any] | None:
        if not isinstance(asset_id, str) or not _ASSET_ID_RE.fullmatch(asset_id):
            return None
        for extension, mime_type in (
            ("png", "image/png"),
            ("jpg", "image/jpeg"),
            ("webp", "image/webp"),
        ):
            path = self.asset_root / f"{asset_id}.{extension}"
            if path.is_file():
                return {"assetId": asset_id, "path": path, "mimeType": mime_type}
        return None

    def _read_manifests(
        self,
    ) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]], str]:
        families: list[dict[str, Any]] = []
        algorithms: dict[str, dict[str, Any]] = {}
        schema_hashes: set[str] = set()
        for path in self.manifest_paths:
            try:
                document = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError) as exc:
                raise EffectCatalogError(
                    f"cannot read verified effect manifest: {path.name}",
                    code="invalid_effect_manifest",
                ) from exc
            if document.get("format") != "katana-gen3-editor-family":
                raise EffectCatalogError(
                    f"unexpected effect manifest format: {path.name}",
                    code="invalid_effect_manifest",
                )
            family = document.get("family")
            if not isinstance(family, dict):
                raise EffectCatalogError(
                    f"effect manifest has no family: {path.name}",
                    code="invalid_effect_manifest",
                )
            family_id = family.get("id")
            canonical_family_label = family.get("label")
            expected_count = family.get("algorithms")
            if not isinstance(family_id, str) or not isinstance(canonical_family_label, str):
                raise EffectCatalogError(
                    f"effect manifest family identity is invalid: {path.name}",
                    code="invalid_effect_manifest",
                )
            family_label = FAMILY_LABELS.get(family_id, canonical_family_label)
            selectors = [
                control
                for control in document.get("controls", [])
                if control.get("editor", {}).get("role") == "algorithm-selector"
            ]
            if not selectors:
                raise EffectCatalogError(
                    f"effect manifest has no verified selector: {path.name}",
                    code="invalid_effect_manifest",
                )
            selector = selectors[0]
            enum_values = selector.get("editor", {}).get("enumValues")
            if not isinstance(enum_values, list) or len(enum_values) != expected_count:
                raise EffectCatalogError(
                    f"effect manifest selector coverage is incomplete: {path.name}",
                    code="invalid_effect_manifest",
                )
            schema_hash = document.get("schemaSha256")
            if isinstance(schema_hash, str):
                schema_hashes.add(schema_hash)
            identities = []
            for option in enum_values:
                algorithm_id = option.get("id")
                canonical_name = option.get("label")
                native_value = option.get("value")
                if (
                    not isinstance(algorithm_id, str)
                    or not isinstance(canonical_name, str)
                    or isinstance(native_value, bool)
                    or not isinstance(native_value, int)
                ):
                    raise EffectCatalogError(
                        f"effect algorithm identity is invalid: {path.name}",
                        code="invalid_effect_manifest",
                    )
                identity = f"{family_id}:{algorithm_id}"
                if not _IDENTITY_RE.fullmatch(identity) or identity in algorithms:
                    raise EffectCatalogError(
                        f"effect algorithm identity is not unique: {identity}",
                        code="invalid_effect_manifest",
                    )
                identities.append(identity)
                algorithms[identity] = {
                    "identity": identity,
                    "familyId": family_id,
                    "familyLabel": family_label,
                    "canonicalFamilyLabel": canonical_family_label,
                    "algorithmId": algorithm_id,
                    "nativeValue": native_value,
                    "canonicalName": canonical_name,
                    "summary": option.get("summary", ""),
                    "selectorParameter": selector.get("parameter"),
                    "availability": {
                        "verified": True,
                        "coverage": family.get("coverage"),
                        "slots": copy.deepcopy(family.get("slots", [])),
                        "manifest": path.name,
                    },
                }
            families.append({
                "id": family_id,
                "label": family_label,
                "canonicalLabel": canonical_family_label,
                "coverage": family.get("coverage"),
                "algorithmIdentities": identities,
            })
        if len(schema_hashes) > 1:
            raise EffectCatalogError(
                "verified effect manifests do not share one schema identity",
                code="effect_manifest_schema_mismatch",
            )
        return families, algorithms, next(iter(schema_hashes), "")

    def _read_presentations(self) -> tuple[dict[str, dict[str, Any]], list[str]]:
        if not self.metadata_path.exists():
            return {}, []
        try:
            document = json.loads(self.metadata_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return {}, ["presentation metadata is malformed; canonical fallback active"]
        if (
            not isinstance(document, dict)
            or document.get("format") != PRESENTATION_FORMAT
            or document.get("formatVersion") != PRESENTATION_VERSION
            or not isinstance(document.get("presentations"), dict)
        ):
            return {}, ["presentation metadata has an unsupported shape; canonical fallback active"]
        presentations: dict[str, dict[str, Any]] = {}
        warnings: list[str] = []
        for identity, value in document["presentations"].items():
            if identity not in self._algorithms or not isinstance(value, dict):
                warnings.append(f"ignored invalid presentation entry: {identity}")
                continue
            try:
                normalized = self._normalize_presentation(value, strict=False)
            except EffectCatalogError:
                warnings.append(f"ignored malformed presentation entry: {identity}")
                continue
            if normalized:
                presentations[identity] = normalized
        return presentations, warnings

    def _normalize_presentation(
        self, presentation: dict[str, Any], *, strict: bool
    ) -> dict[str, Any]:
        allowed = {"customName", "accent", "visual"}
        if not isinstance(presentation, dict) or set(presentation) - allowed:
            raise EffectCatalogError(
                "presentation accepts only customName, accent, and visual",
                code="invalid_effect_presentation",
            )
        normalized: dict[str, Any] = {}
        custom_name = presentation.get("customName")
        if custom_name is not None:
            if not isinstance(custom_name, str):
                raise EffectCatalogError(
                    "custom effect name must be text",
                    code="invalid_effect_presentation",
                )
            custom_name = custom_name.strip()
            if len(custom_name) > 80:
                raise EffectCatalogError(
                    "custom effect name must be 80 characters or fewer",
                    code="invalid_effect_presentation",
                )
            if custom_name:
                normalized["customName"] = custom_name
        accent = presentation.get("accent")
        if accent is not None:
            if not isinstance(accent, str) or not _ACCENT_RE.fullmatch(accent):
                raise EffectCatalogError(
                    "effect accent must be a six-digit hex color",
                    code="invalid_effect_presentation",
                )
            normalized["accent"] = accent.lower()
        visual = presentation.get("visual")
        if visual is not None:
            if not isinstance(visual, dict) or set(visual) - {"kind", "id", "assetId"}:
                raise EffectCatalogError(
                    "effect visual has an invalid shape",
                    code="invalid_effect_presentation",
                )
            kind = visual.get("kind")
            if kind == "builtin":
                icon_id = visual.get("id")
                if icon_id not in BUILTIN_ICONS or "assetId" in visual:
                    raise EffectCatalogError(
                        "unknown built-in effect icon",
                        code="invalid_effect_presentation",
                    )
                normalized["visual"] = {"kind": "builtin", "id": icon_id}
            elif kind == "asset":
                asset_id = visual.get("assetId")
                if (
                    not isinstance(asset_id, str)
                    or not _ASSET_ID_RE.fullmatch(asset_id)
                    or "id" in visual
                ):
                    raise EffectCatalogError(
                        "invalid managed effect asset reference",
                        code="invalid_effect_presentation",
                    )
                if strict and self.resolve_asset(asset_id) is None:
                    raise EffectCatalogError(
                        "managed effect asset is missing",
                        code="effect_asset_missing",
                    )
                normalized["visual"] = {"kind": "asset", "assetId": asset_id}
            else:
                raise EffectCatalogError(
                    "effect visual kind must be builtin or asset",
                    code="invalid_effect_presentation",
                )
        return normalized

    def _presented_algorithm(self, algorithm: dict[str, Any]) -> dict[str, Any]:
        result = copy.deepcopy(algorithm)
        presentation = copy.deepcopy(
            self._presentations.get(algorithm["identity"], {})
        )
        visual = presentation.get("visual")
        if visual and visual.get("kind") == "asset":
            available = self.resolve_asset(visual["assetId"]) is not None
            visual["available"] = available
            if not available:
                visual["fallback"] = {"kind": "builtin", "id": "spark"}
        result["presentation"] = presentation
        result["customized"] = bool(presentation)
        return result

    def _write_presentations(self, presentations: dict[str, dict[str, Any]]) -> None:
        document = {
            "format": PRESENTATION_FORMAT,
            "formatVersion": PRESENTATION_VERSION,
            "updatedAtUtc": _utc_now(),
            "presentations": presentations,
        }
        payload = json.dumps(
            document,
            ensure_ascii=True,
            indent=2,
            sort_keys=True,
        ).encode("utf-8") + b"\n"
        _atomic_write(self.metadata_path, payload)

    def _require_identity(self, identity: str) -> None:
        if identity not in self._algorithms:
            raise EffectCatalogError(
                "unknown canonical effect identity", code="effect_not_found"
            )
