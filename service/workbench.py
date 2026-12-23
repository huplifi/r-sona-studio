"""One canonical tone Draft shared by every interface.

The reducer owns editing and history. A durable Draft store may be injected,
but the Workbench still validates and acknowledges every state transition; the
UI, library, controller, and device layers never become parallel state owners.
"""

from __future__ import annotations

import copy
import hashlib
import json
import sys
import threading
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import preset_tool  # noqa: E402


class WorkbenchError(ValueError):
    def __init__(self, message: str, *, code: str = "workbench_error", status: int = 400):
        super().__init__(message)
        self.code = code
        self.status = status


class DraftStore(Protocol):
    """Minimal durable boundary used by the Workbench reducer."""

    def save_draft(
        self,
        *,
        draft_id: str,
        expected_version: int,
        document: dict[str, Any],
    ) -> dict[str, Any]: ...


@dataclass(frozen=True)
class EditRecord:
    block: str
    parameter: str
    before: int | str
    after: int | str
    origin: str


def canonical_document_hash(document: dict[str, Any]) -> str:
    payload = json.dumps(
        document, ensure_ascii=True, separators=(",", ":"), sort_keys=True
    ).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


class ToneWorkbench:
    """Versioned single-draft reducer with exact parameter undo and redo."""

    def __init__(
        self,
        schema: dict[str, Any],
        schema_path: Path,
        *,
        draft_store: DraftStore | None = None,
    ) -> None:
        self.schema = schema
        self.schema_path = schema_path
        self._draft_store = draft_store
        self._lock = threading.RLock()
        self._tone_id: str | None = None
        self._draft_id: str | None = None
        self._base_revision_id: str | None = None
        self._base: dict[str, Any] | None = None
        self._document: dict[str, Any] | None = None
        self._version = 0
        self._managed = False
        self._undo: list[EditRecord] = []
        self._redo: list[EditRecord] = []

    def open(self, document: dict[str, Any]) -> dict[str, Any]:
        candidate = self._validated_tone(document)
        with self._lock:
            self._tone_id = None
            self._draft_id = str(uuid.uuid4())
            self._base_revision_id = None
            self._base = copy.deepcopy(candidate)
            self._document = candidate
            self._version = 0
            self._managed = False
            self._undo.clear()
            self._redo.clear()
            return self._state()

    def restore(
        self,
        *,
        draft: dict[str, Any],
        base_document: dict[str, Any],
    ) -> dict[str, Any]:
        """Restore one exact SQLite Draft after service restart or revision save."""

        if self._draft_store is None:
            raise WorkbenchError(
                "durable Draft storage is not configured",
                code="draft_store_unavailable",
                status=503,
            )
        if not isinstance(draft, dict):
            raise WorkbenchError("durable Draft must be an object")
        tone_id = draft.get("toneId")
        draft_id = draft.get("draftId")
        base_revision_id = draft.get("baseRevisionId")
        version = draft.get("editVersion")
        document = draft.get("document")
        if not all(
            isinstance(value, str) and value
            for value in (tone_id, draft_id, base_revision_id)
        ):
            raise WorkbenchError(
                "durable Draft identity is incomplete", code="invalid_durable_draft"
            )
        if isinstance(version, bool) or not isinstance(version, int) or version < 0:
            raise WorkbenchError(
                "durable Draft version is invalid", code="invalid_durable_draft"
            )
        if not isinstance(document, dict):
            raise WorkbenchError(
                "durable Draft document is missing", code="invalid_durable_draft"
            )
        candidate = self._validated_tone(document)
        base = self._validated_tone(base_document)
        document_hash = draft.get("documentHash")
        if (
            not isinstance(document_hash, str)
            or canonical_document_hash(candidate) != document_hash
        ):
            raise WorkbenchError(
                "durable Draft hash does not match its document",
                code="invalid_durable_draft",
            )
        with self._lock:
            self._tone_id = tone_id
            self._draft_id = draft_id
            self._base_revision_id = base_revision_id
            self._base = base
            self._document = candidate
            self._version = version
            self._managed = True
            self._undo.clear()
            self._redo.clear()
            return self._state()

    def current(self) -> dict[str, Any]:
        with self._lock:
            self._require_open()
            return self._state()

    def assert_version(
        self, *, draft_id: str, expected_version: int
    ) -> dict[str, Any]:
        with self._lock:
            self._require_version(draft_id, expected_version)
            return self._state()

    def edit(
        self,
        *,
        draft_id: str,
        expected_version: int,
        block: str,
        parameter: str,
        value: int | str,
        origin: str,
    ) -> dict[str, Any]:
        with self._lock:
            document = self._require_version(draft_id, expected_version)
            if not isinstance(origin, str) or not origin or len(origin) > 128:
                raise WorkbenchError("edit origin must be a non-empty string")
            before = self._value(document, block, parameter)
            candidate = copy.deepcopy(document)
            preset_tool.set_document_parameter(
                candidate, block, parameter, value, self.schema
            )
            if before == value:
                state = self._state()
                state["changed"] = False
                return state
            record = EditRecord(block, parameter, before, value, origin)
            persisted_document, next_version = self._persist_candidate(candidate)
            self._document = persisted_document
            self._version = next_version
            self._undo.append(record)
            self._redo.clear()
            state = self._state()
            state["changed"] = True
            state["edit"] = self._record_value(record)
            return state

    def replace_document(
        self,
        *,
        draft_id: str,
        expected_version: int,
        document: dict[str, Any],
        origin: str,
    ) -> dict[str, Any]:
        """Atomically replace the complete Draft for source/A-B switching.

        This is intentionally separate from parameter undo/redo. A complete
        source switch invalidates the local single-parameter history, so both
        stacks are cleared after the durable replacement succeeds.
        """

        if not isinstance(origin, str) or not origin or len(origin) > 128:
            raise WorkbenchError("replace origin must be a non-empty string")
        candidate = self._validated_tone(document)
        with self._lock:
            current = self._require_version(draft_id, expected_version)
            if canonical_document_hash(current) == canonical_document_hash(candidate):
                state = self._state()
                state.update({"changed": False, "operation": "replace-document", "origin": origin})
                return state
            persisted_document, next_version = self._persist_candidate(candidate)
            self._document = persisted_document
            self._version = next_version
            self._undo.clear()
            self._redo.clear()
            state = self._state()
            state.update({"changed": True, "operation": "replace-document", "origin": origin})
            return state

    def undo(self, *, draft_id: str, expected_version: int) -> dict[str, Any]:
        with self._lock:
            document = self._require_version(draft_id, expected_version)
            if not self._undo:
                raise WorkbenchError("there is no workbench edit to undo", code="nothing_to_undo", status=409)
            record = self._undo[-1]
            candidate = copy.deepcopy(document)
            preset_tool.set_document_parameter(
                candidate, record.block, record.parameter, record.before, self.schema
            )
            persisted_document, next_version = self._persist_candidate(candidate)
            self._undo.pop()
            self._document = persisted_document
            self._version = next_version
            self._redo.append(record)
            state = self._state()
            state["operation"] = "undo"
            state["edit"] = self._record_value(record)
            return state

    def redo(self, *, draft_id: str, expected_version: int) -> dict[str, Any]:
        with self._lock:
            document = self._require_version(draft_id, expected_version)
            if not self._redo:
                raise WorkbenchError("there is no workbench edit to redo", code="nothing_to_redo", status=409)
            record = self._redo[-1]
            candidate = copy.deepcopy(document)
            preset_tool.set_document_parameter(
                candidate, record.block, record.parameter, record.after, self.schema
            )
            persisted_document, next_version = self._persist_candidate(candidate)
            self._redo.pop()
            self._document = persisted_document
            self._version = next_version
            self._undo.append(record)
            state = self._state()
            state["operation"] = "redo"
            state["edit"] = self._record_value(record)
            return state

    def _require_open(self) -> dict[str, Any]:
        if self._draft_id is None or self._document is None or self._base is None:
            raise WorkbenchError(
                "no tone is open in the workbench", code="workbench_empty", status=409
            )
        return self._document

    def _validated_tone(self, document: dict[str, Any]) -> dict[str, Any]:
        candidate = copy.deepcopy(document)
        _, block_set = preset_tool.document_param_set(
            candidate, self.schema, self.schema_path
        )
        if (
            block_set != "preset_block_set"
            or candidate.get("format") != "katana-gen3-tone"
        ):
            raise WorkbenchError(
                "the tone workbench accepts editable .tone.json documents only"
            )
        return candidate

    def _persist_candidate(
        self, candidate: dict[str, Any]
    ) -> tuple[dict[str, Any], int]:
        if not self._managed:
            return candidate, self._version + 1
        if self._draft_store is None or self._draft_id is None:
            raise WorkbenchError(
                "managed Workbench lost its Draft store",
                code="draft_store_unavailable",
                status=503,
            )
        saved = self._draft_store.save_draft(
            draft_id=self._draft_id,
            expected_version=self._version,
            document=candidate,
        )
        saved_document = saved.get("document")
        saved_version = saved.get("editVersion")
        if (
            saved.get("draftId") != self._draft_id
            or saved.get("changed") is not True
            or not isinstance(saved_document, dict)
            or saved_version != self._version + 1
            or canonical_document_hash(saved_document)
            != canonical_document_hash(candidate)
        ):
            raise WorkbenchError(
                "Draft store returned an inconsistent acknowledgement",
                code="draft_store_inconsistent",
                status=500,
            )
        return copy.deepcopy(saved_document), saved_version

    def _require_version(self, draft_id: str, expected_version: int) -> dict[str, Any]:
        document = self._require_open()
        if not isinstance(draft_id, str) or draft_id != self._draft_id:
            raise WorkbenchError(
                "workbench draft identity does not match", code="draft_conflict", status=409
            )
        if (
            isinstance(expected_version, bool)
            or not isinstance(expected_version, int)
            or expected_version != self._version
        ):
            raise WorkbenchError(
                f"workbench version conflict; current version is {self._version}",
                code="version_conflict",
                status=409,
            )
        return document

    @staticmethod
    def _value(
        document: dict[str, Any], block: str, parameter: str
    ) -> int | str:
        if block == preset_tool.NAME_BLOCK and parameter == preset_tool.NAME_PARAMETER:
            value = document.get("toneName")
        else:
            try:
                value = document["parameters"][block][parameter]
            except (KeyError, TypeError) as exc:
                raise preset_tool.PresetError(
                    f"document has no parameter {block} / {parameter}"
                ) from exc
        if not isinstance(value, (int, str)) or isinstance(value, bool):
            raise preset_tool.PresetError(
                f"document parameter {block} / {parameter} has an invalid value"
            )
        return value

    def _state(self) -> dict[str, Any]:
        document = self._require_open()
        assert self._base is not None and self._draft_id is not None
        base_hash = canonical_document_hash(self._base)
        current_hash = canonical_document_hash(document)
        base_decoded = preset_tool.decode_document(
            self._base, self.schema, self.schema_path
        )
        current_decoded = preset_tool.decode_document(
            document, self.schema, self.schema_path
        )
        changed_parameters = sum(
            base_decoded[block][parameter] != current_decoded[block][parameter]
            for block in base_decoded
            for parameter in base_decoded[block]
        )
        return {
            "toneId": self._tone_id,
            "draftId": self._draft_id,
            "baseRevisionId": self._base_revision_id,
            "version": self._version,
            "document": copy.deepcopy(document),
            "baseDocumentHash": base_hash,
            "currentDocumentHash": current_hash,
            "dirty": base_hash != current_hash,
            "changedParameters": changed_parameters,
            "canUndo": bool(self._undo),
            "canRedo": bool(self._redo),
            "persistence": "sqlite" if self._managed else "memory-only",
        }

    @staticmethod
    def _record_value(record: EditRecord) -> dict[str, Any]:
        return {
            "block": record.block,
            "parameter": record.parameter,
            "before": record.before,
            "after": record.after,
            "origin": record.origin,
        }
