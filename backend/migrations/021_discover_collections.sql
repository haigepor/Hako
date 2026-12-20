ALTER TABLE discover_note_reactions ADD COLUMN preview jsonb;

CREATE INDEX discover_note_collections_by_user
    ON discover_note_reactions (user_id, created_at DESC, note_id DESC)
    WHERE kind = 'collect';
