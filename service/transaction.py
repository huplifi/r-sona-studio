"""Preview/apply/recovery state machine independent of MIDI transport."""

from __future__ import annotations

import copy
import hashlib
import json
import os
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol


class TransactionError(RuntimeError):
    """A safe transaction precondition or verification failed."""


class DeviceTransport(Protocol):
    def read_current_patch(self) -> dict[str, list[str]]: ...

    def read_system_settings(self) -> dict[str, list[str]]: ...

    def write_current_patch(
        self, param_set: dict[str, list[str]], changed_blocks: list[str]
    ) -> None: ...

    def close_editor_session(self) -> None: ...


def payload_hash(param_set: dict[str, list[str]]) -> str:
    encoded = json.dumps(param_set, separators=(",", ":"), sort_keys=True).encode()
    return hashlib.sha256(encoded).hexdigest()


def changed_blocks(
    left: dict[str, list[str]], right: dict[str, list[str]]
) -> list[str]:
    if list(left) != list(right):
        raise TransactionError("preview documents do not contain the same blocks")
    return [path for path in left if left[path] != right[path]]


def blocks_match(
    current: dict[str, list[str]],
    expected: dict[str, list[str]],
    paths: list[str],
) -> bool:
    return all(current.get(path) == expected.get(path) for path in paths)


@dataclass(frozen=True)
class PreviewResult:
    transaction_id: str
    status: str
    changed_blocks: list[str]
    base_hash: str
    target_hash: str


class FileJournal:
    def __init__(self, path: Path):
        self.path = path

    def load(self) -> dict[str, Any] | None:
        if not self.path.exists():
            return None
        value = json.loads(self.path.read_text(encoding="utf-8"))
        if not isinstance(value, dict):
            raise TransactionError("preview recovery journal is malformed")
        return value

    def write(self, value: dict[str, Any]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.path.with_suffix(self.path.suffix + ".tmp")
        with temporary.open("w", encoding="utf-8") as stream:
            stream.write(json.dumps(value, indent=2, ensure_ascii=True) + "\n")
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, self.path)

    def clear(self) -> None:
        if self.path.exists():
            self.path.unlink()


