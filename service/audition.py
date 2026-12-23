"""Temporary service-owned A/B audition state for one managed Working Draft.

Audition alternatives are deliberately session-local. They never create a
revision, variant, Preview, or amplifier-memory write by themselves. The
Workbench remains the only editable Draft owner; this module only keeps two
complete candidate snapshots and records which candidate is selected.
"""

from __future__ import annotations

import copy
import threading
import uuid
from datetime import UTC, datetime
from typing import Any

try:
    from .workbench import canonical_document_hash
except ImportError:  # Direct service/app.py compatibility.
    from workbench import canonical_document_hash  # type: ignore[no-redef]


class AuditionError(ValueError):
    def __init__(self, message: str, *, code: str = "audition_error", status: int = 400):
        super().__init__(message)
        self.code = code
        self.status = status


def _now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


class AuditionSession:
    """Own two temporary snapshots tied to an exact managed Draft identity."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._session: dict[str, Any] | None = None

    @staticmethod
    def _identity(workbench: dict[str, Any]) -> tuple[str, str, str]:
        values = (
            workbench.get("toneId"),
            workbench.get("draftId"),
            workbench.get("baseRevisionId"),
        )
        if not all(isinstance(value, str) and value for value in values):
            raise AuditionError(
                "A/B audition requires a managed Master Tone Working Draft",
                code="managed_draft_required",
                status=409,
            )
        return values  # type: ignore[return-value]

    @staticmethod
    def _document(workbench: dict[str, Any]) -> dict[str, Any]:
        document = workbench.get("document")
        if not isinstance(document, dict) or document.get("format") != "katana-gen3-tone":
            raise AuditionError("A/B audition requires a complete tone document")
        return copy.deepcopy(document)

    @staticmethod
    def _slot(slot: object) -> str:
        if slot not in {"A", "B"}:
            raise AuditionError("A/B slot must be A or B", code="invalid_audition_slot")
        return str(slot)

    def _require_matching(self, workbench: dict[str, Any]) -> dict[str, Any]:
        if self._session is None:
            raise AuditionError("A/B audition is not active", code="audition_not_active", status=409)
        tone_id, draft_id, base_revision_id = self._identity(workbench)
        session = self._session
        if (
            session["toneId"] != tone_id
            or session["draftId"] != draft_id
            or session["baseRevisionId"] != base_revision_id
        ):
            raise AuditionError(
                "A/B audition belongs to another Draft or base revision",
                code="audition_identity_conflict",
                status=409,
            )
        return session

    @staticmethod
    def _candidate_value(candidate: dict[str, Any]) -> dict[str, Any]:
        return {
            "label": candidate["label"],
            "documentHash": candidate["documentHash"],
            "capturedAtUtc": candidate["capturedAtUtc"],
        }

    def _value(self, session: dict[str, Any]) -> dict[str, Any]:
        return {
            "status": "active",
            "sessionId": session["sessionId"],
            "toneId": session["toneId"],
            "draftId": session["draftId"],
            "baseRevisionId": session["baseRevisionId"],
            "selected": session["selected"],
            "startedAtUtc": session["startedAtUtc"],
            "updatedAtUtc": session["updatedAtUtc"],
            "alternatives": {
                slot: self._candidate_value(session["alternatives"][slot])
                for slot in ("A", "B")
            },
            "persistent": False,
            "ampMemoryWrite": False,
        }

    @staticmethod
    def _candidate(document: dict[str, Any], label: str) -> dict[str, Any]:
        return {
            "label": label,
            "document": copy.deepcopy(document),
            "documentHash": canonical_document_hash(document),
            "capturedAtUtc": _now(),
        }

    def start(self, workbench: dict[str, Any]) -> dict[str, Any]:
        tone_id, draft_id, base_revision_id = self._identity(workbench)
        document = self._document(workbench)
        timestamp = _now()
        with self._lock:
            self._session = {
                "sessionId": f"aud_{uuid.uuid4().hex}",
                "toneId": tone_id,
                "draftId": draft_id,
                "baseRevisionId": base_revision_id,
                "selected": "A",
                "startedAtUtc": timestamp,
                "updatedAtUtc": timestamp,
                "alternatives": {
                    "A": self._candidate(document, "A"),
                    "B": self._candidate(document, "B"),
                },
                "baseline": self._candidate(document, "Pre-A/B Draft"),
            }
            return self._value(self._session)

    def status(self, workbench: dict[str, Any] | None = None) -> dict[str, Any]:
        with self._lock:
            if self._session is None:
                return {"status": "idle", "persistent": False, "ampMemoryWrite": False}
            if workbench is not None:
                self._require_matching(workbench)
            return self._value(self._session)

    def update_selected(self, workbench: dict[str, Any]) -> dict[str, Any] | None:
        """Track successful Draft changes in the currently selected candidate."""

        with self._lock:
            if self._session is None:
                return None
            session = self._require_matching(workbench)
            slot = session["selected"]
            label = session["alternatives"][slot]["label"]
            session["alternatives"][slot] = self._candidate(self._document(workbench), label)
            session["updatedAtUtc"] = _now()
            return self._value(session)

    def select_target(self, slot: object, workbench: dict[str, Any]) -> dict[str, Any]:
        """Capture the selected Draft and return the other complete candidate."""

        selected = self._slot(slot)
        with self._lock:
            session = self._require_matching(workbench)
            current = session["selected"]
            current_label = session["alternatives"][current]["label"]
            session["alternatives"][current] = self._candidate(
                self._document(workbench), current_label
            )
            session["selected"] = selected
            session["updatedAtUtc"] = _now()
            return copy.deepcopy(session["alternatives"][selected]["document"])

    def replace(self, slot: object, workbench: dict[str, Any], *, label: object = None) -> dict[str, Any]:
        target = self._slot(slot)
        if label is not None and (not isinstance(label, str) or not label.strip() or len(label) > 64):
            raise AuditionError("A/B label must be 1 to 64 characters")
        with self._lock:
            session = self._require_matching(workbench)
            candidate_label = label.strip() if isinstance(label, str) else session["alternatives"][target]["label"]
            session["alternatives"][target] = self._candidate(
                self._document(workbench), candidate_label
            )
            session["updatedAtUtc"] = _now()
            return self._value(session)

    def discard_target(self, workbench: dict[str, Any]) -> dict[str, Any]:
        """Return the exact Draft captured before A/B started."""

        with self._lock:
            session = self._require_matching(workbench)
            return copy.deepcopy(session["baseline"]["document"])

    def finish(self, workbench: dict[str, Any], *, outcome: str) -> dict[str, Any]:
        if outcome not in {"keep-draft", "discard-session", "saved-revision", "saved-variant"}:
            raise AuditionError("unsupported A/B completion outcome")
        with self._lock:
            session = self._require_matching(workbench)
            value = self._value(session)
            self._session = None
            return {**value, "status": "finished", "outcome": outcome}
