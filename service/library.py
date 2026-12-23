"""Local-only tone library indexing.

Tone files remain the source of truth. The index is derived, disposable, and
safe to rebuild; it never becomes a second copy of tone parameters.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
import tempfile
import threading
from datetime import UTC, datetime
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import preset_tool  # noqa: E402


INDEX_FORMAT = "katana-gen3-local-library-index"
INDEX_VERSION = 1
MAX_TONE_FILE_BYTES = 4 * 1024 * 1024


class LibraryError(ValueError):
    """The local library root or generated index is invalid."""


def canonical_hash(value: Any) -> str:
    payload = json.dumps(
        value, ensure_ascii=True, separators=(",", ":"), sort_keys=True
    ).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


class LocalToneLibrary:
    def __init__(
        self,
        root: Path,
        index_path: Path,
        schema: dict[str, Any],
        schema_path: Path,
    ) -> None:
        self.root = root.expanduser().resolve()
        self.index_path = index_path.expanduser().resolve()
        if self.index_path.name.endswith(".tone.json"):
            raise LibraryError("the derived library index cannot be a .tone.json file")
        if self.index_path.exists() and self.index_path.is_symlink():
            raise LibraryError("the derived library index cannot be a symbolic link")
        self.schema = schema
        self.schema_path = schema_path
        self.schema_sha256 = hashlib.sha256(schema_path.read_bytes()).hexdigest()
        self._lock = threading.RLock()

    def current(self) -> dict[str, Any]:
        with self._lock:
            if not self.index_path.exists():
                return self.scan()
            try:
                value = json.loads(self.index_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                return self.scan()
            if (
                not isinstance(value, dict)
                or value.get("format") != INDEX_FORMAT
                or value.get("formatVersion") != INDEX_VERSION
                or value.get("libraryRoot") != str(self.root)
                or value.get("schemaSha256") != self.schema_sha256
            ):
                return self.scan()
            return value

    def scan(self) -> dict[str, Any]:
        with self._lock:
            if not self.root.exists():
                raise LibraryError(f"local library root does not exist: {self.root}")
            if not self.root.is_dir():
                raise LibraryError(f"local library root is not a directory: {self.root}")

            candidates = [
                path
                for path in sorted(self.root.rglob("*.tone.json"))
                if path.resolve() != self.index_path
            ]
            entries = [self._index_file(path) for path in candidates]
            valid_entries = [entry for entry in entries if entry["valid"]]
            sound_counts: dict[str, int] = {}
            for entry in valid_entries:
                sound_hash = entry["soundHash"]
                sound_counts[sound_hash] = sound_counts.get(sound_hash, 0) + 1
            for entry in valid_entries:
                entry["duplicateSound"] = sound_counts[entry["soundHash"]] > 1

            entries.sort(
                key=lambda entry: (
                    not entry["valid"],
                    str(entry.get("toneName", "")).casefold(),
                    entry["relativePath"].casefold(),
                )
            )
            index = {
                "format": INDEX_FORMAT,
                "formatVersion": INDEX_VERSION,
                "libraryRoot": str(self.root),
                "schemaSha256": self.schema_sha256,
                "generatedAtUtc": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
                "summary": {
                    "files": len(entries),
                    "valid": len(valid_entries),
                    "invalid": len(entries) - len(valid_entries),
                    "uniqueSounds": len(sound_counts),
                    "duplicateSoundFiles": sum(
                        count for count in sound_counts.values() if count > 1
                    ),
                },
                "entries": entries,
            }
            self._write_atomic(index)
            return index

    def _index_file(self, path: Path) -> dict[str, Any]:
        relative = path.relative_to(self.root).as_posix()
        entry: dict[str, Any] = {
            "entryId": hashlib.sha256(relative.encode("utf-8")).hexdigest()[:24],
            "relativePath": relative,
            "valid": False,
        }
        try:
            resolved = path.resolve(strict=True)
            resolved.relative_to(self.root)
            if path.is_symlink():
                raise LibraryError("symbolic-link tone files are not indexed")
            stat = path.stat()
            if stat.st_size > MAX_TONE_FILE_BYTES:
                raise LibraryError("tone file exceeds the 4 MiB library limit")
            document = preset_tool.load_json(path)
            param_set, block_set = preset_tool.document_param_set(
                document, self.schema, self.schema_path
            )
            if block_set != "preset_block_set" or document.get("format") != "katana-gen3-tone":
                raise LibraryError("file is not an editable Katana tone document")
            entry.update({
                "valid": True,
                "toneName": document["toneName"],
                "description": document.get("description", ""),
                "tags": document.get("tags", []),
                "modifiedAtUnixNs": str(stat.st_mtime_ns),
                "modifiedAtUtc": datetime.fromtimestamp(
                    stat.st_mtime, UTC
                ).isoformat().replace("+00:00", "Z"),
                "sizeBytes": stat.st_size,
                "documentHash": canonical_hash(document),
                "toneDataHash": canonical_hash(param_set),
                "soundHash": canonical_hash({
                    block: data for block, data in param_set.items()
                    if block != "PATCH%COM"
                }),
                "provenance": document.get("provenance", {}),
            })
        except Exception as exc:
            entry["error"] = str(exc)
        return entry

    def _write_atomic(self, value: dict[str, Any]) -> None:
        self.index_path.parent.mkdir(parents=True, exist_ok=True)
        temporary_path: Path | None = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=self.index_path.parent,
                prefix=f".{self.index_path.name}.",
                suffix=".tmp",
                delete=False,
            ) as stream:
                temporary_path = Path(stream.name)
                json.dump(value, stream, indent=2, ensure_ascii=True)
                stream.write("\n")
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary_path, self.index_path)
        finally:
            if temporary_path is not None and temporary_path.exists():
                temporary_path.unlink()
