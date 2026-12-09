-- Migration number: 0003 	 2026-12-09T11:34:47.006Z
CREATE TABLE wishes (
    id INTEGER PRIMARY KEY,
    participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    description TEXT NOT NULL CHECK ( length(trim(description)) > 0 ),
    link TEXT,
    comment TEXT
);