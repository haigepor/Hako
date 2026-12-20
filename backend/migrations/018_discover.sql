CREATE TABLE discover_note_reactions (
	note_id text NOT NULL,
	user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
	kind text NOT NULL CHECK (kind IN ('like', 'collect')),
	created_at timestamptz NOT NULL DEFAULT now(),
	PRIMARY KEY (note_id, user_id, kind)
);
CREATE INDEX discover_note_reactions_count ON discover_note_reactions(note_id, kind);

CREATE TABLE discover_note_comments (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	note_id text NOT NULL,
	user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
	content varchar(300) NOT NULL CHECK (length(trim(content)) BETWEEN 1 AND 300),
	created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX discover_note_comments_timeline ON discover_note_comments(note_id, created_at DESC, id);
