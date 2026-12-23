"""Durable local Master Tone identities, revisions, Drafts, and Reference.

The portable v1 ``.tone.json`` document remains the exact revision payload.
SQLite owns local relationships and the one mutable crash-recovery Draft. This
module deliberately has no HTTP or device-transport concerns.
"""

from __future__ import annotations

import copy
import hashlib
import json
import os
import re
import sqlite3
import sys
import tempfile
import threading
import unicodedata
import uuid
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Iterator


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import preset_tool  # noqa: E402


LATEST_DATABASE_VERSION = 1
MIGRATIONS = Path(__file__).resolve().parent / "migrations"
MAX_TONE_FILE_BYTES = 4 * 1024 * 1024


class MasterToneLibraryError(ValueError):
    """The durable library operation could not be completed safely."""

    def __init__(self, message: str, *, code: str = "library_error") -> None:
        super().__init__(message)
        self.code = code


class LibraryNotFoundError(MasterToneLibraryError):
    def __init__(self, message: str) -> None:
        super().__init__(message, code="not_found")


class LibraryVersionConflict(MasterToneLibraryError):
    def __init__(self, current_version: int) -> None:
        super().__init__(
            f"draft version conflict; current version is {current_version}",
            code="version_conflict",
        )
        self.current_version = current_version


def canonical_hash(value: Any) -> str:
    payload = json.dumps(
        value, ensure_ascii=True, separators=(",", ":"), sort_keys=True
    ).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex}"


def _slug(value: str) -> str:
    ascii_value = unicodedata.normalize("NFKD", value).encode(
        "ascii", "ignore"
    ).decode("ascii")
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_value.casefold()).strip("-")
    return slug[:48] or "untitled-tone"