class PreviewManager:
    """Controls temporary current-patch previews; never writes amp memories."""

    _UNFINISHED_STATUSES = {
        "prepared", "active", "updating", "recovery_pending", "conflict"
    }
    _TERMINAL_STATUSES = {"applied", "recovered"}

    def __init__(self, transport: DeviceTransport, journal: FileJournal):
        self.transport = transport
        self.journal = journal

    def begin(
        self,
        base: dict[str, list[str]],
        target: dict[str, list[str]],
        *,
        device_identity: str,
        schema_sha256: str,
    ) -> PreviewResult:
        existing = self.journal.load()
        if existing and existing.get("status") in self._UNFINISHED_STATUSES:
            raise TransactionError("an unfinished preview transaction already exists")

        paths = changed_blocks(base, target)
        if not paths:
            raise TransactionError("preview contains no changes")
        current = self.transport.read_current_patch()
        if not blocks_match(current, base, list(base)):
            raise TransactionError(
                "amp state no longer matches the preview base; refresh before previewing"
            )

        transaction_id = str(uuid.uuid4())
        record: dict[str, Any] = {
            "format": "katana-gen3-preview-journal",
            "formatVersion": 1,
            "transactionId": transaction_id,
            "status": "prepared",
            "createdAtUnix": int(time.time()),
            "deviceIdentity": device_identity,
            "schemaSha256": schema_sha256,
            "changedBlocks": paths,
            "baseHash": payload_hash(base),
            "targetHash": payload_hash(target),
            "baseParamSet": base,
            "targetParamSet": target,
        }
        self.journal.write(record)

        try:
            self.transport.write_current_patch(target, paths)
            verified = self.transport.read_current_patch()
            if not blocks_match(verified, target, list(target)):
                raise TransactionError("complete preview read-back verification failed")
        except Exception as exc:
            record["status"] = "recovery_pending"
            record["error"] = str(exc)
            self.journal.write(record)
            self._attempt_restore(record)
            raise TransactionError(f"preview failed and recovery was attempted: {exc}") from exc

        record["status"] = "active"
        self.journal.write(record)
        return PreviewResult(
            transaction_id, "active", paths,
            record["baseHash"], record["targetHash"]
        )

    def update(
        self,
        transaction_id: str,
        target: dict[str, list[str]],
    ) -> PreviewResult:
        """Replace the audible target while preserving the original restore point."""

        record = self._active_record(transaction_id)
        base = record["baseParamSet"]
        previous_target = record["targetParamSet"]
        next_paths = changed_blocks(base, target)
        write_paths = changed_blocks(previous_target, target)

        current = self.transport.read_current_patch()
        if not blocks_match(current, previous_target, list(previous_target)):
            record["status"] = "conflict"
            record["error"] = "amp state changed after the previous Preview update"
            self.journal.write(record)
            raise TransactionError(
                "preview update conflict; refresh rather than overwriting independently changed state"
            )

        if not next_paths:
            self._safe_restore(record)
            result = self._result(record)
            self.journal.clear()
            return result

        restore_paths = list(dict.fromkeys([*record["changedBlocks"], *next_paths]))
        record["status"] = "updating"
        record["previousTargetParamSet"] = previous_target
        record["targetParamSet"] = target
        record["targetHash"] = payload_hash(target)
        record["changedBlocks"] = restore_paths
        record["updatedAtUnix"] = int(time.time())
        record.pop("error", None)
        self.journal.write(record)

        try:
            if write_paths:
                self.transport.write_current_patch(target, write_paths)
            verified = self.transport.read_current_patch()
            if not blocks_match(verified, target, list(target)):
                raise TransactionError("complete Preview update read-back verification failed")
        except Exception as exc:
            record["status"] = "recovery_pending"
            record["error"] = str(exc)
            self.journal.write(record)
            self._attempt_restore(record)
            raise TransactionError(
                f"preview update failed and recovery was attempted: {exc}"
            ) from exc

        record["status"] = "active"
        record["changedBlocks"] = next_paths
        record.pop("previousTargetParamSet", None)
        self.journal.write(record)
        return self._result(record)

    def apply(self, transaction_id: str) -> PreviewResult:
        """Accept preview as app working state; still does not persist to amp memory."""
        record = self._active_record(transaction_id)
        current = self.transport.read_current_patch()
        if not blocks_match(
            current, record["targetParamSet"], list(record["targetParamSet"])
        ):
            record["status"] = "conflict"
            record["error"] = "amp state changed after the preview was verified"
            self.journal.write(record)
            raise TransactionError(
                "apply conflict; refresh rather than accepting independently changed state"
            )
        record["status"] = "applied"
        record["appliedAtUnix"] = int(time.time())
        self.journal.write(record)
        result = self._result(record)
        self.journal.clear()
        return result

    def cancel(self, transaction_id: str) -> PreviewResult:
        record = self._active_record(transaction_id)
        self._safe_restore(record)
        result = self._result(record)
        self.journal.clear()
        return result

    def recover(self, *, device_identity: str, schema_sha256: str) -> PreviewResult | None:
        record = self.journal.load()
        if record is None:
            return None
        if record.get("deviceIdentity") != device_identity:
            raise TransactionError("recovery journal belongs to a different device")
        if record.get("schemaSha256") != schema_sha256:
            raise TransactionError("recovery journal uses a different protocol schema")

        status = record.get("status")
        if status in self._TERMINAL_STATUSES:
            # A crash can occur after the terminal record is made durable but
            # before it is removed.  Cleanup must never turn a completed Apply
            # into an unintended restore of the previous amp sound.
            result = self._result(record)
            self.transport.close_editor_session()
            self.journal.clear()
            return result
        if status not in self._UNFINISHED_STATUSES:
            raise TransactionError(f"preview recovery journal has invalid status: {status}")

        self._safe_restore(record)
        result = self._result(record)
        self.journal.clear()
        return result

    def _safe_restore(self, record: dict[str, Any]) -> None:
        paths = record["changedBlocks"]
        current = self.transport.read_current_patch()
        if blocks_match(current, record["baseParamSet"], paths):
            record["status"] = "recovered"
            record["recoveredAtUnix"] = int(time.time())
            record.pop("error", None)
            self.journal.write(record)
            self.transport.close_editor_session()
            return
        previous = record.get("previousTargetParamSet")
        if (
            record.get("status") in {"updating", "recovery_pending"}
            and isinstance(previous, dict)
            and all(
                tuple(current.get(path, [])) in {
                    tuple(record["baseParamSet"].get(path, [])),
                    tuple(previous.get(path, [])),
                    tuple(record["targetParamSet"].get(path, [])),
                }
                for path in paths
            )
        ):
            self._attempt_restore(record)
            return
        if blocks_match(current, record["targetParamSet"], paths):
            self._attempt_restore(record)
            return

        record["status"] = "conflict"
        record["error"] = "amp state matches neither preview base nor target"
        self.journal.write(record)
        self.transport.close_editor_session()
        raise TransactionError(
            "recovery conflict; refusing to overwrite independently changed amp state"
        )

    def _attempt_restore(self, record: dict[str, Any]) -> None:
        paths = record["changedBlocks"]
        try:
            self.transport.write_current_patch(record["baseParamSet"], paths)
            verified = self.transport.read_current_patch()
            if not blocks_match(verified, record["baseParamSet"], paths):
                raise TransactionError("recovery read-back verification failed")
            record["status"] = "recovered"
            record["recoveredAtUnix"] = int(time.time())
            record.pop("error", None)
            self.journal.write(record)
        except Exception as exc:
            record["status"] = "recovery_pending"
            record["error"] = str(exc)
            self.journal.write(record)
            raise
        finally:
            self.transport.close_editor_session()

    def _active_record(self, transaction_id: str) -> dict[str, Any]:
        record = self.journal.load()
        if record is None or record.get("transactionId") != transaction_id:
            raise TransactionError("preview transaction was not found")
        if record.get("status") != "active":
            raise TransactionError(f"preview is not active: {record.get('status')}")
        return record

    @staticmethod
    def _result(record: dict[str, Any]) -> PreviewResult:
        return PreviewResult(
            record["transactionId"], record["status"],
            record["changedBlocks"], record["baseHash"], record["targetHash"]
        )


