CREATE TABLE user_feedback (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
	client_id uuid NOT NULL,
	content varchar(500) NOT NULL CHECK (btrim(content) <> ''),
	created_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE(user_id, client_id)
);
CREATE INDEX user_feedback_recent ON user_feedback(user_id, created_at);