class MasterToneLibrary:
    """SQLite-backed local library with immutable managed revision files."""

    def __init__(
        self,
        root: Path,
        schema: dict[str, Any],
        schema_path: Path,
        *,
        database_path: Path | None = None,
    ) -> None:
        self.root = root.expanduser().resolve()
        self.schema = schema
        self.schema_path = schema_path
        self.metadata_dir = self.root / ".katana"
        requested_database_path = (
            database_path.expanduser()
            if database_path is not None
            else self.metadata_dir / "library.sqlite3"
        )
        if requested_database_path.is_symlink():
            raise MasterToneLibraryError(
                "the library database cannot be a symbolic link",
                code="unsafe_library_path",
            )
        self.database_path = requested_database_path.resolve()
        self.tones_dir = self.root / "tones"
        self._lock = threading.RLock()

        self.root.mkdir(parents=True, exist_ok=True)
        if not self.root.is_dir():
            raise MasterToneLibraryError(
                f"library root is not a directory: {self.root}",
                code="invalid_library_root",
            )
        if self.metadata_dir.exists() and self.metadata_dir.is_symlink():
            raise MasterToneLibraryError(
                "the .katana metadata directory cannot be a symbolic link",
                code="unsafe_library_path",
            )
        self.metadata_dir.mkdir(parents=True, exist_ok=True)
        try:
            self.database_path.relative_to(self.metadata_dir.resolve())
        except ValueError as exc:
            raise MasterToneLibraryError(
                "the library database must remain inside the .katana directory",
                code="unsafe_library_path",
            ) from exc
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        self._initialize_database()

    @property
    def database_version(self) -> int:
        with self._connection() as connection:
            return int(connection.execute("PRAGMA user_version").fetchone()[0])

    def import_v1(
        self,
        document: dict[str, Any],
        *,
        master_name: str | None = None,
    ) -> dict[str, Any]:
        """Promote a v1 document into a new Master Tone without mutating it."""

        candidate, document_hash, state_hash = self._validated_v1(document)
        name = self._master_name(master_name, candidate)
        tone_id = _new_id("tone")
        revision_id = _new_id("rev")
        draft_id = _new_id("draft")
        timestamp = utc_now()
        relative_path = self._revision_relative_path(name, 1, revision_id)

        with self._lock, self._file_write_transaction() as (
            connection,
            created_files,
        ):
            created_files.append(
                self._write_new_revision(relative_path, candidate)
            )
            connection.execute(
                """
                INSERT INTO master_tones(
                    tone_id, name, created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?)
                """,
                (tone_id, name, timestamp, timestamp),
            )
            connection.execute(
                """
                INSERT INTO revisions(
                    revision_id, tone_id, ordinal, parent_revision_id,
                    relation_kind, variant_label, name,
                    change_summary_json, relative_path, document_hash,
                    state_hash, created_at_utc
                ) VALUES (?, ?, 1, NULL, 'root', NULL, ?, '{}', ?, ?, ?, ?)
                """,
                (
                    revision_id,
                    tone_id,
                    "Imported tone",
                    relative_path,
                    document_hash,
                    state_hash,
                    timestamp,
                ),
            )
            connection.execute(
                """
                INSERT INTO drafts(
                    tone_id, draft_id, base_revision_id, document_json,
                    document_hash, edit_version, created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, 0, ?, ?)
                """,
                (
                    tone_id,
                    draft_id,
                    revision_id,
                    self._document_json(candidate),
                    document_hash,
                    timestamp,
                    timestamp,
                ),
            )
            connection.execute(
                """
                INSERT INTO tone_references(tone_id, revision_id, updated_at_utc)
                VALUES (?, ?, ?)
                """,
                (tone_id, revision_id, timestamp),
            )

        return self.get_tone(tone_id)

    def list_tones(self) -> list[dict[str, Any]]:
        with self._connection() as connection:
            rows = connection.execute(
                """
                SELECT
                    tone.tone_id,
                    tone.name,
                    tone.created_at_utc,
                    tone.updated_at_utc,
                    reference.revision_id AS reference_revision_id,
                    COUNT(revision.revision_id) AS revision_count
                FROM master_tones AS tone
                LEFT JOIN tone_references AS reference
                    ON reference.tone_id = tone.tone_id
                LEFT JOIN revisions AS revision
                    ON revision.tone_id = tone.tone_id
                GROUP BY tone.tone_id
                ORDER BY tone.name COLLATE NOCASE, tone.tone_id
                """
            ).fetchall()
        return [self._tone_summary(row) for row in rows]

    def get_tone(self, tone_id: str) -> dict[str, Any]:
        with self._connection() as connection:
            tone = connection.execute(
                """
                SELECT
                    tone.tone_id,
                    tone.name,
                    tone.created_at_utc,
                    tone.updated_at_utc,
                    reference.revision_id AS reference_revision_id
                FROM master_tones AS tone
                LEFT JOIN tone_references AS reference
                    ON reference.tone_id = tone.tone_id
                WHERE tone.tone_id = ?
                """,
                (tone_id,),
            ).fetchone()
            if tone is None:
                raise LibraryNotFoundError(f"Master Tone does not exist: {tone_id}")
            revisions = connection.execute(
                """
                SELECT * FROM revisions
                WHERE tone_id = ?
                ORDER BY ordinal
                """,
                (tone_id,),
            ).fetchall()
            draft = connection.execute(
                "SELECT * FROM drafts WHERE tone_id = ?", (tone_id,)
            ).fetchone()
        return {
            "toneId": tone["tone_id"],
            "name": tone["name"],
            "createdAtUtc": tone["created_at_utc"],
            "updatedAtUtc": tone["updated_at_utc"],
            "referenceRevisionId": tone["reference_revision_id"],
            "revisions": [self._revision_value(row) for row in revisions],
            "draft": self._draft_value(draft) if draft is not None else None,
        }

    def load_draft(
        self,
        *,
        tone_id: str | None = None,
        draft_id: str | None = None,
    ) -> dict[str, Any]:
        if (tone_id is None) == (draft_id is None):
            raise MasterToneLibraryError(
                "load_draft requires exactly one of tone_id or draft_id",
                code="invalid_request",
            )
        column, value = (
            ("tone_id", tone_id) if tone_id is not None else ("draft_id", draft_id)
        )
        with self._connection() as connection:
            row = connection.execute(
                f"SELECT * FROM drafts WHERE {column} = ?", (value,)
            ).fetchone()
        if row is None:
            raise LibraryNotFoundError(f"Draft does not exist: {value}")
        return self._draft_value(row)

    def save_draft(
        self,
        *,
        draft_id: str,
        expected_version: int,
        document: dict[str, Any],
    ) -> dict[str, Any]:
        """Durably replace the one Draft after an optimistic-version check."""

        self._require_version_number(expected_version)
        candidate, document_hash, _ = self._validated_v1(document)
        timestamp = utc_now()
        with self._lock, self._write_transaction() as connection:
            row = connection.execute(
                "SELECT * FROM drafts WHERE draft_id = ?", (draft_id,)
            ).fetchone()
            if row is None:
                raise LibraryNotFoundError(f"Draft does not exist: {draft_id}")
            self._require_expected_version(row, expected_version)
            if row["document_hash"] == document_hash:
                result = self._draft_value(row)
                result["changed"] = False
                return result
            next_version = expected_version + 1
            connection.execute(
                """
                UPDATE drafts
                SET document_json = ?, document_hash = ?, edit_version = ?,
                    updated_at_utc = ?
                WHERE draft_id = ?
                """,
                (
                    self._document_json(candidate),
                    document_hash,
                    next_version,
                    timestamp,
                    draft_id,
                ),
            )
            updated = connection.execute(
                "SELECT * FROM drafts WHERE draft_id = ?", (draft_id,)
            ).fetchone()
        assert updated is not None
        result = self._draft_value(updated)
        result["changed"] = True
        return result

    def save_revision(
        self,
        *,
        draft_id: str,
        expected_version: int,
        name: str | None = None,
        make_reference: bool = False,
    ) -> dict[str, Any]:
        """Save the complete Draft as an immutable sequential revision.

        A matching sound state within the same Master Tone reuses the existing
        revision instead of manufacturing another history entry.
        """

        self._require_version_number(expected_version)
        revision_name = self._optional_name(name, "revision name")
        timestamp = utc_now()

        with self._lock, self._file_write_transaction() as (
            connection,
            created_files,
        ):
            draft = connection.execute(
                "SELECT * FROM drafts WHERE draft_id = ?", (draft_id,)
            ).fetchone()
            if draft is None:
                raise LibraryNotFoundError(f"Draft does not exist: {draft_id}")
            self._require_expected_version(draft, expected_version)
            document = json.loads(draft["document_json"])
            candidate, document_hash, state_hash = self._validated_v1(document)
            exact_revision = connection.execute(
                """
                SELECT * FROM revisions
                WHERE tone_id = ? AND document_hash = ?
                """,
                (draft["tone_id"], document_hash),
            ).fetchone()
            same_sound_revision = connection.execute(
                """
                SELECT * FROM revisions
                WHERE tone_id = ? AND state_hash = ?
                """,
                (draft["tone_id"], state_hash),
            ).fetchone()

            if exact_revision is not None:
                revision = exact_revision
                created = False
                deduplicated = True
                save_disposition = "exact-revision-reused"
            elif same_sound_revision is not None:
                reference = connection.execute(
                    "SELECT revision_id FROM tone_references WHERE tone_id = ?",
                    (draft["tone_id"],),
                ).fetchone()
                return {
                    "created": False,
                    "deduplicated": False,
                    "sameSoundDifferentDocument": True,
                    "saveDisposition": "same-sound-different-document",
                    "revision": self._revision_value(same_sound_revision),
                    "draft": self._draft_value(draft),
                    "referenceRevisionId": (
                        None if reference is None else reference["revision_id"]
                    ),
                }
            else:
                ordinal = int(
                    connection.execute(
                        "SELECT COALESCE(MAX(ordinal), 0) + 1 FROM revisions WHERE tone_id = ?",
                        (draft["tone_id"],),
                    ).fetchone()[0]
                )
                parent_revision_id = draft["base_revision_id"]
                if parent_revision_id is None:
                    raise MasterToneLibraryError(
                        "a sequential revision requires an exact base revision",
                        code="missing_base_revision",
                    )
                revision_id = _new_id("rev")
                tone_name = connection.execute(
                    "SELECT name FROM master_tones WHERE tone_id = ?",
                    (draft["tone_id"],),
                ).fetchone()[0]
                relative_path = self._revision_relative_path(
                    tone_name, ordinal, revision_id
                )
                created_files.append(
                    self._write_new_revision(relative_path, candidate)
                )
                connection.execute(
                    """
                    INSERT INTO revisions(
                        revision_id, tone_id, ordinal, parent_revision_id,
                        relation_kind, variant_label, name,
                        change_summary_json, relative_path, document_hash,
                        state_hash, created_at_utc
                    ) VALUES (?, ?, ?, ?, 'revision', NULL, ?, '{}', ?, ?, ?, ?)
                    """,
                    (
                        revision_id,
                        draft["tone_id"],
                        ordinal,
                        parent_revision_id,
                        revision_name,
                        relative_path,
                        document_hash,
                        state_hash,
                        timestamp,
                    ),
                )
                revision = connection.execute(
                    "SELECT * FROM revisions WHERE revision_id = ?",
                    (revision_id,),
                ).fetchone()
                assert revision is not None
                created = True
                deduplicated = False
                save_disposition = "new-revision"

            next_version = expected_version + 1
            connection.execute(
                """
                UPDATE drafts
                SET base_revision_id = ?, edit_version = ?, updated_at_utc = ?
                WHERE draft_id = ?
                """,
                (revision["revision_id"], next_version, timestamp, draft_id),
            )
            connection.execute(
                """
                UPDATE master_tones SET updated_at_utc = ? WHERE tone_id = ?
                """,
                (timestamp, draft["tone_id"]),
            )
            if make_reference:
                self._upsert_reference(
                    connection,
                    draft["tone_id"],
                    revision["revision_id"],
                    timestamp,
                )
            updated_draft = connection.execute(
                "SELECT * FROM drafts WHERE draft_id = ?", (draft_id,)
            ).fetchone()

        assert updated_draft is not None
        return {
            "created": created,
            "deduplicated": deduplicated,
            "sameSoundDifferentDocument": False,
            "saveDisposition": save_disposition,
            "revision": self._revision_value(revision),
            "draft": self._draft_value(updated_draft),
            "referenceRevisionId": (
                revision["revision_id"] if make_reference else self.get_reference(
                    draft["tone_id"]
                )
            ),
        }

    def save_variant(
        self,
        *,
        draft_id: str,
        expected_version: int,
        variant_label: str,
        name: str | None = None,
    ) -> dict[str, Any]:
        """Save the complete Draft as an immutable branch without moving its base.

        Variants belong to the same Master Tone and exact parent revision, but
        do not turn every A/B experiment into the main sequential Draft line.
        """

        self._require_version_number(expected_version)
        label = self._optional_name(variant_label, "variant label")
        if label is None:
            raise MasterToneLibraryError(
                "variant label must be a non-empty string", code="invalid_name"
            )
        variant_name = self._optional_name(name, "variant name")
        timestamp = utc_now()

        with self._lock, self._file_write_transaction() as (
            connection,
            created_files,
        ):
            draft = connection.execute(
                "SELECT * FROM drafts WHERE draft_id = ?", (draft_id,)
            ).fetchone()
            if draft is None:
                raise LibraryNotFoundError(f"Draft does not exist: {draft_id}")
            self._require_expected_version(draft, expected_version)
            candidate, document_hash, state_hash = self._validated_v1(
                json.loads(draft["document_json"])
            )
            exact_revision = connection.execute(
                "SELECT * FROM revisions WHERE tone_id = ? AND document_hash = ?",
                (draft["tone_id"], document_hash),
            ).fetchone()
            same_sound_revision = connection.execute(
                "SELECT * FROM revisions WHERE tone_id = ? AND state_hash = ?",
                (draft["tone_id"], state_hash),
            ).fetchone()
            if exact_revision is not None:
                revision = exact_revision
                created = False
                deduplicated = True
                same_sound_different_document = False
                disposition = "exact-revision-reused"
            elif same_sound_revision is not None:
                revision = same_sound_revision
                created = False
                deduplicated = False
                same_sound_different_document = True
                disposition = "same-sound-different-document"
            else:
                parent_revision_id = draft["base_revision_id"]
                if parent_revision_id is None:
                    raise MasterToneLibraryError(
                        "a variant requires an exact base revision",
                        code="missing_base_revision",
                    )
                ordinal = int(
                    connection.execute(
                        "SELECT COALESCE(MAX(ordinal), 0) + 1 FROM revisions WHERE tone_id = ?",
                        (draft["tone_id"],),
                    ).fetchone()[0]
                )
                revision_id = _new_id("rev")
                tone_name = connection.execute(
                    "SELECT name FROM master_tones WHERE tone_id = ?",
                    (draft["tone_id"],),
                ).fetchone()[0]
                relative_path = self._revision_relative_path(
                    tone_name, ordinal, revision_id
                )
                created_files.append(self._write_new_revision(relative_path, candidate))
                connection.execute(
                    """
                    INSERT INTO revisions(
                        revision_id, tone_id, ordinal, parent_revision_id,
                        relation_kind, variant_label, name,
                        change_summary_json, relative_path, document_hash,
                        state_hash, created_at_utc
                    ) VALUES (?, ?, ?, ?, 'variant', ?, ?, '{}', ?, ?, ?, ?)
                    """,
                    (
                        revision_id,
                        draft["tone_id"],
                        ordinal,
                        parent_revision_id,
                        label,
                        variant_name,
                        relative_path,
                        document_hash,
                        state_hash,
                        timestamp,
                    ),
                )
                connection.execute(
                    "UPDATE master_tones SET updated_at_utc = ? WHERE tone_id = ?",
                    (timestamp, draft["tone_id"]),
                )
                revision = connection.execute(
                    "SELECT * FROM revisions WHERE revision_id = ?", (revision_id,)
                ).fetchone()
                assert revision is not None
                created = True
                deduplicated = False
                same_sound_different_document = False
                disposition = "new-variant"

        return {
            "created": created,
            "deduplicated": deduplicated,
            "sameSoundDifferentDocument": same_sound_different_document,
            "saveDisposition": disposition,
            "revision": self._revision_value(revision),
            "draft": self._draft_value(draft),
            "referenceRevisionId": self.get_reference(draft["tone_id"]),
        }

    def set_reference(self, tone_id: str, revision_id: str) -> dict[str, Any]:
        timestamp = utc_now()
        with self._lock, self._write_transaction() as connection:
            revision = connection.execute(
                """
                SELECT revision_id FROM revisions
                WHERE tone_id = ? AND revision_id = ?
                """,
                (tone_id, revision_id),
            ).fetchone()
            if revision is None:
                raise LibraryNotFoundError(
                    f"Revision {revision_id} does not belong to Master Tone {tone_id}"
                )
            self._upsert_reference(connection, tone_id, revision_id, timestamp)
            connection.execute(
                "UPDATE master_tones SET updated_at_utc = ? WHERE tone_id = ?",
                (timestamp, tone_id),
            )
        return {"toneId": tone_id, "revisionId": revision_id}

    def get_reference(self, tone_id: str) -> str | None:
        with self._connection() as connection:
            tone = connection.execute(
                "SELECT tone_id FROM master_tones WHERE tone_id = ?", (tone_id,)
            ).fetchone()
            if tone is None:
                raise LibraryNotFoundError(f"Master Tone does not exist: {tone_id}")
            reference = connection.execute(
                "SELECT revision_id FROM tone_references WHERE tone_id = ?",
                (tone_id,),
            ).fetchone()
        return None if reference is None else str(reference["revision_id"])

    def revision_path(self, revision_id: str) -> Path:
        with self._connection() as connection:
            row = connection.execute(
                "SELECT relative_path FROM revisions WHERE revision_id = ?",
                (revision_id,),
            ).fetchone()
        if row is None:
            raise LibraryNotFoundError(f"Revision does not exist: {revision_id}")
        return self._absolute_library_path(row["relative_path"])

    def load_revision(self, revision_id: str) -> dict[str, Any]:
        """Load and verify one managed immutable revision, failing closed."""

        with self._connection() as connection:
            row = connection.execute(
                "SELECT relative_path, document_hash FROM revisions WHERE revision_id = ?",
                (revision_id,),
            ).fetchone()
        if row is None:
            raise LibraryNotFoundError(f"Revision does not exist: {revision_id}")
        path = self._absolute_library_path(row["relative_path"])
        if not path.is_file():
            raise MasterToneLibraryError(
                f"managed revision file is missing: {row['relative_path']}",
                code="revision_integrity_error",
            )
        if path.stat().st_size > MAX_TONE_FILE_BYTES:
            raise MasterToneLibraryError(
                "managed revision file exceeds the library limit",
                code="revision_integrity_error",
            )
        try:
            value = json.loads(path.read_text(encoding="utf-8"))
            candidate, document_hash, _ = self._validated_v1(value)
        except (OSError, UnicodeError, json.JSONDecodeError, MasterToneLibraryError) as exc:
            raise MasterToneLibraryError(
                f"managed revision file is invalid: {row['relative_path']}",
                code="revision_integrity_error",
            ) from exc
        if document_hash != row["document_hash"]:
            raise MasterToneLibraryError(
                f"managed revision file hash mismatch: {row['relative_path']}",
                code="revision_integrity_error",
            )
        return candidate

    def _initialize_database(self) -> None:
        with self._lock, self._connection() as connection:
            current = int(connection.execute("PRAGMA user_version").fetchone()[0])
            if current > LATEST_DATABASE_VERSION:
                raise MasterToneLibraryError(
                    f"library database version {current} is newer than supported "
                    f"version {LATEST_DATABASE_VERSION}",
                    code="unsupported_database_version",
                )
            for version in range(current + 1, LATEST_DATABASE_VERSION + 1):
                matches = sorted(MIGRATIONS.glob(f"{version:03d}_*.sql"))
                if len(matches) != 1:
                    raise MasterToneLibraryError(
                        f"expected exactly one migration for database version {version}",
                        code="migration_missing",
                    )
                connection.executescript(matches[0].read_text(encoding="utf-8"))
                applied = int(
                    connection.execute("PRAGMA user_version").fetchone()[0]
                )
                if applied != version:
                    raise MasterToneLibraryError(
                        f"migration {matches[0].name} did not set database version {version}",
                        code="migration_failed",
                    )

    @contextmanager
    def _connection(self) -> Iterator[sqlite3.Connection]:
        connection = sqlite3.connect(
            self.database_path,
            timeout=5.0,
            isolation_level=None,
        )
        connection.row_factory = sqlite3.Row
        try:
            connection.execute("PRAGMA foreign_keys = ON")
            connection.execute("PRAGMA journal_mode = WAL")
            connection.execute("PRAGMA synchronous = FULL")
            connection.execute("PRAGMA busy_timeout = 5000")
            yield connection
        finally:
            connection.close()

    @contextmanager
    def _write_transaction(self) -> Iterator[sqlite3.Connection]:
        with self._connection() as connection:
            connection.execute("BEGIN IMMEDIATE")
            try:
                yield connection
            except Exception:
                connection.rollback()
                raise
            else:
                connection.commit()

    @contextmanager
    def _file_write_transaction(
        self,
    ) -> Iterator[tuple[sqlite3.Connection, list[Path]]]:
        created_files: list[Path] = []
        try:
            with self._write_transaction() as connection:
                yield connection, created_files
        except Exception:
            # A random, never-reused revision path can be removed safely when
            # its database transaction fails. Process-death reconciliation is
            # deliberately left to the later operation-journal slice.
            for path in reversed(created_files):
                if path.exists():
                    try:
                        path.unlink()
                    except OSError:
                        # Startup reconciliation owns any orphan that cannot be
                        # removed here; preserve the original transaction error.
                        pass
            raise

    def _validated_v1(
        self, document: dict[str, Any]
    ) -> tuple[dict[str, Any], str, str]:
        if not isinstance(document, dict):
            raise MasterToneLibraryError(
                "tone document must be an object", code="invalid_tone_document"
            )
        candidate = copy.deepcopy(document)
        if (
            candidate.get("format") != "katana-gen3-tone"
            or candidate.get("formatVersion") != 1
        ):
            raise MasterToneLibraryError(
                "the Master Tone library currently imports v1 .tone.json documents only",
                code="unsupported_tone_version",
            )
        try:
            param_set, block_set = preset_tool.document_param_set(
                candidate, self.schema, self.schema_path
            )
        except Exception as exc:
            raise MasterToneLibraryError(
                f"tone document is invalid: {exc}", code="invalid_tone_document"
            ) from exc
        if block_set != "preset_block_set":
            raise MasterToneLibraryError(
                "document is not an editable Katana tone",
                code="invalid_tone_document",
            )
        document_hash = canonical_hash(candidate)
        formatted_size = len(
            (json.dumps(candidate, indent=2, ensure_ascii=True) + "\n").encode(
                "utf-8"
            )
        )
        if formatted_size > MAX_TONE_FILE_BYTES:
            raise MasterToneLibraryError(
                "tone document exceeds the 4 MiB library limit",
                code="tone_file_too_large",
            )
        sound_state = {
            block: data
            for block, data in param_set.items()
            if block != preset_tool.NAME_BLOCK
        }
        return candidate, document_hash, canonical_hash(sound_state)

    def _write_new_revision(
        self, relative_path: str, document: dict[str, Any]
    ) -> Path:
        destination = self._absolute_library_path(relative_path)
        parent_existed = destination.parent.exists()
        destination.parent.mkdir(parents=True, exist_ok=True)
        if not parent_existed:
            self._fsync_directory(destination.parent.parent)
        if destination.exists():
            raise MasterToneLibraryError(
                f"managed revision path already exists: {relative_path}",
                code="revision_path_conflict",
            )
        temporary_path: Path | None = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=destination.parent,
                prefix=f".{destination.name}.",
                suffix=".tmp",
                delete=False,
            ) as stream:
                temporary_path = Path(stream.name)
                json.dump(document, stream, indent=2, ensure_ascii=True)
                stream.write("\n")
                stream.flush()
                os.fsync(stream.fileno())
            if temporary_path.stat().st_size > MAX_TONE_FILE_BYTES:
                raise MasterToneLibraryError(
                    "managed tone file exceeds the 4 MiB library limit",
                    code="tone_file_too_large",
                )
            os.replace(temporary_path, destination)
            temporary_path = None
            self._fsync_directory(destination.parent)
            return destination
        finally:
            if temporary_path is not None and temporary_path.exists():
                temporary_path.unlink()

    def _absolute_library_path(self, relative_path: str) -> Path:
        if not isinstance(relative_path, str):
            raise MasterToneLibraryError(
                "revision path must be a string", code="unsafe_library_path"
            )
        relative = Path(relative_path)
        if relative.is_absolute() or ".." in relative.parts:
            raise MasterToneLibraryError(
                f"revision path escapes the library root: {relative_path}",
                code="unsafe_library_path",
            )
        unresolved = self.root / relative
        if unresolved.is_symlink():
            raise MasterToneLibraryError(
                f"managed revision cannot be a symbolic link: {relative_path}",
                code="unsafe_library_path",
            )
        resolved = unresolved.resolve()
        try:
            resolved.relative_to(self.root)
        except ValueError as exc:
            raise MasterToneLibraryError(
                f"revision path escapes the library root: {relative_path}",
                code="unsafe_library_path",
            ) from exc
        return resolved

    @staticmethod
    def _fsync_directory(path: Path) -> None:
        """Persist directory-entry changes on platforms that support it."""

        if os.name == "nt":
            return
        descriptor = os.open(path, os.O_RDONLY)
        try:
            os.fsync(descriptor)
        finally:
            os.close(descriptor)

    @staticmethod
    def _document_json(document: dict[str, Any]) -> str:
        # Do not sort keys: preset_tool intentionally validates canonical block
        # order, and JSON round-tripping must preserve that order.
        return json.dumps(document, ensure_ascii=True, separators=(",", ":"))

    @staticmethod
    def _master_name(
        requested_name: str | None, document: dict[str, Any]
    ) -> str:
        if requested_name is not None:
            if not isinstance(requested_name, str) or not requested_name.strip():
                raise MasterToneLibraryError(
                    "Master Tone name must be a non-empty string",
                    code="invalid_name",
                )
            return requested_name.strip()
        tone_name = document.get("toneName")
        return tone_name.strip() if isinstance(tone_name, str) and tone_name.strip() else "Untitled Tone"

    @staticmethod
    def _optional_name(value: str | None, label: str) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise MasterToneLibraryError(
                f"{label} must be a string", code="invalid_name"
            )
        result = value.strip()
        if len(result) > 128:
            raise MasterToneLibraryError(
                f"{label} cannot exceed 128 characters", code="invalid_name"
            )
        return result or None

    @staticmethod
    def _require_version_number(value: int) -> None:
        if isinstance(value, bool) or not isinstance(value, int) or value < 0:
            raise MasterToneLibraryError(
                "expected_version must be a non-negative integer",
                code="invalid_request",
            )

    @staticmethod
    def _require_expected_version(row: sqlite3.Row, expected_version: int) -> None:
        current_version = int(row["edit_version"])
        if current_version != expected_version:
            raise LibraryVersionConflict(current_version)

    @staticmethod
    def _revision_relative_path(name: str, ordinal: int, revision_id: str) -> str:
        return (
            Path("tones")
            / f"{_slug(name)}--r{ordinal:03d}--{revision_id[-12:]}.tone.json"
        ).as_posix()

    @staticmethod
    def _upsert_reference(
        connection: sqlite3.Connection,
        tone_id: str,
        revision_id: str,
        timestamp: str,
    ) -> None:
        connection.execute(
            """
            INSERT INTO tone_references(tone_id, revision_id, updated_at_utc)
            VALUES (?, ?, ?)
            ON CONFLICT(tone_id) DO UPDATE SET
                revision_id = excluded.revision_id,
                updated_at_utc = excluded.updated_at_utc
            """,
            (tone_id, revision_id, timestamp),
        )

    @staticmethod
    def _tone_summary(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "toneId": row["tone_id"],
            "name": row["name"],
            "createdAtUtc": row["created_at_utc"],
            "updatedAtUtc": row["updated_at_utc"],
            "referenceRevisionId": row["reference_revision_id"],
            "revisionCount": int(row["revision_count"]),
        }

    @staticmethod
    def _revision_value(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "revisionId": row["revision_id"],
            "toneId": row["tone_id"],
            "ordinal": int(row["ordinal"]),
            "parentRevisionId": row["parent_revision_id"],
            "relationKind": row["relation_kind"],
            "variantLabel": row["variant_label"],
            "name": row["name"],
            "changeSummary": json.loads(row["change_summary_json"]),
            "relativePath": row["relative_path"],
            "documentHash": row["document_hash"],
            "stateHash": row["state_hash"],
            "createdAtUtc": row["created_at_utc"],
        }

    @staticmethod
    def _draft_value(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "toneId": row["tone_id"],
            "draftId": row["draft_id"],
            "baseRevisionId": row["base_revision_id"],
            "document": json.loads(row["document_json"]),
            "documentHash": row["document_hash"],
            "editVersion": int(row["edit_version"]),
            "createdAtUtc": row["created_at_utc"],
            "updatedAtUtc": row["updated_at_utc"],
            "persistence": "sqlite",
        }
