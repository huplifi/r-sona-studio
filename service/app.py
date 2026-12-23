#!/usr/bin/env python3
"""Offline-safe localhost JSON API for the Katana Gen 3 project."""

from __future__ import annotations

import argparse
import base64
import binascii
import copy
import hashlib
import importlib.util
import json
import platform
import re
import sys
import threading
import time
import uuid
from datetime import UTC, datetime
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse


ROOT = Path(__file__).resolve().parents[1]
WORKBENCH_ROOT = ROOT / "prototypes" / "workbench-v1"
STATIC_ASSETS = {
    "/workbench/": (WORKBENCH_ROOT / "index.html", "text/html; charset=utf-8"),
    "/workbench/index.html": (
        WORKBENCH_ROOT / "index.html",
        "text/html; charset=utf-8",
    ),
    "/workbench/app.js": (
        WORKBENCH_ROOT / "app.js",
        "text/javascript; charset=utf-8",
    ),
    "/workbench/effects-page.js": (
        WORKBENCH_ROOT / "effects-page.js",
        "text/javascript; charset=utf-8",
    ),
    "/workbench/workbench-api.js": (
        WORKBENCH_ROOT / "workbench-api.js",
        "text/javascript; charset=utf-8",
    ),
    "/workbench/editor-contract-registry.js": (
        WORKBENCH_ROOT / "editor-contract-registry.js",
        "text/javascript; charset=utf-8",
    ),
    "/workbench/complete-editor-model.js": (
        WORKBENCH_ROOT / "complete-editor-model.js",
        "text/javascript; charset=utf-8",
    ),
    "/workbench/library.js": (WORKBENCH_ROOT / "library.js", "text/javascript; charset=utf-8"),
    "/workbench/device-panel.js": (WORKBENCH_ROOT / "device-panel.js", "text/javascript; charset=utf-8"),
    "/workbench/device-panel.css": (WORKBENCH_ROOT / "device-panel.css", "text/css; charset=utf-8"),
    "/workbench/effect-icons.css": (WORKBENCH_ROOT / "effect-icons.css", "text/css; charset=utf-8"),
    "/workbench/console.css": (WORKBENCH_ROOT / "console.css", "text/css; charset=utf-8"),
    "/workbench/start.css": (WORKBENCH_ROOT / "start.css", "text/css; charset=utf-8"),
    "/workbench/styles.css": (
        WORKBENCH_ROOT / "styles.css",
        "text/css; charset=utf-8",
    ),
}
sys.path.insert(0, str(ROOT / "tools"))

import preset_tool  # noqa: E402
try:  # Package import in tests; direct import when run as service/app.py.
    from .actions import (  # type: ignore[import-not-found]
        ActionResolutionError, resolve_workbench_action,
    )
    from .audition import AuditionError, AuditionSession  # type: ignore[import-not-found]
    from .catalog import ParameterCatalog  # type: ignore[import-not-found]
    from .editor_manifest import EditorManifest  # type: ignore[import-not-found]
    from .device_session import (  # type: ignore[import-not-found]
        AmpObservation,
        DeviceSessionState,
        SessionStateError,
        SyncCheckpoint,
        compare_three_way,
    )
    from .effects import EffectCatalog, EffectCatalogError  # type: ignore[import-not-found]
    from .semantics import SemanticRegistry  # type: ignore[import-not-found]
    from .control import (  # type: ignore[import-not-found]
        ControlMappingError, ControllerMapper, NormalizedEvent,
    )
    from .library import LibraryError, LocalToneLibrary  # type: ignore[import-not-found]
    from .master_tone_library import (  # type: ignore[import-not-found]
        MasterToneLibrary,
        MasterToneLibraryError,
    )
    from .policy import (  # type: ignore[import-not-found]
        KATANA_100_UNSUPPORTED_TONE_BLOCKS,
        POWER_CONTROL_BLOCK,
        TargetPolicyError,
        controller_parameter_catalog,
        require_controller_parameter,
        require_exact_parameter_value,
    )
    from .transaction import (  # type: ignore[import-not-found]
        DeviceTransport,
        FileJournal,
        OfflineTransport,
        PreviewManager,
        TransactionError,
        changed_blocks,
        payload_hash,
    )
    from .workbench import ToneWorkbench, WorkbenchError  # type: ignore[import-not-found]
except ImportError:
    from actions import (  # type: ignore[no-redef]
        ActionResolutionError, resolve_workbench_action,
    )
    from audition import AuditionError, AuditionSession  # type: ignore[no-redef]
    from catalog import ParameterCatalog  # type: ignore[no-redef]
    from editor_manifest import EditorManifest  # type: ignore[no-redef]
    from device_session import (  # type: ignore[no-redef]
        AmpObservation,
        DeviceSessionState,
        SessionStateError,
        SyncCheckpoint,
        compare_three_way,
    )
    from effects import EffectCatalog, EffectCatalogError  # type: ignore[no-redef]
    from semantics import SemanticRegistry  # type: ignore[no-redef]
    from control import (  # type: ignore[no-redef]
        ControlMappingError, ControllerMapper, NormalizedEvent,
    )
    from library import LibraryError, LocalToneLibrary  # type: ignore[no-redef]
    from master_tone_library import (  # type: ignore[no-redef]
        MasterToneLibrary,
        MasterToneLibraryError,
    )
    from policy import (  # type: ignore[no-redef]
        KATANA_100_UNSUPPORTED_TONE_BLOCKS,
        POWER_CONTROL_BLOCK,
        TargetPolicyError,
        controller_parameter_catalog,
        require_controller_parameter,
        require_exact_parameter_value,
    )
    from transaction import (  # type: ignore[no-redef]
        DeviceTransport,
        FileJournal,
        OfflineTransport,
        PreviewManager,
        TransactionError,
        changed_blocks,
        payload_hash,
    )
    from workbench import ToneWorkbench, WorkbenchError  # type: ignore[no-redef]


SERVICE_VERSION = "0.8.0"
COMPATIBILITY_PROFILE = "katana-gen3-tone-studio-1.1.0-build-26"
MAX_BODY_BYTES = 5 * 1024 * 1024
KATANA_100_PATCH_LABELS = (
    "PANEL",
    "A:CH1",
    "A:CH2",
    "A:CH3",
    "A:CH4",
    "B:CH1",
    "B:CH2",
    "B:CH3",
    "B:CH4",
)
UNRESOLVED_CHANNEL_WRITE_STATUSES = frozenset({
    "backup-complete",
    "write-pending",
    "write-acknowledged",
    "unknown",
    "conflict",
})
DEVICE_PREVIEW_PROOFS = {
    "booster": {
        "block": "PATCH%SW",
        "parameter": "PRMID_PATCH_SW_BOOSTER_SW",
        "operation": "toggle",
    },
    "amp-gain-step": {
        "block": "PATCH%AMP",
        "parameter": "PRMID_PATCH_AMP_GAIN",
        "operation": "step",
    },
}


class ApiError(ValueError):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code


def device_check_result(
    application: "Application", transport: DeviceTransport
) -> dict[str, Any]:
    """Read and validate the complete live Tone and safe System documents.

    This is the bounded command-line hardware proof.  It intentionally exposes
    no parameter or persistent-memory write operation.
    """

    tone = application.read_current_tone()
    system = application.read_current_system()
    selection = getattr(transport, "current_patch_selection", None)
    return {
        "ok": True,
        "mode": "read-only-device-check",
        "deviceIdentity": application.device_identity,
        "currentPatchSelection": None if selection is None else list(selection),
        "tone": application.validate(tone),
        "system": application.validate(system),
        "powerControlExcluded": POWER_CONTROL_BLOCK not in system["parameters"],
    }


def reversible_preview_proof_result(
    application: "Application",
    transport: DeviceTransport,
    *,
    control: str,
    hold_seconds: float = 5.0,
    sleeper: Any = time.sleep,
) -> dict[str, Any]:
    """Temporarily invert one allow-listed switch and restore the full tone.

    PreviewManager performs complete readback verification after the temporary
    write.  This helper then restores the captured base and requires a final
    byte-exact comparison of every current-tone block.  It never invokes a
    persistent channel-memory write.
    """

    proof = DEVICE_PREVIEW_PROOFS.get(control)
    if proof is None:
        raise TransactionError(f"unsupported device preview proof: {control}")
    if hold_seconds < 0 or hold_seconds > 10:
        raise TransactionError("preview proof hold must be between 0 and 10 seconds")

    block, parameter = proof["block"], proof["parameter"]
    base = application.read_current_tone()
    before = base["parameters"][block][parameter]
    metadata = require_controller_parameter(
        application.controller_parameter_metadata, block, parameter
    )
    require_exact_parameter_value(metadata, before, label="preview proof base value")
    if proof["operation"] == "toggle":
        if before not in {0, 1}:
            raise TransactionError(
                f"preview proof target is not Boolean state: {block} / {parameter}"
            )
        preview_value = 1 - before
    elif proof["operation"] == "step":
        maximum = int(metadata["maximum"])
        minimum = int(metadata["minimum"])
        preview_value = before + 1 if before < maximum else before - 1
        if preview_value < minimum:
            raise TransactionError(
                f"preview proof target has no reversible neighbor: {block} / {parameter}"
            )
    else:
        raise TransactionError(f"invalid preview proof operation: {proof['operation']}")
    target = copy.deepcopy(base)
    target["parameters"][block][parameter] = preview_value

    preview = application.begin_preview(base, target)
    try:
        sleeper(hold_seconds)
    finally:
        restored = application.cancel_preview(preview["transactionId"])

    final = application.read_current_tone()
    base_set = preset_tool.tone_to_param_set(base, application.schema)
    final_set = preset_tool.tone_to_param_set(final, application.schema)
    if final_set != base_set:
        raise TransactionError(
            "preview restore completed but the final complete tone differs from base"
        )

    selection = getattr(transport, "current_patch_selection", None)
    return {
        "ok": True,
        "mode": "reversible-preview-proof",
        "deviceIdentity": application.device_identity,
        "currentPatchSelection": None if selection is None else list(selection),
        "control": control,
        "block": block,
        "parameter": parameter,
        "beforeValue": before,
        "previewValue": preview_value,
        "holdSeconds": hold_seconds,
        "preview": preview,
        "restore": restored,
        "finalTone": application.validate(final),
        "fullRestoreVerified": True,
        "persistentWritesPerformed": False,
    }


def reversible_navigation_proof_result(
    application: "Application",
    transport: DeviceTransport,
    *,
    target_index: int,
    hold_seconds: float = 5.0,
    sleeper: Any = time.sleep,
) -> dict[str, Any]:
    """Recall one raw patch index, return, and restore the captured working tone."""

    read_selection = getattr(transport, "read_current_patch_selection", None)
    select_index = getattr(transport, "select_patch_index", None)
    if not callable(read_selection) or not callable(select_index):
        raise TransactionError("transport does not support patch navigation")
    if isinstance(target_index, bool) or target_index not in range(9):
        raise TransactionError("KATANA-100 navigation target must be raw index 0..8")
    if hold_seconds < 0 or hold_seconds > 10:
        raise TransactionError("navigation proof hold must be between 0 and 10 seconds")

    original_selection = read_selection()
    if original_selection[0] != 0 or original_selection[1] not in range(9):
        raise TransactionError(
            f"unsupported current KATANA-100 selection bytes: {original_selection}"
        )
    original_index = original_selection[1]
    if target_index == original_index:
        raise TransactionError("navigation proof target is already selected")

    base = application.read_current_tone()
    base_set = preset_tool.tone_to_param_set(base, application.schema)
    selected_tone: dict[str, Any] | None = None
    try:
        target_selection = select_index(target_index)
        selected_tone = application.read_current_tone()
        sleeper(hold_seconds)
    finally:
        restored_selection = select_index(original_index)

    final = application.read_current_tone()
    final_set = preset_tool.tone_to_param_set(final, application.schema)
    restored_working_blocks: list[str] = []
    if final_set != base_set:
        restored_working_blocks = [
            path
            for path in changed_blocks(final_set, base_set)
            if "READONLY" not in path
        ]
        if restored_working_blocks:
            transport.write_current_patch(base_set, restored_working_blocks)
        final = application.read_current_tone()
        final_set = preset_tool.tone_to_param_set(final, application.schema)
    if final_set != base_set:
        raise TransactionError(
            "navigation returned to the original index but could not restore the working tone"
        )

    return {
        "ok": True,
        "mode": "reversible-navigation-proof",
        "deviceIdentity": application.device_identity,
        "originalSelection": list(original_selection),
        "targetSelection": list(target_selection),
        "restoredSelection": list(restored_selection),
        "holdSeconds": hold_seconds,
        "selectedTone": application.validate(selected_tone),
        "finalTone": application.validate(final),
        "workingToneBlocksRestored": restored_working_blocks,
        "fullRestoreVerified": True,
        "persistentWritesPerformed": False,
    }