class OfflineTransport:
    """Default service transport: cannot communicate with hardware."""

    def read_current_patch(self) -> dict[str, list[str]]:
        raise TransactionError("no MIDI device transport is configured")

    def read_system_settings(self) -> dict[str, list[str]]:
        raise TransactionError("no MIDI device transport is configured")

    def write_current_patch(
        self, param_set: dict[str, list[str]], changed_blocks: list[str]
    ) -> None:
        del param_set, changed_blocks
        raise TransactionError("device writes are disabled")

    def close_editor_session(self) -> None:
        return


class MockTransport:
    """In-memory transport for offline state-machine tests only."""

    def __init__(
        self,
        param_set: dict[str, list[str]],
        system_param_set: dict[str, list[str]] | None = None,
    ):
        self.param_set = copy.deepcopy(param_set)
        self.system_param_set = copy.deepcopy(system_param_set or {})
        self.closed = False

    def read_current_patch(self) -> dict[str, list[str]]:
        return copy.deepcopy(self.param_set)

    def read_system_settings(self) -> dict[str, list[str]]:
        return copy.deepcopy(self.system_param_set)

    def write_current_patch(
        self, param_set: dict[str, list[str]], changed_blocks: list[str]
    ) -> None:
        for path in changed_blocks:
            self.param_set[path] = list(param_set[path])

    def close_editor_session(self) -> None:
        self.closed = True
