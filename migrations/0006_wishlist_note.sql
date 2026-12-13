-- Migration number: 0006 	 2026-12-13T02:02:12.116Z

ALTER TABLE participants
    ADD COLUMN wishlist_note TEXT
        CHECK (length(wishlist_note) <= 500);
