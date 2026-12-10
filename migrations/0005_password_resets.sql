-- Migration number: 0005 	 2026-12-09T23:19:46.355Z

CREATE TABLE password_resets (
    token_digest TEXT PRIMARY KEY NOT NULL,
    participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    issued_at INTEGER NOT NULL,
    used INTEGER NOT NULL DEFAULT 0 CHECK (used IN (0, 1))
);

CREATE INDEX password_resets_by_participant ON password_resets(participant_id, issued_at);
CREATE INDEX password_resets_by_time ON password_resets(issued_at);

CREATE TRIGGER revoke_access_after_password_change
    AFTER UPDATE OF password_hash ON participants
    WHEN OLD.password_hash IS NOT NEW.password_hash
BEGIN
    DELETE FROM sessions WHERE participant_id = NEW.id;
    UPDATE password_resets SET used = 1 WHERE participant_id = NEW.id AND used = 0;
END;