def persistent_channel_write_result(
    application: "Application",
    transport: DeviceTransport,
    *,
    target_index: int,
    confirmation: str,
    backup_path: Path,
    expected_source_document: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Back up one A/B destination, persist the working tone, and verify it.

    This is intentionally a bounded personal-alpha operation rather than a
    general write endpoint.  The caller must name the exact destination twice,
    no active Preview may exist, and an existing backup is never overwritten.
    A failed or ambiguous command is recorded as unknown and is not silently
    retried or automatically recovered.
    """

    read_selection = getattr(transport, "read_current_patch_selection", None)
    select_index = getattr(transport, "select_patch_index", None)
    write_memory = getattr(transport, "write_patch_memory", None)
    if not all(callable(method) for method in (
        read_selection, select_index, write_memory
    )):
        raise TransactionError("transport does not support persistent channel writes")
    if isinstance(target_index, bool) or target_index not in range(1, 9):
        raise TransactionError(
            "KATANA-100 persistent write destination must be raw index 1..8; "
            "Panel is excluded"
        )
    target_label = KATANA_100_PATCH_LABELS[target_index]
    expected_confirmation = f"WRITE {target_label}"
    if confirmation != expected_confirmation:
        raise TransactionError(
            f"persistent write requires exact confirmation: {expected_confirmation}"
        )
    if backup_path.exists():
        raise TransactionError(f"persistent write backup already exists: {backup_path}")
    transaction = application.transaction_status()
    if transaction["writesLocked"]:
        raise TransactionError(
            "persistent write is locked while Preview state is not clean: "
            f"{transaction['state']}"
        )

    original_selection = read_selection()
    if original_selection[0] != 0 or original_selection[1] not in range(9):
        raise TransactionError(
            f"unsupported current KATANA-100 selection bytes: {original_selection}"
        )
    original_index = original_selection[1]
    source_tone = application.read_current_tone()
    source_set = preset_tool.tone_to_param_set(source_tone, application.schema)
    if expected_source_document is not None:
        expected_source_set = preset_tool.tone_to_param_set(
            expected_source_document, application.schema
        )
        if source_set != expected_source_set:
            raise TransactionError(
                "Workbench Draft is not the amp working sound; Preview and Keep "
                "the Draft before writing channel memory"
            )
    backup_journal = FileJournal(backup_path)
    backup_record: dict[str, Any] | None = None
    restored_selection: tuple[int, int] | None = None

    try:
        destination_selection = select_index(target_index)
        if destination_selection != (0, target_index):
            raise TransactionError(
                f"destination selection did not reach {target_label}: "
                f"{destination_selection}"
            )
        destination_tone = application.read_current_tone()
        destination_set = preset_tool.tone_to_param_set(
            destination_tone, application.schema
        )
        backup_record = {
            "format": "katana-gen3-channel-write-backup",
            "formatVersion": 1,
            "status": "backup-complete",
            "capturedAtUtc": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "deviceIdentity": application.device_identity,
            "schemaSha256": application.schema_sha256,
            "source": {
                "index": original_index,
                "label": KATANA_100_PATCH_LABELS[original_index],
                "toneHash": payload_hash(source_set),
                "tone": source_tone,
            },
            "destination": {
                "index": target_index,
                "label": target_label,
                "toneHashBeforeWrite": payload_hash(destination_set),
                "toneBeforeWrite": destination_tone,
            },
        }
        backup_journal.write(backup_record)
        persisted_backup = backup_journal.load()
        if persisted_backup != backup_record:
            raise TransactionError("persistent write backup readback verification failed")
        application.validate(persisted_backup["source"]["tone"])
        application.validate(persisted_backup["destination"]["toneBeforeWrite"])
    finally:
        restored_selection = select_index(original_index)
        restored_tone = application.read_current_tone()
        restored_set = preset_tool.tone_to_param_set(
            restored_tone, application.schema
        )
        if restored_set != source_set:
            repair_blocks = [
                path
                for path in changed_blocks(restored_set, source_set)
                if "READONLY" not in path
            ]
            if repair_blocks:
                transport.write_current_patch(source_set, repair_blocks)
            restored_tone = application.read_current_tone()
            restored_set = preset_tool.tone_to_param_set(
                restored_tone, application.schema
            )
        if restored_selection != original_selection or restored_set != source_set:
            raise TransactionError(
                "destination backup completed but the original working tone "
                "could not be restored; persistent write was not attempted"
            )

    if backup_record is None:
        raise TransactionError("destination backup was not completed")
    backup_record["status"] = "write-pending"
    backup_record["writeStartedAtUtc"] = (
        datetime.now(UTC).isoformat().replace("+00:00", "Z")
    )
    backup_journal.write(backup_record)
    try:
        written_selection = write_memory(target_index)
    except Exception as exc:
        backup_record["status"] = "unknown"
        backup_record["error"] = str(exc)
        backup_journal.write(backup_record)
        raise TransactionError(
            "persistent write outcome is unknown; do not retry blindly and use "
            f"the local backup for comparison: {backup_path}"
        ) from exc

    backup_record["status"] = "write-acknowledged"
    backup_record["writeAcknowledgedAtUtc"] = (
        datetime.now(UTC).isoformat().replace("+00:00", "Z")
    )
    backup_journal.write(backup_record)
    verified_selection = read_selection()
    verified_tone = application.read_current_tone()
    verified_set = preset_tool.tone_to_param_set(verified_tone, application.schema)
    if written_selection != (0, target_index) or verified_selection != (0, target_index):
        backup_record["status"] = "conflict"
        backup_record["error"] = (
            f"write acknowledged but selection is {verified_selection}, "
            f"expected {(0, target_index)}"
        )
        backup_journal.write(backup_record)
        raise TransactionError(backup_record["error"])
    if verified_set != source_set:
        backup_record["status"] = "conflict"
        backup_record["error"] = (
            "write acknowledged but complete destination readback differs from source"
        )
        backup_journal.write(backup_record)
        raise TransactionError(backup_record["error"])

    backup_record["status"] = "verified"
    backup_record["verifiedAtUtc"] = (
        datetime.now(UTC).isoformat().replace("+00:00", "Z")
    )
    backup_record["destination"]["toneHashAfterWrite"] = payload_hash(verified_set)
    backup_record.pop("error", None)
    backup_journal.write(backup_record)
    return {
        "ok": True,
        "mode": "persistent-channel-write-proof",
        "deviceIdentity": application.device_identity,
        "sourceSelection": list(original_selection),
        "sourceLabel": KATANA_100_PATCH_LABELS[original_index],
        "destinationSelection": list(verified_selection),
        "destinationLabel": target_label,
        "backupPath": str(backup_path),
        "backupStatus": backup_record["status"],
        "completeReadbackVerified": True,
        "persistentWritesPerformed": True,
    }


class Application:
    def __init__(
        self,
        transport: DeviceTransport | None = None,
        *,
        device_identity: str | None = None,
        journal_path: Path | None = None,
        library_root: Path | None = None,
        library_index_path: Path | None = None,
        master_library_root: Path | None = None,
        channel_write_backup_root: Path | None = None,
        effect_metadata_path: Path | None = None,
        effect_asset_root: Path | None = None,
    ) -> None:
        self.schema_path = ROOT / "schema" / "katana_gen3.json"
        self.schema = preset_tool.load_json(self.schema_path)
        self.schema_sha256 = hashlib.sha256(self.schema_path.read_bytes()).hexdigest()
        self.controller_parameter_metadata = controller_parameter_catalog(self.schema)
        self.parameter_catalog = ParameterCatalog(self.schema, self.schema_sha256)
        self._parameter_entries_by_key = {
            entry["key"]: entry
            for entry in self.parameter_catalog.document()["entries"]
        }
        self.semantic_registry = SemanticRegistry.load(
            ROOT / "semantics" / "katana_gen3_semantics.json"
        )
        self.editor_manifest = EditorManifest(
            self.parameter_catalog, semantics=self.semantic_registry
        )
        self.transport = transport or OfflineTransport()
        self.device_identity = device_identity
        self.transport_available = not isinstance(self.transport, OfflineTransport)
        self._device_lock = threading.RLock()
        self._session_revision = 0
        self._amp_observation: AmpObservation | None = None
        self._sync_checkpoint: SyncCheckpoint | None = None
        self._draft_matches_amp: bool | None = None
        self.preview = PreviewManager(
            self.transport,
            FileJournal(journal_path or ROOT / ".runtime" / "preview-journal.json"),
        )
        self.library = LocalToneLibrary(
            library_root or ROOT / "presets",
            library_index_path or ROOT / ".runtime" / "library-index.json",
            self.schema,
            self.schema_path,
        )
        self.master_library = (
            None
            if master_library_root is None
            else MasterToneLibrary(
                master_library_root, self.schema, self.schema_path
            )
        )
        self.workbench = ToneWorkbench(
            self.schema,
            self.schema_path,
            draft_store=self.master_library,
        )
        self.audition = AuditionSession()
        self.channel_write_backup_root = (
            channel_write_backup_root
            or ROOT / ".runtime" / "channel-write-backups"
        )
        self.effects = EffectCatalog.from_generated_root(
            ROOT / "generated",
            metadata_path=(
                effect_metadata_path
                or ROOT / ".runtime" / "effects" / "presentations.json"
            ),
            asset_root=(
                effect_asset_root
                or ROOT / ".runtime" / "effects" / "assets"
            ),
        )

    def capabilities(self) -> dict[str, Any]:
        transaction = self.transaction_status()
        persistent_status = self.channel_write_status()
        persistent_writes_available = self.transport_available and all(
            callable(getattr(self.transport, method, None))
            for method in (
                "read_current_patch_selection",
                "select_patch_index",
                "write_patch_memory",
            )
        )
        return {
            "serviceVersion": SERVICE_VERSION,
            "device": "KATANA Gen3",
            "transport": {
                "mode": "device" if self.transport_available else "offline",
                "connected": self.transport_available,
                "readsAvailable": self.transport_available,
                "previewAvailable": self.transport_available,
                "persistentWritesAvailable": persistent_writes_available,
            },
            "documents": {
                "tone": {"read": True, "edit": True, "validate": True, "diff": True},
                "system": {"read": True, "edit": True, "validate": True, "diff": True},
            },
            "forensicSurface": {
                "classifiedCatalog": True,
                "editorManifest": True,
                "parameterInstances": self.parameter_catalog.summary()["parameterInstances"],
                "unclassifiedUiEntries": self.parameter_catalog.summary()["unclassifiedUiEntries"],
                "toneEditorControls": self.editor_manifest.document(scope="tone")[
                    "summary"
                ]["controls"],
                "completeHumanSemanticControls": self.editor_manifest.document(
                    scope="tone"
                )["summary"]["humanSemanticCoverage"].get("complete", 0),
            },
            "library": {
                "mode": "local-only",
                "root": str(self.library.root),
                "cloud": False,
                "derivedIndex": True,
                "masterToneStore": self.master_library is not None,
                "masterToneRoot": (
                    None
                    if self.master_library is None
                    else str(self.master_library.root)
                ),
            },
            "workbench": {
                "singleCanonicalDraft": True,
                "versionedEdits": True,
                "undoRedo": True,
                "temporaryAudition": {
                    "alternatives": ["A", "B"],
                    "persistence": "session-only",
                    "ampMemoryWrite": False,
                },
                "persistence": (
                    "sqlite-when-master-tone-open"
                    if self.master_library is not None
                    else "memory-only"
                ),
                "deviceWrites": persistent_writes_available,
            },
            "effects": {
                "canonicalAlgorithms": self.effects.document()["summary"]["algorithms"],
                "presentationPersistence": "local-service",
                "managedAssets": ["image/png", "image/jpeg", "image/webp"],
                "toneStateOwner": False,
                "deviceWrites": False,
            },
            "controllers": {
                "normalizedMapping": True,
                "writesEnabled": False,
                "workbenchEditsEnabled": True,
                "gafcFunctionalProfile": "proof-contract-only",
            },
            "transactions": {
                "preview": "live-verified-continuous",
                "apply": "working-state-only",
                "persistentMemoryWrite": (
                    "guarded-explicit" if persistent_writes_available else "unavailable"
                ),
                "recoveryJournal": True,
                "state": transaction["state"],
                "writesLocked": transaction["writesLocked"],
                "persistentWriteStatus": persistent_status["status"],
                "persistentWritesLocked": persistent_status["writesLocked"],
            },
            "excluded": {
                "blocks": [
                    POWER_CONTROL_BLOCK,
                    *sorted(KATANA_100_UNSUPPORTED_TONE_BLOCKS),
                ],
                "reason": (
                    "Power Control is product-excluded; Solo Delay is present "
                    "in the protocol model but unsupported on KATANA-100"
                ),
            },
        }

    def transaction_status(self) -> dict[str, Any]:
        """Expose durable transaction truth without inventing optimistic state."""

        try:
            record = self.preview.journal.load()
        except (OSError, ValueError, TransactionError) as exc:
            return {
                "state": "unknown",
                "writesLocked": True,
                "transactionId": None,
                "changedBlocks": [],
                "error": str(exc),
            }
        if record is None:
            return {
                "state": "idle",
                "writesLocked": False,
                "transactionId": None,
                "changedBlocks": [],
                "error": None,
            }
        state = record.get("status")
        if state not in {
            "prepared",
            "active",
            "updating",
            "recovery_pending",
            "conflict",
            "applied",
            "recovered",
        }:
            state = "unknown"
        return {
            "state": state,
            "writesLocked": state not in {"applied", "recovered"},
            "transactionId": record.get("transactionId"),
            "changedBlocks": list(record.get("changedBlocks", [])),
            "error": record.get("error"),
        }

    def version_info(self) -> dict[str, Any]:
        return {
            "serviceVersion": SERVICE_VERSION,
            "schemaSha256": self.schema_sha256,
            "schemaDevice": self.schema.get("device", {}).get("name"),
            "toneStudioVersion": self.schema.get("device", {}).get("tone_studio_version"),
            "pythonVersion": platform.python_version(),
            "platform": platform.platform(),
        }

    def self_test(self) -> dict[str, Any]:
        tone = preset_tool.load_json(ROOT / "presets" / "electric-wizard.tone.json")
        system = preset_tool.load_json(ROOT / "system" / "current.system.json")
        tone_result = self.validate(tone)
        system_result = self.validate(system)
        profile = preset_tool.load_json(
            ROOT / "profiles" / "gafc-functional-proof.profile.json"
        )
        mapper = ControllerMapper(self.schema, profile)
        catalog_summary = self.parameter_catalog.summary()
        return {
            "ok": True,
            **self.version_info(),
            "resources": {
                "toneBlocks": tone_result["blocks"],
                "systemBlocks": system_result["blocks"],
                "controllerMappings": len(mapper.mappings),
                "controllerParameterTargets": len(self.controller_parameter_metadata),
                "parameterCatalogInstances": catalog_summary["parameterInstances"],
                "unclassifiedUiEntries": catalog_summary["unclassifiedUiEntries"],
            },
            "deviceDependencyAvailable": importlib.util.find_spec("rtmidi") is not None,
            "deviceOpened": False,
        }

    def validate(self, document: dict[str, Any]) -> dict[str, Any]:
        self._reject_power_control(document)
        param_set, block_set = preset_tool.document_param_set(
            document, self.schema, self.schema_path
        )
        return {
            "valid": True,
            "scope": "system" if block_set == "system_block_set" else "tone",
            "blocks": len(param_set),
            "bytes": sum(len(data) for data in param_set.values()),
        }

    def diff(self, left: dict[str, Any], right: dict[str, Any]) -> dict[str, Any]:
        self._reject_power_control(left)
        self._reject_power_control(right)
        left_decoded = preset_tool.decode_document(left, self.schema, self.schema_path)
        right_decoded = preset_tool.decode_document(right, self.schema, self.schema_path)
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
        changes = []
        for block, parameter in sorted(set(left_values) | set(right_values)):
            before = left_values.get((block, parameter))
            after = right_values.get((block, parameter))
            if before != after:
                changes.append({
                    "block": block,
                    "parameter": parameter,
                    "before": before,
                    "after": after,
                    "beforeDisplay": preset_tool.format_value(parameter, before),
                    "afterDisplay": preset_tool.format_value(parameter, after),
                })
        return {"changes": changes, "count": len(changes)}

    def chain(self, document: dict[str, Any]) -> dict[str, Any]:
        decoded = preset_tool.decode_document(document, self.schema, self.schema_path)
        chain, selectors = preset_tool.resolve_chain(decoded)
        return {"blocks": chain, "selectors": selectors}

    def library_index(self, *, refresh: bool = False) -> dict[str, Any]:
        return self.library.scan() if refresh else self.library.current()

    def editor_contract(self, *, scope: str) -> dict[str, Any]:
        if scope not in {"tone", "system"}:
            raise ApiError(
                HTTPStatus.BAD_REQUEST,
                "invalid_editor_scope",
                "editor scope must be tone or system",
            )
        return self.editor_manifest.document(scope=scope)

    def list_master_tones(self) -> dict[str, Any]:
        library = self._require_master_library()
        tones = library.list_tones()
        return {"tones": tones, "count": len(tones), "persistence": "sqlite"}

    def library_workspace(self) -> dict[str, Any]:
        """Return one truthful read model for the first-class local Library."""

        library = self._require_master_library()
        tones = library.list_tones()
        try:
            workbench = self.workbench.current()
        except WorkbenchError:
            workbench = None
        active_tone = None
        if isinstance(workbench, dict) and isinstance(workbench.get("toneId"), str):
            active_tone = library.get_tone(workbench["toneId"])
        audition = self.audition.status(workbench) if workbench else self.audition.status()
        transaction = self.transaction_status()
        managed = bool(workbench and workbench.get("persistence") == "sqlite")
        return {
            "format": "katana-gen3-library-workspace",
            "persistence": "sqlite",
            "cloud": False,
            "tones": tones,
            "count": len(tones),
            "active": None if active_tone is None else {
                "masterTone": active_tone,
                "workbench": workbench,
            },
            "audition": audition,
            "device": {
                "connected": self.transport_available,
                "transactionState": transaction["state"],
                "persistentWriteAvailable": self.transport_available,
            },
            "actions": {
                "createMasterTone": workbench is not None and not managed,
                "openMasterTone": audition["status"] != "active",
                "saveRevision": managed,
                "startAudition": managed and audition["status"] == "idle",
                "switchAudition": audition["status"] == "active",
                "saveVariant": audition["status"] == "active",
                "exportToneJson": workbench is not None,
                "exportToneStudioTsl": workbench is not None,
                "preview": self.transport_available and workbench is not None,
                "persistentAmpWrite": self.transport_available and managed,
            },
            "boundaries": {
                "openingWritesAmpMemory": False,
                "previewWritesAmpMemory": False,
                "localSaveWritesAmpMemory": False,
                "persistentAmpWriteRequiresSeparateConfirmation": True,
                "powerControlExcluded": True,
            },
        }

    def _guard_tone_change(self) -> None:
        if self.audition.status().get("status") == "active":
            raise ApiError(409, "audition_active", "Finish or discard the active A/B audition before switching tones.")
        if self.transaction_status()["writesLocked"]:
            raise ApiError(409, "transaction_pending", "Keep, restore or recover the Preview before switching tones.")

    def import_master_tone(
        self, document: dict[str, Any], *, master_name: str | None = None
    ) -> dict[str, Any]:
        self._reject_power_control(document)
        self._guard_tone_change()
        library = self._require_master_library()
        tone = library.import_v1(document, master_name=master_name)
        return self._open_master_tone_value(tone)

    def open_master_tone(self, tone_id: object) -> dict[str, Any]:
        if not isinstance(tone_id, str) or not tone_id:
            raise ApiError(400, "invalid_request", "toneId is required")
        self._guard_tone_change()
        tone = self._require_master_library().get_tone(tone_id)
        return self._open_master_tone_value(tone)

    def copy_revision(self, body: dict[str, Any]) -> dict[str, Any]:
        """Fork a verified immutable version. Keep the original Draft intact."""
        if set(body) - {"locale"} != {"toneId", "revisionId"} or not all(
            isinstance(value, str) and value for value in body.values()
        ):
            raise ApiError(400, "invalid_request", "toneId and revisionId required")
        self._guard_tone_change()
        if self._workbench_is_open():
            draft = self.workbench_state()
            if draft.get("dirty") and draft.get("persistence") != "sqlite":
                raise ApiError(409, "unsaved", "Tallenna nykyinen luonnos ensin.")
        library = self._require_master_library()
        master = library.get_tone(body["toneId"])
        for revision in master["revisions"]:
            if revision["revisionId"] == body["revisionId"]:
                document = library.load_revision(revision["revisionId"])
                suffix = "kopio" if body.get("locale", "fi") == "fi" else "copy"
                name = f"{master['name'][:46]} · r{revision['ordinal']:02d} {suffix}"
                return self.import_master_tone(document, master_name=name)
        raise ApiError(404, "revision_missing", "Versiota ei löytynyt tästä soundista.")

    def inspect_master_tone(self, tone_id: object) -> dict[str, Any]:
        if not isinstance(tone_id, str) or not tone_id:
            raise ApiError(400, "invalid_request", "toneId is required")
        tone = self._require_master_library().get_tone(tone_id)
        return {
            "masterTone": tone,
            "active": tone_id == self.workbench.current().get("toneId")
            if self._workbench_is_open()
            else False,
            "mutatesWorkbench": False,
            "writesAmpMemory": False,
        }

    def _workbench_is_open(self) -> bool:
        try:
            self.workbench.current()
            return True
        except WorkbenchError:
            return False

    def import_interchange(self, body: dict[str, Any]) -> dict[str, Any]:
        allowed = {"document", "patchIndex", "masterName"}
        if "document" not in body or set(body) - allowed:
            raise ApiError(
                HTTPStatus.BAD_REQUEST,
                "invalid_request",
                "interchange import requires document and optional patchIndex/masterName",
            )
        patch_index = body.get("patchIndex", 0)
        master_name = body.get("masterName")
        if master_name is not None and not isinstance(master_name, str):
            raise ApiError(400, "invalid_request", "masterName must be a string")
        tone, source_format = self._decode_interchange(body["document"], patch_index)
        imported = self.import_master_tone(tone, master_name=master_name)
        return {
            "sourceFormat": source_format,
            "patchIndex": patch_index,
            **imported,
        }

    def _decode_interchange(
        self, document: object, patch_index: object
    ) -> tuple[dict[str, Any], str]:
        if not isinstance(document, dict):
            raise ApiError(400, "invalid_request", "interchange document is required")
        if (
            isinstance(patch_index, bool)
            or not isinstance(patch_index, int)
            or patch_index < 0
        ):
            raise ApiError(400, "invalid_request", "patchIndex must be a non-negative integer")
        try:
            if document.get("format") == "katana-gen3-tone":
                if patch_index != 0:
                    raise ApiError(
                        400,
                        "invalid_request",
                        "patchIndex must be zero for a .tone.json document",
                    )
                tone = document
                source_format = "tone-json"
            elif "formatRev" in document or "device" in document:
                tone = preset_tool.tsl_to_tone(
                    document,
                    self.schema,
                    self.schema_path,
                    patch_index,
                )
                source_format = "tone-studio-tsl"
            else:
                raise ApiError(
                    400,
                    "unsupported_interchange_format",
                    "document is neither a Katana .tone.json nor Gen 3 Tone Studio .tsl",
                )
        except preset_tool.PresetError as exc:
            raise ApiError(
                400,
                "invalid_interchange_document",
                str(exc),
            ) from exc
        return tone, source_format

    def _trial_state(
        self, body: dict[str, Any]
    ) -> tuple[dict[str, Any], dict[str, Any] | None]:
        """Check the exact Draft and any explicitly continued Preview under the device lock."""
        state = self.workbench.assert_version(
            draft_id=body["draftId"], expected_version=body["expectedVersion"]
        )
        if self.channel_write_status()["writesLocked"]:
            raise ApiError(409, "persistent_write_resolution_required",
                           "Resolve the previous channel write before switching tones.")
        if "transactionId" not in body:
            self._guard_tone_change()
            return state, None

        transaction_id = body["transactionId"]
        if not isinstance(transaction_id, str) or not transaction_id:
            raise ApiError(400, "invalid_request", "transactionId must be a non-empty string")
        if self.audition.status().get("status") == "active":
            raise ApiError(409, "audition_active", "Finish the A/B audition first.")
        self._require_transport()
        if self.transaction_status()["state"] != "active":
            raise ApiError(409, "transaction_pending", "Refresh the amp and check the Preview.")
        record = self.preview.journal.load()
        if (
            not record or record.get("status") != "active"
            or record.get("transactionId") != transaction_id
            or record.get("deviceIdentity") != self.device_identity
            or record.get("schemaSha256") != self.schema_sha256
        ):
            raise ApiError(409, "transaction_pending", "The active Preview has changed.")
        return state, record

    def try_interchange(self, body: dict[str, Any]) -> dict[str, Any]:
        """Try one patch without creating a Master Tone or starting a Preview."""
        fields = {"document", "patchIndex", "draftId", "expectedVersion"}
        if set(body) - {"transactionId", "discardEdits"} != fields or not isinstance(
            body.get("discardEdits", False), bool
        ):
            raise ApiError(400, "invalid_request", "Invalid temporary tone request.")
        with self._device_lock:
            state, record = self._trial_state(body)
            if state["dirty"] and state["persistence"] == "memory-only" and not body.get("discardEdits"):
                raise ApiError(409, "unsaved", "Save or explicitly discard your unsaved edits first.")
            tone, _ = self._decode_interchange(body["document"], body["patchIndex"])
            self._reject_power_control(tone)

            # Stage validation and Draft creation before touching the amp. A failed
            # readback or update must leave the previous Draft and its undo stack intact.
            trial = ToneWorkbench(self.schema, self.schema_path, draft_store=self.master_library)
            draft = trial.open(tone)
            preview = None
            if record is not None:
                # The interchange document is unmodified. Keep non-writable blocks
                # from the original restore point only in the audible target.
                base = self._tone_from_param_set(record["baseParamSet"])
                target = copy.deepcopy(tone)
                for block, values in base["parameters"].items():
                    if "READONLY" in block or block in KATANA_100_UNSUPPORTED_TONE_BLOCKS:
                        target["parameters"][block] = values
                preview = self.update_preview(record["transactionId"], target)
            self.workbench = trial
            return {"workbench": draft, "preview": preview}

    def save_workbench_tone(self, body: dict[str, Any]) -> dict[str, Any]:
        """Save the current temporary tone exactly once without changing the amp."""
        required = {"draftId", "expectedVersion", "masterName"}
        if set(body) - {"transactionId"} != required or not isinstance(body["masterName"], str):
            raise ApiError(400, "invalid_request", "Invalid temporary tone save request.")
        with self._device_lock:
            state, _ = self._trial_state(body)
            if state["persistence"] != "memory-only":
                raise ApiError(409, "already_saved", "This Draft already belongs to a library tone.")
            library = self._require_master_library()
            self._reject_power_control(state["document"])
            tone = library.import_v1(state["document"], master_name=body["masterName"])
            return self._open_master_tone_value(tone)

    @staticmethod
    def _export_stem(tone_name: str) -> str:
        ascii_name = tone_name.encode("ascii", "ignore").decode("ascii").casefold()
        return re.sub(r"[^a-z0-9]+", "-", ascii_name).strip("-")[:64] or "untitled-tone"

    def export_workbench(self, body: dict[str, Any]) -> dict[str, Any]:
        allowed = {"draftId", "expectedVersion", "format", "livesetName"}
        required = {"draftId", "expectedVersion", "format"}
        missing = sorted(required - set(body))
        extra = sorted(set(body) - allowed)
        if missing or extra:
            raise ApiError(
                400,
                "invalid_request",
                f"interchange export shape mismatch; missing={missing}, extra={extra}",
            )
        export_format = body["format"]
        liveset_name = body.get("livesetName")
        if export_format not in {"tone-json", "tone-studio-tsl"}:
            raise ApiError(
                400,
                "unsupported_interchange_format",
                "format must be tone-json or tone-studio-tsl",
            )
        if liveset_name is not None and not isinstance(liveset_name, str):
            raise ApiError(400, "invalid_request", "livesetName must be a string")
        state = self.workbench.assert_version(
            draft_id=body["draftId"],
            expected_version=body["expectedVersion"],
        )
        tone = state["document"]
        self._reject_power_control(tone)
        stem = self._export_stem(tone["toneName"])
        if export_format == "tone-json":
            document = tone
            file_name = f"{stem}.tone.json"
        else:
            document = preset_tool.tone_to_tsl(tone, self.schema, liveset_name)
            file_name = f"{stem}.tsl"
        content = json.dumps(document, indent=2, ensure_ascii=True) + "\n"
        encoded = content.encode("utf-8")
        return {
            "format": export_format,
            "fileName": file_name,
            "contentType": "application/json",
            "sizeBytes": len(encoded),
            "sha256": hashlib.sha256(encoded).hexdigest(),
            "content": content,
            "draft": {
                "draftId": state["draftId"],
                "version": state["version"],
                "documentHash": state["currentDocumentHash"],
            },
        }

    def _open_master_tone_value(self, tone: dict[str, Any]) -> dict[str, Any]:
        library = self._require_master_library()
        draft = tone.get("draft")
        if not isinstance(draft, dict):
            raise ApiError(
                409,
                "master_tone_has_no_draft",
                "Master Tone has no recoverable Working Draft",
            )
        base_revision_id = draft.get("baseRevisionId")
        if not isinstance(base_revision_id, str) or not base_revision_id:
            raise ApiError(
                409,
                "draft_has_no_base",
                "Working Draft has no exact base revision",
            )
        base_document = library.load_revision(base_revision_id)
        workbench = self.workbench.restore(
            draft=draft,
            base_document=base_document,
        )
        return {"masterTone": tone, "workbench": workbench}

    def save_workbench_revision(self, body: dict[str, Any]) -> dict[str, Any]:
        allowed = {"draftId", "expectedVersion", "name", "makeReference"}
        required = {"draftId", "expectedVersion"}
        missing = sorted(required - set(body))
        extra = sorted(set(body) - allowed)
        if missing or extra:
            raise ApiError(
                400,
                "invalid_request",
                f"save revision shape mismatch; missing={missing}, extra={extra}",
            )
        name = body.get("name")
        make_reference = body.get("makeReference", False)
        if name is not None and not isinstance(name, str):
            raise ApiError(400, "invalid_request", "revision name must be a string")
        if not isinstance(make_reference, bool):
            raise ApiError(400, "invalid_request", "makeReference must be boolean")
        state = self.workbench.assert_version(
            draft_id=body["draftId"],
            expected_version=body["expectedVersion"],
        )
        if state["persistence"] != "sqlite":
            raise ApiError(
                409,
                "unmanaged_workbench",
                "Save revision requires a managed Master Tone Draft",
            )
        library = self._require_master_library()
        saved = library.save_revision(
            draft_id=body["draftId"],
            expected_version=body["expectedVersion"],
            name=name,
            make_reference=make_reference,
        )
        if saved["sameSoundDifferentDocument"]:
            return {
                **saved,
                "workbench": self.workbench.current(),
                "requiresMetadataDecision": True,
            }
        audition_finished = None
        if self.audition.status().get("status") == "active":
            audition_finished = self.audition.finish(
                state, outcome="saved-revision"
            )
        base_document = library.load_revision(saved["revision"]["revisionId"])
        workbench = self.workbench.restore(
            draft=saved["draft"],
            base_document=base_document,
        )
        return {**saved, "workbench": workbench, "audition": audition_finished}

    def _channel_write_entries(self) -> list[dict[str, Any]]:
        root = self.channel_write_backup_root
        if not root.exists():
            return []
        entries: list[dict[str, Any]] = []
        for path in sorted(root.glob("*.json")):
            if path.is_symlink():
                entries.append({
                    "path": path,
                    "record": None,
                    "status": "unknown",
                    "error": "channel-write backup cannot be a symbolic link",
                    "acknowledged": False,
                    "writesLocked": True,
                })
                continue
            try:
                record = FileJournal(path).load()
                if (
                    not isinstance(record, dict)
                    or record.get("format") != "katana-gen3-channel-write-backup"
                    or not isinstance(record.get("status"), str)
                ):
                    raise ValueError("channel-write backup has an invalid contract")
                status = record["status"]
                acknowledged = record.get("acknowledged") is True
                entries.append({
                    "path": path,
                    "record": record,
                    "status": status,
                    "error": record.get("error"),
                    "acknowledged": acknowledged,
                    "writesLocked": (
                        status in UNRESOLVED_CHANNEL_WRITE_STATUSES
                        and not acknowledged
                    ),
                })
            except (OSError, ValueError, TransactionError) as exc:
                entries.append({
                    "path": path,
                    "record": None,
                    "status": "unknown",
                    "error": str(exc),
                    "acknowledged": False,
                    "writesLocked": True,
                })
        return entries

    @staticmethod
    def _channel_write_summary(entry: dict[str, Any]) -> dict[str, Any]:
        record = entry["record"] or {}
        source = record.get("source") if isinstance(record.get("source"), dict) else {}
        destination = (
            record.get("destination")
            if isinstance(record.get("destination"), dict)
            else {}
        )
        return {
            "status": entry["status"],
            "writesLocked": entry["writesLocked"],
            "acknowledged": entry["acknowledged"],
            "backupPath": str(entry["path"]),
            "deviceIdentity": record.get("deviceIdentity"),
            "source": {
                "index": source.get("index"),
                "label": source.get("label"),
                "toneHash": source.get("toneHash"),
            },
            "destination": {
                "index": destination.get("index"),
                "label": destination.get("label"),
                "toneHashBeforeWrite": destination.get("toneHashBeforeWrite"),
                "toneHashAfterWrite": destination.get("toneHashAfterWrite"),
            },
            "capturedAtUtc": record.get("capturedAtUtc"),
            "writeStartedAtUtc": record.get("writeStartedAtUtc"),
            "writeAcknowledgedAtUtc": record.get("writeAcknowledgedAtUtc"),
            "verifiedAtUtc": record.get("verifiedAtUtc"),
            "acknowledgedAtUtc": record.get("acknowledgedAtUtc"),
            "error": entry["error"],
        }

    def channel_write_status(self) -> dict[str, Any]:
        entries = self._channel_write_entries()
        if not entries:
            return {
                "status": "idle",
                "writesLocked": False,
                "acknowledged": False,
                "backupPath": None,
                "unresolvedCount": 0,
                "historyCount": 0,
                "error": None,
            }
        unresolved = [entry for entry in entries if entry["writesLocked"]]
        selected = unresolved[-1] if unresolved else entries[-1]
        return {
            **self._channel_write_summary(selected),
            "unresolvedCount": len(unresolved),
            "historyCount": len(entries),
        }

    def acknowledge_channel_write(self, body: dict[str, Any]) -> dict[str, Any]:
        if set(body) != {"backupPath", "confirmation"}:
            raise ApiError(
                400,
                "invalid_request",
                "acknowledgement requires backupPath and confirmation",
            )
        backup_path = body["backupPath"]
        confirmation = body["confirmation"]
        if not isinstance(backup_path, str) or not isinstance(confirmation, str):
            raise ApiError(400, "invalid_request", "acknowledgement fields must be strings")
        entry = next(
            (
                candidate
                for candidate in self._channel_write_entries()
                if str(candidate["path"]) == backup_path
            ),
            None,
        )
        if entry is None or not entry["writesLocked"]:
            raise ApiError(
                409,
                "channel_write_not_unresolved",
                "the named channel-write backup is not an unresolved operation",
            )
        expected = f"ACKNOWLEDGE {entry['status'].upper()}"
        if confirmation != expected:
            raise ApiError(
                400,
                "acknowledgement_confirmation_required",
                f"type the exact confirmation: {expected}",
            )
        record = entry["record"]
        if not isinstance(record, dict):
            raise ApiError(
                409,
                "channel_write_backup_unreadable",
                "the unresolved backup is unreadable and must be inspected manually",
            )
        record["acknowledged"] = True
        record["acknowledgedStatus"] = entry["status"]
        record["acknowledgedAtUtc"] = (
            datetime.now(UTC).isoformat().replace("+00:00", "Z")
        )
        FileJournal(entry["path"]).write(record)
        return self.channel_write_status()

    def write_workbench_channel(self, body: dict[str, Any]) -> dict[str, Any]:
        """Persist the exact heard Draft to one named A/B memory location."""

        allowed = {"draftId", "expectedVersion", "targetIndex", "confirmation"}
        if set(body) != allowed:
            raise ApiError(
                HTTPStatus.BAD_REQUEST,
                "invalid_request",
                "channel write requires draftId, expectedVersion, targetIndex, and confirmation",
            )
        self._require_transport()
        target_index = body["targetIndex"]
        if isinstance(target_index, bool) or target_index not in range(1, 9):
            raise ApiError(
                HTTPStatus.BAD_REQUEST,
                "invalid_write_destination",
                "KATANA-100 channel write destination must be A:CH1..B:CH4; Panel is excluded",
            )
        confirmation = body["confirmation"]
        target_label = KATANA_100_PATCH_LABELS[target_index]
        if confirmation != f"WRITE {target_label}":
            raise ApiError(
                HTTPStatus.BAD_REQUEST,
                "write_confirmation_required",
                f"type the exact confirmation: WRITE {target_label}",
            )
        persistent_status = self.channel_write_status()
        if persistent_status["writesLocked"]:
            raise ApiError(
                HTTPStatus.CONFLICT,
                "persistent_write_resolution_required",
                "a previous channel-write outcome is unresolved; inspect and "
                f"acknowledge its backup first: {persistent_status['backupPath']}",
            )
        state = self.workbench.assert_version(
            draft_id=body["draftId"],
            expected_version=body["expectedVersion"],
        )
        timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S.%fZ")
        safe_label = target_label.lower().replace(":", "-")
        backup_path = self.channel_write_backup_root / f"{timestamp}-{safe_label}.json"
        try:
            with self._device_lock:
                result = persistent_channel_write_result(
                    self,
                    self.transport,
                    target_index=target_index,
                    confirmation=confirmation,
                    backup_path=backup_path,
                    expected_source_document=state["document"],
                )
        except TransactionError as exc:
            backup_status = None
            if backup_path.exists():
                try:
                    backup_status = FileJournal(backup_path).load().get("status")
                except (AttributeError, OSError, ValueError):
                    backup_status = "unknown"
            if backup_status in {"unknown", "conflict", "write-pending"}:
                code = (
                    "persistent_write_conflict"
                    if backup_status == "conflict"
                    else "persistent_write_unknown"
                )
                raise ApiError(
                    HTTPStatus.CONFLICT,
                    code,
                    f"{exc} Backup: {backup_path}",
                ) from exc
            if "not the amp working sound" in str(exc):
                raise ApiError(
                    HTTPStatus.CONFLICT,
                    "draft_not_on_amp",
                    str(exc),
                ) from exc
            raise ApiError(
                HTTPStatus.CONFLICT,
                "persistent_write_refused",
                str(exc),
            ) from exc
        return {
            **result,
            "workbench": state,
            "transaction": self.transaction_status(),
        }

    def studio_clean_document(self) -> dict[str, Any]:
        """Build a complete, editable Gen 3 tone from the schema's initial values."""
        blocks, groups = preset_tool.schema_indexes(self.schema)
        parameters = {}
        for path in self.schema["preset_block_set"]:
            if path == preset_tool.NAME_BLOCK:
                continue
            group = groups[blocks[path]["parameter_group"]]
            parameters[path] = {
                item["id"]: item["initial"] for item in group["parameters"]
            }
        # The schema starts with the external loop enabled. Bypass it so the
        # empty Draft also works without anything plugged into the return.
        parameters["PATCH%SENDRETURN"]["PRMID_PATCH_SENDRETURN_SW"] = 0
        # KATANA-100 leaves Solo Delay unsupported. Match its inactive value
        # in the bundled 100 capture, keeping the live mismatch guard intact.
        parameters["PATCH%SOLO_DELAY"]["PRMID_PATCH_SOLO_DELAY_EFFECT_LEVEL"] = 0
        parameters["PATCH%AMP"].update({
            "PRMID_PATCH_AMP_TYPE": 1,  # Clean
            "PRMID_PATCH_AMP_GAIN": 25,
            "PRMID_PATCH_AMP_VOLUME": 22,
        })
        document = {
            "$schema": "../schema/tone_file.schema.json",
            "format": preset_tool.TONE_FORMAT,
            "formatVersion": preset_tool.TONE_FORMAT_VERSION,
            "device": preset_tool.TSL_DEVICE,
            "toneName": "R-Sona Clean",
            "description": "",
            "tags": [],
            "provenance": {"kind": "studio-clean", "schemaSha256": self.schema_sha256},
            "parameters": parameters,
        }
        self.validate(document)
        return document

    def begin_studio(self) -> dict[str, Any]:
        """Initialize an empty session once, including concurrent Studio tabs."""
        with self._device_lock:
            if self._workbench_is_open():
                raise ApiError(409, "workbench_open", "A Draft is already open.")
            if self.channel_write_status()["writesLocked"]:
                raise ApiError(409, "persistent_write_resolution_required",
                               "Resolve the previous channel write before starting a Draft.")
            # open_workbench also checks active A/B and Preview recovery state.
            return self.open_workbench(self.studio_clean_document())

    def open_workbench(self, document: dict[str, Any]) -> dict[str, Any]:
        self._reject_power_control(document)
        self._guard_tone_change()
        return self.workbench.open(document)

    def workbench_state(self) -> dict[str, Any]:
        return self.workbench.current()

    def edit_workbench(self, body: dict[str, Any]) -> dict[str, Any]:
        try:
            allowed = {
                "draftId", "expectedVersion", "block", "parameter", "value", "origin"
            }
            required = {"draftId", "expectedVersion", "block", "parameter", "value"}
            missing = sorted(required - set(body))
            extra = sorted(set(body) - allowed)
            if missing or extra:
                raise ApiError(
                    400,
                    "invalid_request",
                    f"workbench edit shape mismatch; missing={missing}, extra={extra}",
                )
            key = f"{body['block']}/{body['parameter']}"
            entry = self._parameter_entries_by_key.get(key)
            if entry is None:
                raise ApiError(
                    400, "unknown_parameter", f"unknown tone parameter: {key}"
                )
            if entry["scope"] != "tone" or not entry["editableDocument"]:
                raise ApiError(
                    400,
                    "parameter_not_editable",
                    f"tone parameter is inspect-only: {key}",
                )
            result = self.workbench.edit(
                draft_id=body["draftId"],
                expected_version=body["expectedVersion"],
                block=body["block"],
                parameter=body["parameter"],
                value=body["value"],
                origin=body.get("origin", "api"),
            )
            self.audition.update_selected(result)
            return result
        except KeyError as exc:
            raise ApiError(400, "invalid_request", f"missing workbench field: {exc.args[0]}") from exc

    def undo_workbench(self, body: dict[str, Any]) -> dict[str, Any]:
        return self._workbench_history_operation(body, "undo")

    def redo_workbench(self, body: dict[str, Any]) -> dict[str, Any]:
        return self._workbench_history_operation(body, "redo")

    def audition_status(self) -> dict[str, Any]:
        try:
            state = self.workbench.current()
        except WorkbenchError:
            state = None
        return self.audition.status(state)

    @staticmethod
    def _audition_version_body(body: dict[str, Any], *, extra: set[str] | None = None) -> None:
        expected = {"draftId", "expectedVersion", *(extra or set())}
        if set(body) != expected:
            raise ApiError(
                400,
                "invalid_request",
                f"A/B request requires exactly {sorted(expected)}",
            )

    def start_audition(self, body: dict[str, Any]) -> dict[str, Any]:
        self._audition_version_body(body)
        state = self.workbench.assert_version(
            draft_id=body["draftId"], expected_version=body["expectedVersion"]
        )
        if state["persistence"] != "sqlite":
            raise ApiError(
                409,
                "managed_draft_required",
                "A/B audition requires a saved Master Tone Working Draft",
            )
        return {"audition": self.audition.start(state), "workbench": state}

    def select_audition(self, body: dict[str, Any]) -> dict[str, Any]:
        self._audition_version_body(body, extra={"slot"})
        state = self.workbench.assert_version(
            draft_id=body["draftId"], expected_version=body["expectedVersion"]
        )
        target = self.audition.select_target(body["slot"], state)
        workbench = self.workbench.replace_document(
            draft_id=body["draftId"],
            expected_version=body["expectedVersion"],
            document=target,
            origin=f"audition-select-{body['slot']}",
        )
        self.audition.update_selected(workbench)
        return {"audition": self.audition.status(workbench), "workbench": workbench}

    def replace_audition(self, body: dict[str, Any]) -> dict[str, Any]:
        allowed = {"draftId", "expectedVersion", "slot", "label"}
        required = {"draftId", "expectedVersion", "slot"}
        if required - set(body) or set(body) - allowed:
            raise ApiError(400, "invalid_request", "A/B replace requires Draft identity, slot, and optional label")
        state = self.workbench.assert_version(
            draft_id=body["draftId"], expected_version=body["expectedVersion"]
        )
        return {
            "audition": self.audition.replace(
                body["slot"], state, label=body.get("label")
            ),
            "workbench": state,
        }

    def finish_audition(self, body: dict[str, Any]) -> dict[str, Any]:
        self._audition_version_body(body, extra={"outcome"})
        if body["outcome"] not in {"keep-draft", "discard-session"}:
            raise ApiError(
                400,
                "invalid_audition_outcome",
                "A/B finish outcome must be keep-draft or discard-session",
            )
        state = self.workbench.assert_version(
            draft_id=body["draftId"], expected_version=body["expectedVersion"]
        )
        if body["outcome"] == "discard-session":
            baseline = self.audition.discard_target(state)
            state = self.workbench.replace_document(
                draft_id=body["draftId"],
                expected_version=body["expectedVersion"],
                document=baseline,
                origin="audition-discard-restore",
            )
        return {
            "audition": self.audition.finish(state, outcome=body["outcome"]),
            "workbench": state,
        }

    def save_audition_variant(self, body: dict[str, Any]) -> dict[str, Any]:
        allowed = {"draftId", "expectedVersion", "name"}
        required = {"draftId", "expectedVersion"}
        if required - set(body) or set(body) - allowed:
            raise ApiError(
                400,
                "invalid_request",
                "save A/B variant requires Draft identity and optional name",
            )
        name = body.get("name")
        if name is not None and not isinstance(name, str):
            raise ApiError(400, "invalid_request", "variant name must be a string")
        state = self.workbench.assert_version(
            draft_id=body["draftId"], expected_version=body["expectedVersion"]
        )
        audition = self.audition.status(state)
        if audition["status"] != "active":
            raise ApiError(409, "audition_not_active", "A/B audition is not active")
        saved = self._require_master_library().save_variant(
            draft_id=body["draftId"],
            expected_version=body["expectedVersion"],
            variant_label=audition["selected"],
            name=name,
        )
        if saved["sameSoundDifferentDocument"]:
            return {
                **saved,
                "workbench": state,
                "audition": audition,
                "requiresMetadataDecision": True,
            }
        if not saved["created"]:
            return {
                **saved,
                "workbench": state,
                "audition": audition,
                "requiresDistinctCandidate": True,
            }
        finished = self.audition.finish(state, outcome="saved-variant")
        return {**saved, "workbench": state, "audition": finished}

    def _workbench_history_operation(
        self, body: dict[str, Any], operation: str
    ) -> dict[str, Any]:
        try:
            if set(body) != {"draftId", "expectedVersion"}:
                raise ApiError(
                    400,
                    "invalid_request",
                    "workbench history request requires only draftId and expectedVersion",
                )
            values = {
                "draft_id": body["draftId"],
                "expected_version": body["expectedVersion"],
            }
        except KeyError as exc:
            raise ApiError(400, "invalid_request", f"missing workbench field: {exc.args[0]}") from exc
        method = self.workbench.undo if operation == "undo" else self.workbench.redo
        result = method(**values)
        self.audition.update_selected(result)
        return result

    def map_control(
        self,
        profile: dict[str, Any],
        event_value: dict[str, Any],
        current_value_items: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        try:
            allowed_event_keys = {"sourceId", "controlId", "kind", "value", "timestampMs"}
            if set(event_value) != allowed_event_keys:
                raise ValueError("normalized event fields do not match the contract")
            raw_value = event_value["value"]
            timestamp = event_value["timestampMs"]
            if isinstance(raw_value, bool) or not isinstance(raw_value, (int, float)):
                raise ValueError("controller value must be numeric")
            if isinstance(timestamp, bool) or not isinstance(timestamp, int):
                raise ValueError("controller timestamp must be an integer")
            event = NormalizedEvent(
                source_id=event_value["sourceId"],
                control_id=event_value["controlId"],
                kind=event_value["kind"],
                value=raw_value,
                timestamp_ms=timestamp,
            )
        except (KeyError, TypeError, ValueError) as exc:
            raise ApiError(
                400, "invalid_control_event", f"normalized control event is invalid: {exc}"
            ) from exc
        current_values = None
        if current_value_items is not None:
            current_values = {}
            for item in current_value_items:
                try:
                    if not isinstance(item, dict) or set(item) != {"block", "parameter", "value"}:
                        raise TargetPolicyError(
                            "each currentValues item requires block, parameter, and value"
                        )
                    metadata = require_controller_parameter(
                        self.controller_parameter_metadata,
                        item["block"],
                        item["parameter"],
                    )
                    key = (item["block"], item["parameter"])
                    if key in current_values:
                        raise TargetPolicyError(f"duplicate current value target: {key}")
                    current_values[key] = require_exact_parameter_value(
                        metadata, item["value"], label=f"current value for {key}"
                    )
                except (KeyError, TypeError, TargetPolicyError) as exc:
                    raise ApiError(
                        400, "invalid_current_values", f"currentValues is invalid: {exc}"
                    ) from exc
        try:
            mapper = ControllerMapper(self.schema, profile)
            intents = mapper.map_event(event, current_values=current_values)
        except ControlMappingError as exc:
            raise ApiError(400, "invalid_control_mapping", str(exc)) from exc
        intent_values = [
            {
                "mappingId": intent.mapping_id,
                "targetKind": intent.target_kind,
                "value": intent.value,
                **(
                    {"block": intent.block, "parameter": intent.parameter}
                    if intent.target_kind == "parameter"
                    else {}
                ),
                **(
                    {"action": intent.action, "arguments": intent.arguments or {}}
                    if intent.target_kind == "action"
                    else {}
                ),
            }
            for intent in intents
        ]
        return {
            "intents": intent_values,
            "trace": [
                {
                    "event": {
                        "sourceId": event.source_id,
                        "controlId": event.control_id,
                        "kind": event.kind,
                        "value": event.value,
                        "timestampMs": event.timestamp_ms,
                    },
                    "mappingId": intent.mapping_id,
                    "resolvedTarget": (
                        {"kind": "parameter", "block": intent.block, "parameter": intent.parameter}
                        if intent.target_kind == "parameter"
                        else {"kind": "action", "action": intent.action, "arguments": intent.arguments or {}}
                    ),
                    "previousValue": intent.previous_value,
                    "proposedValue": intent.value,
                    "policyDecision": "accepted-dry-run",
                    "deviceCommand": None,
                }
                for intent in intents
            ],
            "writesPerformed": False,
        }

    def apply_control_to_workbench(self, body: dict[str, Any]) -> dict[str, Any]:
        allowed = {"profile", "event", "draftId", "expectedVersion"}
        if set(body) != allowed:
            raise ApiError(
                400,
                "invalid_request",
                "control workbench request requires profile, event, draftId, and expectedVersion",
            )
        profile = body["profile"]
        event = body["event"]
        if not isinstance(profile, dict) or not isinstance(event, dict):
            raise ApiError(400, "invalid_request", "profile and event must be objects")

        state = self.workbench.assert_version(
            draft_id=body["draftId"], expected_version=body["expectedVersion"]
        )
        decoded = preset_tool.decode_document(
            state["document"], self.schema, self.schema_path
        )
        current_items = [
            {"block": block, "parameter": parameter, "value": value}
            for block, parameters in decoded.items()
            for parameter, value in parameters.items()
            if (block, parameter) in self.controller_parameter_metadata
        ]
        mapped = self.map_control(profile, event, current_items)
        intents = mapped["intents"]
        if not intents:
            return {
                "status": "no-match",
                "mapping": mapped,
                "workbench": state,
                "deviceWritesPerformed": False,
            }
        if len(intents) != 1:
            raise ApiError(
                409,
                "ambiguous_control_intent",
                "the first controller proof requires exactly one resolved target",
            )

        intent = intents[0]
        if intent["targetKind"] == "parameter":
            resolution = {
                "status": "resolved",
                "block": intent["block"],
                "parameter": intent["parameter"],
                "value": intent["value"],
            }
        else:
            try:
                resolution = resolve_workbench_action(
                    intent["action"], intent.get("arguments", {}), state["document"]
                )
            except ActionResolutionError as exc:
                raise ApiError(400, "invalid_action_resolution", str(exc)) from exc

        if resolution["status"] != "resolved":
            return {
                "status": "unresolved-action",
                "mapping": mapped,
                "resolution": resolution,
                "workbench": state,
                "deviceWritesPerformed": False,
            }

        workbench = self.workbench.edit(
            draft_id=body["draftId"],
            expected_version=body["expectedVersion"],
            block=resolution["block"],
            parameter=resolution["parameter"],
            value=resolution["value"],
            origin=f"controller:{event.get('sourceId', 'unknown')}",
        )
        return {
            "status": "applied-to-workbench",
            "mapping": mapped,
            "resolution": resolution,
            "workbench": workbench,
            "deviceWritesPerformed": False,
        }

    def set_device_connected(self, connected: bool) -> dict[str, Any]:
        """Switch MIDI transport without replacing the library or Working Draft."""
        with self._device_lock:
            if connected and not self.transport_available:
                from service.rtmidi_transport import RtMidiTransport

                adapter = RtMidiTransport(self.schema)
                try:
                    adapter.open()
                    identity = adapter.device_identity
                except Exception as exc:
                    adapter.close()
                    raise ApiError(503, "katana_unavailable",
                                   f"Connect KATANA3 by USB and quit Tone Studio. {exc}") from exc
                self.transport = self.preview.transport = adapter
                self.device_identity = identity
                self.transport_available = True
            elif not connected and self.transport_available:
                if self.transaction_status()["writesLocked"] or self.channel_write_status()["writesLocked"]:
                    raise ApiError(409, "transaction_pending", "Resolve Preview or write recovery before disconnecting.")
                adapter = self.transport
                self.transport_available = False
                self.transport = self.preview.transport = OfflineTransport()
                self.device_identity = None
                self._amp_observation = self._sync_checkpoint = self._draft_matches_amp = None
                self._session_revision += 1
                adapter.close()
            return {"ok": True, "transport": "device" if self.transport_available else "offline"}

    def read_current_tone(self) -> dict[str, Any]:
        self._require_transport()
        with self._device_lock:
            param_set = self.transport.read_current_patch()
        return self._tone_from_param_set(param_set)

    def read_amp_live(self) -> dict[str, Any]:
        """Atomically capture selection and complete editable tone state."""

        self._require_transport()
        read_selection = getattr(self.transport, "read_current_patch_selection", None)
        if not callable(read_selection):
            raise ApiError(
                HTTPStatus.SERVICE_UNAVAILABLE,
                "selection_read_unavailable",
                "connected transport cannot read the current Panel/A/B selection",
            )
        with self._device_lock:
            selection = read_selection()
            param_set = self.transport.read_current_patch()
        if (
            not isinstance(selection, tuple)
            or len(selection) != 2
            or selection[0] != 0
            or selection[1] not in range(9)
        ):
            raise ApiError(
                HTTPStatus.CONFLICT,
                "unsupported_patch_selection",
                f"unsupported current KATANA-100 selection bytes: {selection}",
            )
        index = selection[1]
        label = KATANA_100_PATCH_LABELS[index]
        tone = self._tone_from_param_set(param_set, current_patch_label=label)
        snapshot = {
            "status": "connected",
            "capturedAtUtc": tone["provenance"]["capturedAtUtc"],
            "deviceIdentity": self.device_identity,
            "selection": {
                "raw": list(selection),
                "index": index,
                "label": label,
                "persistentMemory": index != 0,
            },
            "toneHash": payload_hash(param_set),
            "tone": tone,
            "transaction": self.transaction_status(),
        }
        self._record_amp_observation(snapshot)
        return snapshot

    @staticmethod
    def _session_tone(document: dict[str, Any]) -> dict[str, Any]:
        """Remove file provenance that is not part of the heard amp state."""

        return {
            "format": document["format"],
            "formatVersion": document["formatVersion"],
            "toneName": document["toneName"],
            "parameters": copy.deepcopy(document["parameters"]),
        }

    def _record_amp_observation(self, snapshot: dict[str, Any]) -> None:
        self._session_revision += 1
        self._draft_matches_amp = None
        self._amp_observation = AmpObservation(
            observation_id=f"obs_{uuid.uuid4().hex}",
            device_identity=self.device_identity or "",
            schema_sha256=self.schema_sha256,
            compatibility_profile=COMPATIBILITY_PROFILE,
            observed_at_utc=snapshot["capturedAtUtc"],
            location=snapshot["selection"]["label"],
            session_revision=self._session_revision,
            document=self._session_tone(snapshot["tone"]),
        )

    def _refresh_sync_checkpoint(self, workbench: dict[str, Any]) -> None:
        observation = self._amp_observation
        if observation is None:
            return
        if (
            self._sync_checkpoint is not None
            and (
                self._sync_checkpoint.device_identity != observation.device_identity
                or self._sync_checkpoint.draft_id != workbench["draftId"]
            )
        ):
            self._sync_checkpoint = None
        draft_document = self._session_tone(workbench["document"])
        self._draft_matches_amp = draft_document == observation.document
        if not self._draft_matches_amp:
            return
        if (
            self._sync_checkpoint is not None
            and self._sync_checkpoint.draft_version == workbench["version"]
            and self._sync_checkpoint.document_hash == observation.document_hash
        ):
            return
        self._sync_checkpoint = SyncCheckpoint(
            checkpoint_id=f"checkpoint_{uuid.uuid4().hex}",
            device_identity=observation.device_identity,
            schema_sha256=self.schema_sha256,
            compatibility_profile=COMPATIBILITY_PROFILE,
            verified_at_utc=datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            draft_id=workbench["draftId"],
            draft_version=workbench["version"],
            reason="detect-exact-match",
            document=draft_document,
        )

    def device_session_state(self) -> dict[str, Any]:
        transaction = self.transaction_status()
        if not self.transport_available or not self.device_identity:
            return DeviceSessionState(
                revision=self._session_revision,
                connection="disabled",
                synchronization="unknown",
                transaction="idle",
                writes_locked=True,
                last_error=None,
            ).to_dict()
        if self._amp_observation is not None:
            try:
                self._refresh_sync_checkpoint(self.workbench.current())
            except WorkbenchError:
                self._draft_matches_amp = None
        if transaction["state"] == "active":
            transaction_state = "active"
        elif transaction["state"] == "recovery_pending":
            transaction_state = "recovery_pending"
        elif transaction["state"] in {"conflict", "unknown"}:
            transaction_state = "conflict"
        else:
            transaction_state = "idle"
        if self._amp_observation is None:
            synchronization = "unknown"
        elif self._draft_matches_amp is None:
            synchronization = "observed"
        elif self._draft_matches_amp:
            synchronization = "in_sync"
        else:
            synchronization = "diverged"
        return DeviceSessionState(
            revision=self._session_revision,
            connection="connected",
            synchronization=synchronization,
            transaction=transaction_state,
            device_identity=self.device_identity,
            amp_live=self._amp_observation,
            sync_checkpoint=self._sync_checkpoint,
            writes_locked=transaction["writesLocked"],
            last_error=transaction["error"],
        ).to_dict()

    def compare_current_session(self) -> dict[str, Any]:
        self._require_transport()
        if self._amp_observation is None:
            raise ApiError(
                HTTPStatus.CONFLICT,
                "amp_observation_missing",
                "Detect Amp Live before comparing it with the Workbench Draft",
            )
        workbench = self.workbench.current()
        self._refresh_sync_checkpoint(workbench)
        comparison = compare_three_way(
            checkpoint=self._sync_checkpoint,
            draft_document=workbench["document"],
            draft_id=workbench["draftId"],
            draft_version=workbench["version"],
            amp_live=self._amp_observation,
        )
        return {
            "session": self.device_session_state(),
            "comparison": comparison.to_dict(),
        }

    def detect_compare(self) -> dict[str, Any]:
        amp_live = self.read_amp_live()
        return {"ampLive": amp_live, **self.compare_current_session()}

    def select_amp_live(self, index: int) -> dict[str, Any]:
        """Recall one Panel/A/B location without writing persistent memory."""

        self._require_transport()
        if isinstance(index, bool) or index not in range(9):
            raise ApiError(
                HTTPStatus.BAD_REQUEST,
                "invalid_patch_selection",
                "KATANA-100 selection index must be 0..8",
            )
        transaction = self.transaction_status()
        if transaction["writesLocked"]:
            raise ApiError(
                HTTPStatus.CONFLICT,
                "preview_transition_required",
                "channel navigation is locked until the current Preview is resolved",
            )
        select_index = getattr(self.transport, "select_patch_index", None)
        if not callable(select_index):
            raise ApiError(
                HTTPStatus.SERVICE_UNAVAILABLE,
                "selection_write_unavailable",
                "connected transport cannot select Panel/A/B locations",
            )
        with self._device_lock:
            selected = select_index(index)
            if selected != (0, index):
                raise ApiError(
                    HTTPStatus.CONFLICT,
                    "patch_selection_conflict",
                    f"amp selected {selected}, expected {(0, index)}",
                )
            return self.read_amp_live()

    def _tone_from_param_set(
        self,
        param_set: dict[str, list[str]],
        *,
        current_patch_label: str = "",
    ) -> dict[str, Any]:
        captured_at = datetime.now(UTC).isoformat().replace("+00:00", "Z")
        snapshot = {
            "format": "katana-gen3-current-patch-snapshot",
            "formatVersion": 1,
            "device": "KATANA Gen3",
            "capturedAtUtc": captured_at,
            "currentPatchLabel": current_patch_label,
            "patch": {"paramSet": param_set},
        }
        return preset_tool.snapshot_to_tone(snapshot, self.schema, self.schema_path)

    def read_current_system(self) -> dict[str, Any]:
        self._require_transport()
        with self._device_lock:
            param_set = self.transport.read_system_settings()
        provenance = {
            "kind": "amp-system-snapshot",
            "capturedAtUtc": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "schemaSha256": self.schema_sha256,
        }
        return preset_tool.param_set_to_system(
            param_set, self.schema, provenance=provenance
        )

    def begin_preview(
        self, base_document: dict[str, Any], target_document: dict[str, Any]
    ) -> dict[str, Any]:
        self._require_transport()
        self._reject_power_control(base_document)
        self._reject_power_control(target_document)
        base, base_set = preset_tool.document_param_set(
            base_document, self.schema, self.schema_path
        )
        target, target_set = preset_tool.document_param_set(
            target_document, self.schema, self.schema_path
        )
        if base_set != "preset_block_set" or target_set != "preset_block_set":
            raise ApiError(
                400,
                "tone_preview_only",
                "preview currently accepts tone documents only; SYSTEM writes are disabled",
            )
        read_only_changes = [
            path for path in changed_blocks(base, target) if "READONLY" in path
        ]
        if read_only_changes:
            raise ApiError(
                400,
                "read_only_preview_target",
                f"preview cannot write read-only tone blocks: {read_only_changes}",
            )
        self._reject_unsupported_tone_changes(base, target)
        with self._device_lock:
            result = self.preview.begin(
                base,
                target,
                device_identity=self.device_identity or "",
                schema_sha256=self.schema_sha256,
            )
        return self._preview_result(result)

    def update_preview(
        self, transaction_id: str, target_document: dict[str, Any]
    ) -> dict[str, Any]:
        """Update one active Preview without replacing its original restore point."""

        self._require_transport()
        self._reject_power_control(target_document)
        target, target_set = preset_tool.document_param_set(
            target_document, self.schema, self.schema_path
        )
        if target_set != "preset_block_set":
            raise ApiError(
                400,
                "tone_preview_only",
                "preview currently accepts tone documents only; SYSTEM writes are disabled",
            )
        with self._device_lock:
            record = self.preview.journal.load()
            if record is None or record.get("transactionId") != transaction_id:
                raise TransactionError("preview transaction was not found")
            read_only_changes = [
                path
                for path in changed_blocks(record["baseParamSet"], target)
                if "READONLY" in path
            ]
            if read_only_changes:
                raise ApiError(
                    400,
                    "read_only_preview_target",
                    f"preview cannot write read-only tone blocks: {read_only_changes}",
                )
            self._reject_unsupported_tone_changes(record["baseParamSet"], target)
            result = self.preview.update(transaction_id, target)
        return self._preview_result(result)

    def apply_preview(self, transaction_id: str) -> dict[str, Any]:
        self._require_transport()
        with self._device_lock:
            return self._preview_result(self.preview.apply(transaction_id))

    def cancel_preview(self, transaction_id: str) -> dict[str, Any]:
        self._require_transport()
        with self._device_lock:
            return self._preview_result(self.preview.cancel(transaction_id))

    def recover_preview(self) -> dict[str, Any]:
        self._require_transport()
        with self._device_lock:
            result = self.preview.recover(
                device_identity=self.device_identity or "",
                schema_sha256=self.schema_sha256,
            )
        return {"status": "none"} if result is None else self._preview_result(result)

    @staticmethod
    def _preview_result(result: Any) -> dict[str, Any]:
        return {
            "transactionId": result.transaction_id,
            "status": result.status,
            "changedBlocks": result.changed_blocks,
            "baseHash": result.base_hash,
            "targetHash": result.target_hash,
        }

    def _require_transport(self) -> None:
        if not self.transport_available or not self.device_identity:
            raise ApiError(
                HTTPStatus.SERVICE_UNAVAILABLE,
                "device_transport_unavailable",
                "device transactions require a connected MIDI transport adapter",
            )

    def _require_master_library(self) -> MasterToneLibrary:
        if self.master_library is None:
            raise ApiError(
                HTTPStatus.SERVICE_UNAVAILABLE,
                "master_library_unavailable",
                "durable Master Tone library is not configured",
            )
        return self.master_library

    @staticmethod
    def _reject_power_control(document: dict[str, Any]) -> None:
        parameters = document.get("parameters")
        if isinstance(parameters, dict) and POWER_CONTROL_BLOCK in parameters:
            raise ApiError(
                HTTPStatus.BAD_REQUEST,
                "power_control_excluded",
                "Power Control is not accepted by the product API",
            )

    @staticmethod
    def _reject_unsupported_tone_changes(
        base: dict[str, list[str]], target: dict[str, list[str]]
    ) -> None:
        unsupported = sorted(
            set(changed_blocks(base, target)) & KATANA_100_UNSUPPORTED_TONE_BLOCKS
        )
        if unsupported:
            raise ApiError(
                HTTPStatus.BAD_REQUEST,
                "unsupported_tone_feature",
                "KATANA-100 cannot preview model-superset tone blocks: "
                f"{unsupported}",
            )


APP = Application()


if __package__:
    from .studio import StudioHTTP, asset as studio_asset
    from .tuner import stream_tuner
else:
    from studio import StudioHTTP, asset as studio_asset
    from tuner import stream_tuner


class Handler(StudioHTTP, BaseHTTPRequestHandler):
    server_version = f"KatanaLocalService/{SERVICE_VERSION}"

    def do_GET(self) -> None:  # noqa: N802
        path = urlparse(self.path).path
        try:
            if path == "/":
                self.send_response(HTTPStatus.SEE_OTHER)
                self.send_header("Location", "/studio/")
                self.send_header("Content-Length", "0")
                self.end_headers()
            elif path.startswith(("/studio/", "/album/")):
                self._studio_asset(path)
            elif path in STATIC_ASSETS:
                asset, content_type = STATIC_ASSETS[path]
                self._asset(asset, content_type)
            elif path.startswith("/generated/"):
                name = path.removeprefix("/generated/")
                if not name or "/" in name or not name.endswith(".json"):
                    raise ApiError(HTTPStatus.NOT_FOUND, "not_found", "route not found")
                self._asset(
                    ROOT / "generated" / name,
                    "application/json; charset=utf-8",
                )
            elif path == "/api/v1/studio":
                self._json(HTTPStatus.OK, {
                    "app": "R-Sona Studio",
                    "local": True,
                    "practiceAvailable": False,
                    "albumAvailable": False,
                })
            elif path == "/api/v1/studio/clean":
                self._json(HTTPStatus.OK, {"document": APP.studio_clean_document()})
            elif path == "/api/v1/health":
                capabilities = APP.capabilities()
                self._json(HTTPStatus.OK, {
                    "ok": True,
                    "serviceVersion": SERVICE_VERSION,
                    "transport": capabilities["transport"]["mode"],
                })
            elif path == "/api/v1/capabilities":
                self._json(HTTPStatus.OK, APP.capabilities())
            elif path == "/api/v1/device/session":
                capabilities = APP.capabilities()
                self._json(HTTPStatus.OK, {
                    "transport": capabilities["transport"],
                    "transaction": APP.transaction_status(),
                    "persistentWrite": APP.channel_write_status(),
                    "session": APP.device_session_state(),
                })
            elif path == "/api/v1/device/compare":
                self._json(HTTPStatus.OK, APP.compare_current_session())
            elif path == "/api/v1/device/channel-write-history":
                entries = [APP._channel_write_summary(entry)
                           for entry in reversed(APP._channel_write_entries())]
                self._json(HTTPStatus.OK, {"count": len(entries), "entries": entries})
            elif path == "/api/v1/device/channel-write-status":
                self._json(HTTPStatus.OK, APP.channel_write_status())
            elif path == "/api/v1/documents/tone/sample":
                self._json(HTTPStatus.OK, preset_tool.load_json(
                    ROOT / "presets" / "electric-wizard.tone.json"
                ))
            elif path == "/api/v1/documents/system/current":
                self._json(HTTPStatus.OK, preset_tool.load_json(
                    ROOT / "system" / "current.system.json"
                ))
            elif path == "/api/v1/device/current-tone":
                self._json(HTTPStatus.OK, APP.read_current_tone())
            elif path == "/api/v1/device/amp-live":
                self._json(HTTPStatus.OK, APP.read_amp_live())
            elif path == "/api/v1/device/current-system":
                self._json(HTTPStatus.OK, APP.read_current_system())
            elif path == "/api/v1/library":
                self._json(HTTPStatus.OK, APP.library_index())
            elif path == "/api/v1/master-tones":
                self._json(HTTPStatus.OK, APP.list_master_tones())
            elif path == "/api/v1/library/workspace":
                self._json(HTTPStatus.OK, APP.library_workspace())
            elif path == "/api/v1/parameters/catalog":
                self._json(HTTPStatus.OK, APP.parameter_catalog.document())
            elif path == "/api/v1/parameters/catalog/summary":
                self._json(HTTPStatus.OK, APP.parameter_catalog.summary())
            elif path == "/api/v1/editors/tone":
                self._json(HTTPStatus.OK, APP.editor_contract(scope="tone"))
            elif path == "/api/v1/editors/system":
                self._json(HTTPStatus.OK, APP.editor_contract(scope="system"))
            elif path == "/api/v1/workbench":
                self._json(HTTPStatus.OK, APP.workbench_state())
            elif path == "/api/v1/workbench/audition":
                self._json(HTTPStatus.OK, APP.audition_status())
            elif path == "/api/v1/effects":
                self._json(HTTPStatus.OK, APP.effects.document())
            elif path.startswith("/api/v1/effects/assets/"):
                asset_id = path.removeprefix("/api/v1/effects/assets/")
                asset = APP.effects.resolve_asset(asset_id)
                if asset is None:
                    raise ApiError(
                        HTTPStatus.NOT_FOUND,
                        "effect_asset_missing",
                        "managed effect asset is unavailable",
                    )
                self._asset(asset["path"], asset["mimeType"])
            elif path == "/api/v1/control/profiles/gafc-functional-proof":
                self._json(HTTPStatus.OK, preset_tool.load_json(
                    ROOT / "profiles" / "gafc-functional-proof.profile.json"
                ))
            else:
                raise ApiError(HTTPStatus.NOT_FOUND, "not_found", "route not found")
        except (BrokenPipeError, ConnectionResetError):
            # A tab can be closed or reloaded while a GET is still in flight.
            # There is no client left to receive a second error response.
            return
        except Exception as exc:
            self._handle_error(exc)

    def do_POST(self) -> None:  # noqa: N802
        try:
            self.connection.settimeout(15)
        except AttributeError:  # in-memory HTTP tests
            pass
        try:
            body = self._read_body()
        except Exception as exc:
            self._handle_error(exc)
            return
        # A long-lived audio response must never hold the amplifier MIDI lock.
        if urlparse(self.path).path == "/api/v1/tuner/stream":
            stream_tuner(self, body)
            return
        with APP._device_lock:
            self._post_json(body)

    def _post_json(self, body: dict[str, Any]) -> None:
        path = urlparse(self.path).path
        try:
            if getattr(getattr(self, "server", None), "studio_closing", False):
                raise ApiError(503, "closing", "Studio is shutting down.")
            if path == "/api/v1/studio/stop":
                if body != {"confirm": "stop"}:
                    raise ApiError(400, "invalid_request", "Confirm shutdown.")
                if APP.transport_available:
                    raise ApiError(409, "usb_connected", "Katkaise ensin USB-yhteys.")
                APP._guard_tone_change()
                if APP._workbench_is_open():
                    draft = APP.workbench_state()
                    if draft.get("dirty") and draft.get("persistence") != "sqlite":
                        raise ApiError(409, "unsaved", "Tallenna luonnos kirjastoon ensin.")
                self.server.studio_closing = True
                self._json(HTTPStatus.OK, {"ok": True})
                threading.Thread(target=self.server.shutdown, daemon=True).start()
            elif path == "/api/v1/studio/begin":
                if body:
                    raise ApiError(400, "invalid_request", "Expected an empty object")
                self._json(HTTPStatus.OK, APP.begin_studio())
            elif path in {"/api/v1/device/connect", "/api/v1/device/disconnect"}:
                if body:
                    raise ApiError(400, "invalid_request", "Expected an empty object")
                self._json(HTTPStatus.OK, APP.set_device_connected(path.endswith("/connect")))
            elif path == "/api/v1/validate":
                self._json(HTTPStatus.OK, APP.validate(self._document(body)))
            elif path == "/api/v1/diff":
                left = body.get("left")
                right = body.get("right")
                if not isinstance(left, dict) or not isinstance(right, dict):
                    raise ApiError(400, "invalid_request", "left and right documents are required")
                self._json(HTTPStatus.OK, APP.diff(left, right))
            elif path == "/api/v1/chain":
                self._json(HTTPStatus.OK, APP.chain(self._document(body)))
            elif path == "/api/v1/library/rescan":
                self._json(HTTPStatus.OK, APP.library_index(refresh=True))
            elif path == "/api/v1/master-tones/import":
                document = body.get("document")
                master_name = body.get("masterName")
                if not isinstance(document, dict):
                    raise ApiError(400, "invalid_request", "document is required")
                if master_name is not None and not isinstance(master_name, str):
                    raise ApiError(400, "invalid_request", "masterName must be a string")
                if set(body) - {"document", "masterName"}:
                    raise ApiError(400, "invalid_request", "unknown import fields")
                self._json(
                    HTTPStatus.CREATED,
                    APP.import_master_tone(document, master_name=master_name),
                )
            elif path == "/api/v1/master-tones/copy-revision":
                self._json(HTTPStatus.CREATED, APP.copy_revision(body))
            elif path == "/api/v1/master-tones/open":
                if set(body) != {"toneId"}:
                    raise ApiError(400, "invalid_request", "toneId is required")
                self._json(HTTPStatus.OK, APP.open_master_tone(body["toneId"]))
            elif path == "/api/v1/master-tones/inspect":
                if set(body) != {"toneId"}:
                    raise ApiError(400, "invalid_request", "toneId is required")
                self._json(HTTPStatus.OK, APP.inspect_master_tone(body["toneId"]))
            elif path == "/api/v1/interchange/try":
                self._json(HTTPStatus.OK, APP.try_interchange(body))
            elif path == "/api/v1/workbench/save-tone":
                self._json(HTTPStatus.OK, APP.save_workbench_tone(body))
            elif path == "/api/v1/interchange/import":
                self._json(HTTPStatus.CREATED, APP.import_interchange(body))
            elif path == "/api/v1/interchange/export":
                self._json(HTTPStatus.OK, APP.export_workbench(body))
            elif path == "/api/v1/workbench/open":
                self._json(HTTPStatus.OK, APP.open_workbench(self._document(body)))
            elif path == "/api/v1/workbench/edit":
                self._json(HTTPStatus.OK, APP.edit_workbench(body))
            elif path == "/api/v1/workbench/undo":
                self._json(HTTPStatus.OK, APP.undo_workbench(body))
            elif path == "/api/v1/workbench/redo":
                self._json(HTTPStatus.OK, APP.redo_workbench(body))
            elif path == "/api/v1/workbench/save-revision":
                self._json(HTTPStatus.OK, APP.save_workbench_revision(body))
            elif path == "/api/v1/workbench/audition/start":
                self._json(HTTPStatus.CREATED, APP.start_audition(body))
            elif path == "/api/v1/workbench/audition/select":
                self._json(HTTPStatus.OK, APP.select_audition(body))
            elif path == "/api/v1/workbench/audition/replace":
                self._json(HTTPStatus.OK, APP.replace_audition(body))
            elif path == "/api/v1/workbench/audition/finish":
                self._json(HTTPStatus.OK, APP.finish_audition(body))
            elif path == "/api/v1/workbench/audition/save-variant":
                self._json(HTTPStatus.OK, APP.save_audition_variant(body))
            elif path == "/api/v1/device/write-channel":
                self._json(HTTPStatus.OK, APP.write_workbench_channel(body))
            elif path == "/api/v1/device/write-channel/acknowledge":
                self._json(HTTPStatus.OK, APP.acknowledge_channel_write(body))
            elif path == "/api/v1/device/detect-compare":
                if body:
                    raise ApiError(
                        HTTPStatus.BAD_REQUEST,
                        "invalid_request",
                        "detect and compare request must be an empty object",
                    )
                self._json(HTTPStatus.OK, APP.detect_compare())
            elif path == "/api/v1/effects/presentation":
                if set(body) != {"identity", "presentation"}:
                    raise ApiError(
                        400,
                        "invalid_request",
                        "identity and presentation are required",
                    )
                identity = body.get("identity")
                presentation = body.get("presentation")
                if not isinstance(identity, str) or not isinstance(presentation, dict):
                    raise ApiError(
                        400,
                        "invalid_request",
                        "identity must be text and presentation must be an object",
                    )
                self._json(
                    HTTPStatus.OK,
                    APP.effects.save_presentation(identity, presentation),
                )
            elif path == "/api/v1/effects/presentation/reset":
                if set(body) != {"identity"} or not isinstance(body.get("identity"), str):
                    raise ApiError(400, "invalid_request", "identity is required")
                self._json(
                    HTTPStatus.OK,
                    APP.effects.reset_presentation(body["identity"]),
                )
            elif path == "/api/v1/effects/assets/import":
                if set(body) != {"fileName", "mimeType", "dataBase64"}:
                    raise ApiError(
                        400,
                        "invalid_request",
                        "fileName, mimeType, and dataBase64 are required",
                    )
                file_name = body.get("fileName")
                claimed_type = body.get("mimeType")
                encoded = body.get("dataBase64")
                if (
                    not isinstance(file_name, str)
                    or not file_name
                    or len(file_name) > 255
                    or claimed_type not in {"image/png", "image/jpeg", "image/webp"}
                    or not isinstance(encoded, str)
                ):
                    raise ApiError(400, "invalid_request", "effect image metadata is invalid")
                try:
                    data = base64.b64decode(encoded, validate=True)
                except (binascii.Error, ValueError) as exc:
                    raise ApiError(
                        400,
                        "invalid_effect_asset",
                        "effect image data is not valid base64",
                    ) from exc
                imported = APP.effects.import_asset(data)
                if imported["mimeType"] != claimed_type:
                    raise ApiError(
                        400,
                        "effect_asset_type_mismatch",
                        "effect image content does not match its declared type",
                    )
                self._json(HTTPStatus.CREATED, imported)
            elif path == "/api/v1/control/map":
                profile = body.get("profile")
                event = body.get("event")
                current_values = body.get("currentValues")
                if not isinstance(profile, dict) or not isinstance(event, dict):
                    raise ApiError(400, "invalid_request", "profile and event are required")
                if current_values is not None and not isinstance(current_values, list):
                    raise ApiError(400, "invalid_request", "currentValues must be an array")
                self._json(
                    HTTPStatus.OK,
                    APP.map_control(profile, event, current_values),
                )
            elif path == "/api/v1/control/apply-to-workbench":
                self._json(
                    HTTPStatus.OK,
                    APP.apply_control_to_workbench(body),
                )
            elif path == "/api/v1/transactions/preview":
                base = body.get("base")
                target = body.get("target")
                if not isinstance(base, dict) or not isinstance(target, dict):
                    raise ApiError(
                        400, "invalid_request", "base and target documents are required"
                    )
                self._json(HTTPStatus.OK, APP.begin_preview(base, target))
            elif path == "/api/v1/transactions/preview/update":
                transaction_id = self._transaction_id(body)
                target = body.get("target")
                if set(body) != {"transactionId", "target"} or not isinstance(target, dict):
                    raise ApiError(
                        400,
                        "invalid_request",
                        "transactionId and target document are required",
                    )
                self._json(
                    HTTPStatus.OK,
                    APP.update_preview(transaction_id, target),
                )
            elif path == "/api/v1/transactions/apply":
                self._json(
                    HTTPStatus.OK,
                    APP.apply_preview(self._transaction_id(body)),
                )
            elif path == "/api/v1/transactions/cancel":
                self._json(
                    HTTPStatus.OK,
                    APP.cancel_preview(self._transaction_id(body)),
                )
            elif path == "/api/v1/transactions/recover":
                self._json(HTTPStatus.OK, APP.recover_preview())
            elif path == "/api/v1/device/select":
                if set(body) != {"index"}:
                    raise ApiError(400, "invalid_request", "index is required")
                self._json(HTTPStatus.OK, APP.select_amp_live(body["index"]))
            else:
                raise ApiError(HTTPStatus.NOT_FOUND, "not_found", "route not found")
        except Exception as exc:
            self._handle_error(exc)

    def _read_body(self) -> dict[str, Any]:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as exc:
            raise ApiError(400, "invalid_length", "invalid Content-Length") from exc
        if length <= 0 or length > MAX_BODY_BYTES:
            raise ApiError(413, "invalid_body_size", "request body size is not allowed")
        try:
            value = json.loads(self.rfile.read(length))
        except json.JSONDecodeError as exc:
            raise ApiError(400, "invalid_json", "request body is not valid JSON") from exc
        if not isinstance(value, dict):
            raise ApiError(400, "invalid_request", "request body must be an object")
        return value

    @staticmethod
    def _document(body: dict[str, Any]) -> dict[str, Any]:
        document = body.get("document", body)
        if not isinstance(document, dict):
            raise ApiError(400, "invalid_document", "document must be an object")
        return document

    @staticmethod
    def _transaction_id(body: dict[str, Any]) -> str:
        value = body.get("transactionId")
        if not isinstance(value, str) or not value:
            raise ApiError(400, "invalid_request", "transactionId is required")
        return value

    def _json(self, status: int, value: dict[str, Any]) -> None:
        body = json.dumps(value, separators=(",", ":"), ensure_ascii=True).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def _asset(self, path: Path, content_type: str) -> None:
        try:
            body = path.read_bytes()
        except OSError as exc:
            raise ApiError(
                HTTPStatus.NOT_FOUND, "not_found", "static asset not found"
            ) from exc
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def _handle_error(self, exc: Exception) -> None:
        if isinstance(exc, ApiError):
            status, code, message = exc.status, exc.code, str(exc)
        elif isinstance(exc, WorkbenchError):
            status, code, message = exc.status, exc.code, str(exc)
        elif isinstance(exc, AuditionError):
            status, code, message = exc.status, exc.code, str(exc)
        elif isinstance(exc, LibraryError):
            status, code, message = 400, "library_error", str(exc)
        elif isinstance(exc, MasterToneLibraryError):
            status = 404 if exc.code == "not_found" else 409 if exc.code == "version_conflict" else 400
            code, message = exc.code, str(exc)
        elif isinstance(exc, EffectCatalogError):
            status = 404 if exc.code in {"effect_not_found", "effect_asset_missing"} else 400
            code, message = exc.code, str(exc)
        elif isinstance(exc, SessionStateError):
            status, code, message = 409, "session_state_error", str(exc)
        elif isinstance(exc, (preset_tool.PresetError, TransactionError)):
            status, code, message = 400, "validation_error", str(exc)
        else:
            status, code, message = 500, "internal_error", "unexpected service error"
        self._json(status, {"error": {"code": code, "message": message}})

    def log_message(self, format: str, *args: Any) -> None:
        print(f"{self.address_string()} - {format % args}", file=sys.stderr)


def main() -> int:
    global APP
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=3939)
    parser.add_argument(
        "--transport", choices=("offline", "rtmidi"), default="offline"
    )
    parser.add_argument("--library-root", type=Path, default=ROOT / "presets")
    parser.add_argument(
        "--library-index",
        type=Path,
        default=ROOT / ".runtime" / "library-index.json",
    )
    parser.add_argument(
        "--master-library-root",
        type=Path,
        default=ROOT / ".runtime" / "master-library",
    )
    parser.add_argument(
        "--version-json",
        action="store_true",
        help="print build and schema identity without opening a device",
    )
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="validate bundled resources without opening a device",
    )
    parser.add_argument(
        "--device-check",
        action="store_true",
        help="open the RtMidi device, read and validate Tone/System state, then exit",
    )
    parser.add_argument(
        "--preview-proof",
        choices=sorted(DEVICE_PREVIEW_PROOFS),
        help="temporarily invert one allow-listed switch, verify it, restore, and exit",
    )
    parser.add_argument(
        "--preview-hold-seconds",
        type=float,
        default=5.0,
        help="seconds to hold the temporary preview (0..10; default: 5)",
    )
    parser.add_argument(
        "--navigation-proof-index",
        type=int,
        help="recall raw KATANA-100 index 0..8, return, restore working tone, and exit",
    )
    parser.add_argument(
        "--navigation-hold-seconds",
        type=float,
        default=5.0,
        help="seconds to hold the temporary navigation target (0..10; default: 5)",
    )
    parser.add_argument(
        "--persistent-write-proof-index",
        type=int,
        help="backup and write the working tone to raw A/B index 1..8, then exit",
    )
    parser.add_argument(
        "--persistent-write-confirmation",
        help="required exact phrase, for example: WRITE B:CH4",
    )
    parser.add_argument(
        "--persistent-write-backup",
        type=Path,
        help="new JSON backup path; defaults to .runtime/channel-write-backups",
    )
    args = parser.parse_args()
    if args.version_json:
        print(json.dumps(APP.version_info(), sort_keys=True))
        return 0
    if args.self_test:
        print(json.dumps(APP.self_test(), sort_keys=True))
        return 0
    one_shot_modes = sum((
        bool(args.device_check),
        bool(args.preview_proof),
        args.navigation_proof_index is not None,
        args.persistent_write_proof_index is not None,
    ))
    if one_shot_modes > 1:
        parser.error(
            "device check, preview proof, navigation proof, and persistent write "
            "proof are mutually exclusive"
        )
    if one_shot_modes and args.transport != "rtmidi":
        parser.error("device checks and live proofs require --transport rtmidi")
    if args.host not in {"127.0.0.1", "::1", "localhost"}:
        parser.error("the development service may only bind to localhost")
    device_transport = None
    if args.transport == "rtmidi":
        from service.rtmidi_transport import RtMidiTransport

        device_transport = RtMidiTransport(APP.schema)
        device_transport.open()
        APP = Application(
            device_transport,
            device_identity=device_transport.device_identity,
            library_root=args.library_root,
            library_index_path=args.library_index,
            master_library_root=args.master_library_root,
        )
        if args.device_check:
            try:
                print(json.dumps(
                    device_check_result(APP, device_transport), sort_keys=True
                ))
                return 0
            finally:
                device_transport.close()
        if args.preview_proof:
            try:
                print(json.dumps(reversible_preview_proof_result(
                    APP,
                    device_transport,
                    control=args.preview_proof,
                    hold_seconds=args.preview_hold_seconds,
                ), sort_keys=True))
                return 0
            finally:
                device_transport.close()
        if args.navigation_proof_index is not None:
            try:
                print(json.dumps(reversible_navigation_proof_result(
                    APP,
                    device_transport,
                    target_index=args.navigation_proof_index,
                    hold_seconds=args.navigation_hold_seconds,
                ), sort_keys=True))
                return 0
            finally:
                device_transport.close()
        if args.persistent_write_proof_index is not None:
            target_index = args.persistent_write_proof_index
            target_label = (
                KATANA_100_PATCH_LABELS[target_index]
                if isinstance(target_index, int) and target_index in range(1, 9)
                else f"raw-{target_index}"
            )
            backup_path = args.persistent_write_backup
            if backup_path is None:
                timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S.%fZ")
                safe_label = target_label.lower().replace(":", "-")
                backup_path = (
                    ROOT / ".runtime" / "channel-write-backups"
                    / f"{timestamp}-{safe_label}.json"
                )
            try:
                print(json.dumps(persistent_channel_write_result(
                    APP,
                    device_transport,
                    target_index=target_index,
                    confirmation=args.persistent_write_confirmation or "",
                    backup_path=backup_path,
                ), sort_keys=True))
                return 0
            finally:
                device_transport.close()
    else:
        APP = Application(
            library_root=args.library_root,
            library_index_path=args.library_index,
            master_library_root=args.master_library_root,
        )

    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(
        f"Katana local service http://{args.host}:{args.port} "
        f"({args.transport} transport)"
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        if APP.transport_available:
            APP.transport.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
