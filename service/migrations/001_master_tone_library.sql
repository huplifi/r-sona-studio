BEGIN IMMEDIATE;

CREATE TABLE master_tones (
    tone_id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    created_at_utc TEXT NOT NULL,
    updated_at_utc TEXT NOT NULL
);

CREATE TABLE revisions (
    revision_id TEXT PRIMARY KEY NOT NULL,
    tone_id TEXT NOT NULL,
    ordinal INTEGER NOT NULL CHECK (ordinal > 0),
    parent_revision_id TEXT,
    relation_kind TEXT NOT NULL
        CHECK (relation_kind IN ('root', 'revision', 'variant')),
    variant_label TEXT,
    name TEXT,
    change_summary_json TEXT NOT NULL DEFAULT '{}',
    relative_path TEXT NOT NULL UNIQUE,
    document_hash TEXT NOT NULL CHECK (length(document_hash) = 64),
    state_hash TEXT NOT NULL CHECK (length(state_hash) = 64),
    created_at_utc TEXT NOT NULL,
    FOREIGN KEY (tone_id) REFERENCES master_tones(tone_id) ON DELETE RESTRICT,
    FOREIGN KEY (tone_id, parent_revision_id)
        REFERENCES revisions(tone_id, revision_id) ON DELETE RESTRICT,
    UNIQUE (tone_id, ordinal),
    UNIQUE (tone_id, state_hash),
    UNIQUE (tone_id, revision_id),
    CHECK (
        (relation_kind = 'root' AND parent_revision_id IS NULL)
        OR
        (relation_kind IN ('revision', 'variant') AND parent_revision_id IS NOT NULL)
    ),
    CHECK (
        (relation_kind = 'variant' AND variant_label IS NOT NULL
            AND length(trim(variant_label)) > 0)
        OR
        (relation_kind != 'variant' AND variant_label IS NULL)
    )
);

CREATE TABLE drafts (
    tone_id TEXT PRIMARY KEY NOT NULL,
    draft_id TEXT NOT NULL UNIQUE,
    base_revision_id TEXT,
    document_json TEXT NOT NULL,
    document_hash TEXT NOT NULL CHECK (length(document_hash) = 64),
    edit_version INTEGER NOT NULL CHECK (edit_version >= 0),
    created_at_utc TEXT NOT NULL,
    updated_at_utc TEXT NOT NULL,
    FOREIGN KEY (tone_id) REFERENCES master_tones(tone_id) ON DELETE CASCADE,
    FOREIGN KEY (tone_id, base_revision_id)
        REFERENCES revisions(tone_id, revision_id) ON DELETE RESTRICT
);

CREATE TABLE tone_references (
    tone_id TEXT PRIMARY KEY NOT NULL,
    revision_id TEXT NOT NULL,
    updated_at_utc TEXT NOT NULL,
    FOREIGN KEY (tone_id) REFERENCES master_tones(tone_id) ON DELETE CASCADE,
    FOREIGN KEY (tone_id, revision_id)
        REFERENCES revisions(tone_id, revision_id) ON DELETE RESTRICT
);

CREATE TABLE collections (
    collection_id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    created_at_utc TEXT NOT NULL,
    updated_at_utc TEXT NOT NULL
);

CREATE TABLE collection_members (
    collection_id TEXT NOT NULL,
    tone_id TEXT NOT NULL,
    position INTEGER NOT NULL CHECK (position >= 0),
    added_at_utc TEXT NOT NULL,
    PRIMARY KEY (collection_id, tone_id),
    UNIQUE (collection_id, position),
    FOREIGN KEY (collection_id) REFERENCES collections(collection_id)
        ON DELETE CASCADE,
    FOREIGN KEY (tone_id) REFERENCES master_tones(tone_id)
        ON DELETE RESTRICT
);

CREATE TABLE setlists (
    setlist_id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    notes TEXT NOT NULL DEFAULT '',
    created_at_utc TEXT NOT NULL,
    updated_at_utc TEXT NOT NULL
);

CREATE TABLE setlist_items (
    item_id TEXT PRIMARY KEY NOT NULL,
    setlist_id TEXT NOT NULL,
    revision_id TEXT NOT NULL,
    position INTEGER NOT NULL CHECK (position >= 0),
    label_override TEXT,
    notes TEXT NOT NULL DEFAULT '',
    UNIQUE (setlist_id, position),
    FOREIGN KEY (setlist_id) REFERENCES setlists(setlist_id)
        ON DELETE CASCADE,
    FOREIGN KEY (revision_id) REFERENCES revisions(revision_id)
        ON DELETE RESTRICT
);

CREATE INDEX revisions_tone_created_idx
    ON revisions(tone_id, ordinal);
CREATE UNIQUE INDEX revisions_one_root_per_tone_idx
    ON revisions(tone_id) WHERE relation_kind = 'root';
CREATE INDEX setlist_items_revision_idx
    ON setlist_items(revision_id);

PRAGMA user_version = 1;
COMMIT;
