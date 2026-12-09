CREATE TABLE participants (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    invite_digest TEXT UNIQUE,
    expires_at INTEGER,
    username TEXT COLLATE NOCASE UNIQUE,
    password_hash TEXT,
    CHECK (
        (
            invite_digest IS NOT NULL AND
            expires_at IS NOT NULL AND
            username IS NULL AND
            password_hash IS NULL
        )
        OR
        (
            invite_digest IS NULL AND
            expires_at IS NULL AND
            username IS NOT NULL AND
            password_hash IS NOT NULL
        )
    )
);
