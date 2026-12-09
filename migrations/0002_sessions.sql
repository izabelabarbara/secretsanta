CREATE TABLE sessions (
    token_digest TEXT PRIMARY KEY NOT NULL,
    participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
);

CREATE INDEX sessions_participant_id_idx ON sessions (participant_id);