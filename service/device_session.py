"""Immutable device-session observations and deterministic tone comparison.

This module is deliberately transport-free.  It defines the values a future
device-session owner will retain, but it does not discover hardware, poll MIDI,
or mutate either the Workbench Draft or the amp.

The comparison contract is optimistic-concurrency control for UI commands:
every result has a deterministic ``compareId`` bound to the exact checkpoint,
Draft identity/version/content, and Amp Live observation.  A command that was
prepared from an older result must be rejected and recomputed.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from typing import Any, Literal, Mapping


ScalarValue = int | str
Classification = Literal[
    "unchanged", "draft-only", "amp-only", "same-change", "conflict"
]
ConnectionState = Literal[
    "disabled", "searching", "connecting", "connected", "disconnected"
]
SynchronizationState = Literal["unknown", "observed", "in_sync", "diverged"]
TransactionState = Literal["idle", "active", "recovery_pending", "conflict"]

CLASSIFICATIONS: tuple[Classification, ...] = (
    "unchanged",
    "draft-only",
    "amp-only",
    "same-change",
    "conflict",
)
CONNECTION_STATES = frozenset(
    {"disabled", "searching", "connecting", "connected", "disconnected"}
)
SYNCHRONIZATION_STATES = frozenset(
    {"unknown", "observed", "in_sync", "diverged"}
)
TRANSACTION_STATES = frozenset(
    {"idle", "active", "recovery_pending", "conflict"}
)

_TONE_NAME_PATH = ("PATCH%COM", "PRMID_PATCH_COM_NAME")
_COMPARE_FORMAT = "katana-gen3-three-way-compare"
_COMPARE_FORMAT_VERSION = 1


class SessionStateError(ValueError):
    """A session record or comparison input violates the state contract."""


class StaleComparisonError(SessionStateError):
    """A command refers to a comparison that is no longer current."""

    code = "stale_compare"
    status = 409

    def __init__(self, *, supplied_compare_id: str, current_compare_id: str):
        super().__init__(
            "comparison is stale; detect and compare again before continuing"
        )
        self.supplied_compare_id = supplied_compare_id
        self.current_compare_id = current_compare_id


def _canonical_document(document: Mapping[str, Any]) -> tuple[str, str]:
    if not isinstance(document, Mapping):
        raise SessionStateError("tone document must be an object")
    try:
        encoded = json.dumps(
            dict(document),
            ensure_ascii=True,
            allow_nan=False,
            separators=(",", ":"),
            sort_keys=True,
        )
        decoded = json.loads(encoded)
    except (TypeError, ValueError) as exc:
        raise SessionStateError("tone document must contain JSON values") from exc
    if not isinstance(decoded, dict):
        raise SessionStateError("tone document must be an object")
    return encoded, hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def _require_text(value: str, label: str) -> None:
    if not isinstance(value, str) or not value:
        raise SessionStateError(f"{label} must be a non-empty string")


def _require_revision(value: int, label: str) -> None:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise SessionStateError(f"{label} must be a non-negative integer")


def _require_sha256(value: str, label: str) -> None:
    if (
        not isinstance(value, str)
        or len(value) != 64
        or any(character not in "0123456789abcdef" for character in value)
    ):
        raise SessionStateError(f"{label} must be a lowercase SHA-256 hex digest")


@dataclass(frozen=True, init=False)
class AmpObservation:
    """One exact, immutable read of the amp's current working tone.

    The document is retained as canonical JSON so callers cannot mutate the
    observation through a shared dictionary.  ``document`` returns a new copy.
    """

    observation_id: str
    device_identity: str
    schema_sha256: str
    compatibility_profile: str
    observed_at_utc: str
    location: str | None
    session_revision: int
    document_hash: str
    _document_json: str

    def __init__(
        self,
        *,
        observation_id: str,
        device_identity: str,
        schema_sha256: str,
        compatibility_profile: str,
        observed_at_utc: str,
        location: str | None,
        session_revision: int,
        document: Mapping[str, Any],
    ) -> None:
        _require_text(observation_id, "observation_id")
        _require_text(device_identity, "device_identity")
        _require_sha256(schema_sha256, "schema_sha256")
        _require_text(compatibility_profile, "compatibility_profile")
        _require_text(observed_at_utc, "observed_at_utc")
        if location is not None and not isinstance(location, str):
            raise SessionStateError("location must be a string or null")
        _require_revision(session_revision, "session_revision")
        encoded, digest = _canonical_document(document)
        object.__setattr__(self, "observation_id", observation_id)
        object.__setattr__(self, "device_identity", device_identity)
        object.__setattr__(self, "schema_sha256", schema_sha256)
        object.__setattr__(self, "compatibility_profile", compatibility_profile)
        object.__setattr__(self, "observed_at_utc", observed_at_utc)
        object.__setattr__(self, "location", location)
        object.__setattr__(self, "session_revision", session_revision)
        object.__setattr__(self, "document_hash", digest)
        object.__setattr__(self, "_document_json", encoded)

    @property
    def document(self) -> dict[str, Any]:
        return json.loads(self._document_json)

    def to_dict(self) -> dict[str, Any]:
        return {
            "observationId": self.observation_id,
            "deviceIdentity": self.device_identity,
            "schemaSha256": self.schema_sha256,
            "compatibilityProfile": self.compatibility_profile,
            "observedAtUtc": self.observed_at_utc,
            "location": self.location,
            "sessionRevision": self.session_revision,
            "documentHash": self.document_hash,
            "document": self.document,
        }


@dataclass(frozen=True, init=False)
class SyncCheckpoint:
    """Last complete tone verified as common to the Draft and Amp Live."""

    checkpoint_id: str
    device_identity: str
    schema_sha256: str
    compatibility_profile: str
    verified_at_utc: str
    draft_id: str
    draft_version: int
    reason: str
    document_hash: str
    _document_json: str

    def __init__(
        self,
        *,
        checkpoint_id: str,
        device_identity: str,
        schema_sha256: str,
        compatibility_profile: str,
        verified_at_utc: str,
        draft_id: str,
        draft_version: int,
        reason: str,
        document: Mapping[str, Any],
    ) -> None:
        _require_text(checkpoint_id, "checkpoint_id")
        _require_text(device_identity, "device_identity")
        _require_sha256(schema_sha256, "schema_sha256")
        _require_text(compatibility_profile, "compatibility_profile")
        _require_text(verified_at_utc, "verified_at_utc")
        _require_text(draft_id, "draft_id")
        _require_revision(draft_version, "draft_version")
        _require_text(reason, "reason")
        encoded, digest = _canonical_document(document)
        object.__setattr__(self, "checkpoint_id", checkpoint_id)
        object.__setattr__(self, "device_identity", device_identity)
        object.__setattr__(self, "schema_sha256", schema_sha256)
        object.__setattr__(self, "compatibility_profile", compatibility_profile)
        object.__setattr__(self, "verified_at_utc", verified_at_utc)
        object.__setattr__(self, "draft_id", draft_id)
        object.__setattr__(self, "draft_version", draft_version)
        object.__setattr__(self, "reason", reason)
        object.__setattr__(self, "document_hash", digest)
        object.__setattr__(self, "_document_json", encoded)

    @property
    def document(self) -> dict[str, Any]:
        return json.loads(self._document_json)

    def to_dict(self) -> dict[str, Any]:
        return {
            "checkpointId": self.checkpoint_id,
            "deviceIdentity": self.device_identity,
            "schemaSha256": self.schema_sha256,
            "compatibilityProfile": self.compatibility_profile,
            "verifiedAtUtc": self.verified_at_utc,
            "draftId": self.draft_id,
            "draftVersion": self.draft_version,
            "reason": self.reason,
            "documentHash": self.document_hash,
            "document": self.document,
        }


@dataclass(frozen=True)
class DeviceSessionState:
    """Serializable snapshot of the three independent device-session axes."""

    revision: int
    connection: ConnectionState
    synchronization: SynchronizationState
    transaction: TransactionState
    device_identity: str | None = None
    amp_live: AmpObservation | None = None
    sync_checkpoint: SyncCheckpoint | None = None
    writes_locked: bool = True
    last_error: str | None = None

    def __post_init__(self) -> None:
        _require_revision(self.revision, "revision")
        if self.connection not in CONNECTION_STATES:
            raise SessionStateError(f"unknown connection state: {self.connection}")
        if self.synchronization not in SYNCHRONIZATION_STATES:
            raise SessionStateError(
                f"unknown synchronization state: {self.synchronization}"
            )
        if self.transaction not in TRANSACTION_STATES:
            raise SessionStateError(f"unknown transaction state: {self.transaction}")
        if self.device_identity is not None:
            _require_text(self.device_identity, "device_identity")
        if not isinstance(self.writes_locked, bool):
            raise SessionStateError("writes_locked must be boolean")
        if self.last_error is not None and not isinstance(self.last_error, str):
            raise SessionStateError("last_error must be a string or null")
        for label, record in (
            ("Amp Live observation", self.amp_live),
            ("Sync checkpoint", self.sync_checkpoint),
        ):
            if (
                record is not None
                and self.device_identity is not None
                and record.device_identity != self.device_identity
            ):
                raise SessionStateError(
                    f"{label} belongs to a different device identity"
                )
        if self.amp_live is not None and self.sync_checkpoint is not None:
            if self.amp_live.device_identity != self.sync_checkpoint.device_identity:
                raise SessionStateError(
                    "Amp Live and Sync checkpoint belong to different devices"
                )
            if self.amp_live.schema_sha256 != self.sync_checkpoint.schema_sha256:
                raise SessionStateError(
                    "Amp Live and Sync checkpoint use different schemas"
                )
            if (
                self.amp_live.compatibility_profile
                != self.sync_checkpoint.compatibility_profile
            ):
                raise SessionStateError(
                    "Amp Live and Sync checkpoint use different compatibility profiles"
                )
        if (self.amp_live is not None or self.sync_checkpoint is not None) and (
            self.device_identity is None
        ):
            raise SessionStateError(
                "device_identity is required when session records are present"
            )
        if self.connection == "connected" and self.device_identity is None:
            raise SessionStateError("a connected session requires device_identity")
        if self.connection != "connected" and not self.writes_locked:
            raise SessionStateError(
                "writes must remain locked unless the device is connected"
            )
        if self.synchronization in {"observed", "in_sync", "diverged"}:
            if self.amp_live is None:
                raise SessionStateError(
                    f"{self.synchronization} synchronization requires Amp Live"
                )
        if self.synchronization == "in_sync":
            if self.sync_checkpoint is None:
                raise SessionStateError("in_sync requires a Sync checkpoint")
            if self.amp_live.document_hash != self.sync_checkpoint.document_hash:
                raise SessionStateError(
                    "in_sync Amp Live and Sync checkpoint documents must match"
                )
        if self.transaction == "active" and self.connection != "connected":
            raise SessionStateError(
                "an active transaction requires a connected device"
            )

    def to_dict(self) -> dict[str, Any]:
        return {
            "sessionRevision": self.revision,
            "connection": self.connection,
            "synchronization": self.synchronization,
            "transaction": self.transaction,
            "deviceIdentity": self.device_identity,
            "ampLive": None if self.amp_live is None else self.amp_live.to_dict(),
            "syncCheckpoint": (
                None
                if self.sync_checkpoint is None
                else self.sync_checkpoint.to_dict()
            ),
            "writesLocked": self.writes_locked,
            "lastError": self.last_error,
        }


@dataclass(frozen=True)
class ParameterComparison:
    block: str
    parameter: str
    checkpoint: ScalarValue
    draft: ScalarValue
    amp_live: ScalarValue
    classification: Classification

    def to_dict(self) -> dict[str, Any]:
        return {
            "block": self.block,
            "parameter": self.parameter,
            "checkpoint": self.checkpoint,
            "draft": self.draft,
            "ampLive": self.amp_live,
            "classification": self.classification,
        }


@dataclass(frozen=True)
class ThreeWayComparison:
    """Deterministic comparison result; rows are absent without a checkpoint."""

    compare_id: str
    basis: Literal["sync-checkpoint", "none"]
    merge_defined: bool
    rows: tuple[ParameterComparison, ...]
    draft_amp_difference_count: int
    changed_since_checkpoint_count: int | None
    draft_id: str
    draft_version: int
    draft_hash: str
    amp_observation_id: str
    amp_document_hash: str
    checkpoint_id: str | None
    checkpoint_document_hash: str | None

    @property
    def counts(self) -> dict[Classification, int]:
        result: dict[Classification, int] = {
            classification: 0 for classification in CLASSIFICATIONS
        }
        for row in self.rows:
            result[row.classification] += 1
        return result

    def to_dict(self) -> dict[str, Any]:
        return {
            "compareId": self.compare_id,
            "basis": self.basis,
            "mergeDefined": self.merge_defined,
            "draftAmpDifferenceCount": self.draft_amp_difference_count,
            "changedSinceCheckpointCount": self.changed_since_checkpoint_count,
            "draft": {
                "draftId": self.draft_id,
                "version": self.draft_version,
                "documentHash": self.draft_hash,
            },
            "ampLive": {
                "observationId": self.amp_observation_id,
                "documentHash": self.amp_document_hash,
            },
            "syncCheckpoint": (
                None
                if self.checkpoint_id is None
                else {
                    "checkpointId": self.checkpoint_id,
                    "documentHash": self.checkpoint_document_hash,
                }
            ),
            "counts": self.counts,
            "rows": [row.to_dict() for row in self.rows],
        }


def _parameter_values(document: Mapping[str, Any]) -> dict[tuple[str, str], ScalarValue]:
    """Extract canonical tone values while excluding file/provenance metadata."""

    raw_document = dict(document)
    raw_parameters: Any
    tone_document = "parameters" in raw_document
    raw_parameters = (
        raw_document.get("parameters") if tone_document else raw_document
    )
    if not isinstance(raw_parameters, Mapping):
        raise SessionStateError("tone parameters must be an object of blocks")

    result: dict[tuple[str, str], ScalarValue] = {}
    for block, parameters in raw_parameters.items():
        if not isinstance(block, str) or not block:
            raise SessionStateError("parameter block names must be non-empty strings")
        if not isinstance(parameters, Mapping):
            raise SessionStateError(f"tone parameter block {block} must be an object")
        for parameter, value in parameters.items():
            if not isinstance(parameter, str) or not parameter:
                raise SessionStateError(
                    f"parameter names in {block} must be non-empty strings"
                )
            if isinstance(value, bool) or not isinstance(value, (int, str)):
                raise SessionStateError(
                    f"tone parameter {block} / {parameter} must be an integer or string"
                )
            result[(block, parameter)] = value

    if tone_document and "toneName" in raw_document:
        tone_name = raw_document["toneName"]
        if not isinstance(tone_name, str):
            raise SessionStateError("toneName must be a string")
        existing = result.get(_TONE_NAME_PATH)
        if existing is not None and existing != tone_name:
            raise SessionStateError("toneName disagrees with the canonical name parameter")
        result[_TONE_NAME_PATH] = tone_name
    return result


def _require_same_parameter_set(
    reference: Mapping[tuple[str, str], ScalarValue],
    candidate: Mapping[tuple[str, str], ScalarValue],
    candidate_label: str,
) -> None:
    reference_keys = set(reference)
    candidate_keys = set(candidate)
    if reference_keys == candidate_keys:
        return
    missing = len(reference_keys - candidate_keys)
    extra = len(candidate_keys - reference_keys)
    raise SessionStateError(
        f"{candidate_label} uses a different parameter set "
        f"({missing} missing, {extra} extra)"
    )


def _classify(
    checkpoint: ScalarValue, draft: ScalarValue, amp_live: ScalarValue
) -> Classification:
    if draft == checkpoint and amp_live == checkpoint:
        return "unchanged"
    if draft != checkpoint and amp_live == checkpoint:
        return "draft-only"
    if draft == checkpoint and amp_live != checkpoint:
        return "amp-only"
    if draft == amp_live:
        return "same-change"
    return "conflict"


def _compare_id(
    *,
    checkpoint: SyncCheckpoint | None,
    draft_id: str,
    draft_version: int,
    draft_hash: str,
    amp_live: AmpObservation,
) -> str:
    identity = {
        "format": _COMPARE_FORMAT,
        "formatVersion": _COMPARE_FORMAT_VERSION,
        "checkpoint": (
            None
            if checkpoint is None
            else {
                "checkpointId": checkpoint.checkpoint_id,
                "deviceIdentity": checkpoint.device_identity,
                "schemaSha256": checkpoint.schema_sha256,
                "compatibilityProfile": checkpoint.compatibility_profile,
                "draftId": checkpoint.draft_id,
                "draftVersion": checkpoint.draft_version,
                "documentHash": checkpoint.document_hash,
            }
        ),
        "draft": {
            "draftId": draft_id,
            "version": draft_version,
            "documentHash": draft_hash,
        },
        "ampLive": {
            "observationId": amp_live.observation_id,
            "deviceIdentity": amp_live.device_identity,
            "schemaSha256": amp_live.schema_sha256,
            "compatibilityProfile": amp_live.compatibility_profile,
            "sessionRevision": amp_live.session_revision,
            "location": amp_live.location,
            "documentHash": amp_live.document_hash,
        },
    }
    encoded = json.dumps(identity, separators=(",", ":"), sort_keys=True).encode(
        "utf-8"
    )
    return "cmp_" + hashlib.sha256(encoded).hexdigest()


def compare_three_way(
    *,
    checkpoint: SyncCheckpoint | None,
    draft_document: Mapping[str, Any],
    draft_id: str,
    draft_version: int,
    amp_live: AmpObservation,
) -> ThreeWayComparison:
    """Classify every parameter against the last trusted Sync checkpoint.

    With no checkpoint the Draft and Amp are still checked for schema equality
    and their direct difference count is reported, but rows are intentionally
    unclassified: capture/merge is undefined without a trusted common basis.
    """

    _require_text(draft_id, "draft_id")
    _require_revision(draft_version, "draft_version")
    draft_json, draft_hash = _canonical_document(draft_document)
    canonical_draft = json.loads(draft_json)
    draft_values = _parameter_values(canonical_draft)
    amp_values = _parameter_values(amp_live.document)
    _require_same_parameter_set(draft_values, amp_values, "Amp Live")

    if checkpoint is not None and checkpoint.device_identity != amp_live.device_identity:
        raise SessionStateError(
            "Sync checkpoint and Amp Live belong to different device identities"
        )
    if checkpoint is not None and checkpoint.schema_sha256 != amp_live.schema_sha256:
        raise SessionStateError(
            "Sync checkpoint and Amp Live use different schemas"
        )
    if (
        checkpoint is not None
        and checkpoint.compatibility_profile != amp_live.compatibility_profile
    ):
        raise SessionStateError(
            "Sync checkpoint and Amp Live use different compatibility profiles"
        )
    if checkpoint is not None and checkpoint.draft_id != draft_id:
        raise SessionStateError(
            "Sync checkpoint belongs to a different Draft; an explicit baseline "
            "is required for cross-Draft comparison"
        )
    if checkpoint is not None and checkpoint.draft_version > draft_version:
        raise SessionStateError(
            "Sync checkpoint is newer than the current Draft version"
        )

    comparison_id = _compare_id(
        checkpoint=checkpoint,
        draft_id=draft_id,
        draft_version=draft_version,
        draft_hash=draft_hash,
        amp_live=amp_live,
    )
    draft_amp_difference_count = sum(
        draft_values[path] != amp_values[path] for path in draft_values
    )

    if checkpoint is None:
        return ThreeWayComparison(
            compare_id=comparison_id,
            basis="none",
            merge_defined=False,
            rows=(),
            draft_amp_difference_count=draft_amp_difference_count,
            changed_since_checkpoint_count=None,
            draft_id=draft_id,
            draft_version=draft_version,
            draft_hash=draft_hash,
            amp_observation_id=amp_live.observation_id,
            amp_document_hash=amp_live.document_hash,
            checkpoint_id=None,
            checkpoint_document_hash=None,
        )

    checkpoint_values = _parameter_values(checkpoint.document)
    _require_same_parameter_set(draft_values, checkpoint_values, "Sync checkpoint")
    rows = tuple(
        ParameterComparison(
            block=block,
            parameter=parameter,
            checkpoint=checkpoint_values[(block, parameter)],
            draft=draft_values[(block, parameter)],
            amp_live=amp_values[(block, parameter)],
            classification=_classify(
                checkpoint_values[(block, parameter)],
                draft_values[(block, parameter)],
                amp_values[(block, parameter)],
            ),
        )
        for block, parameter in sorted(draft_values)
    )
    changed_since_checkpoint_count = sum(
        row.classification != "unchanged" for row in rows
    )
    return ThreeWayComparison(
        compare_id=comparison_id,
        basis="sync-checkpoint",
        merge_defined=True,
        rows=rows,
        draft_amp_difference_count=draft_amp_difference_count,
        changed_since_checkpoint_count=changed_since_checkpoint_count,
        draft_id=draft_id,
        draft_version=draft_version,
        draft_hash=draft_hash,
        amp_observation_id=amp_live.observation_id,
        amp_document_hash=amp_live.document_hash,
        checkpoint_id=checkpoint.checkpoint_id,
        checkpoint_document_hash=checkpoint.document_hash,
    )


def require_fresh_comparison(
    supplied_compare_id: str,
    *,
    checkpoint: SyncCheckpoint | None,
    draft_document: Mapping[str, Any],
    draft_id: str,
    draft_version: int,
    amp_live: AmpObservation,
) -> ThreeWayComparison:
    """Recompute current state and reject a command based on an old compareId."""

    _require_text(supplied_compare_id, "supplied_compare_id")
    current = compare_three_way(
        checkpoint=checkpoint,
        draft_document=draft_document,
        draft_id=draft_id,
        draft_version=draft_version,
        amp_live=amp_live,
    )
    if supplied_compare_id != current.compare_id:
        raise StaleComparisonError(
            supplied_compare_id=supplied_compare_id,
            current_compare_id=current.compare_id,
        )
    return current
