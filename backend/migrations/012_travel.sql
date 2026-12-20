CREATE TABLE trips (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	space_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
	title text NOT NULL CHECK (btrim(title) <> ''),
	start_date date NOT NULL,
	days jsonb NOT NULL CHECK (jsonb_typeof(days) = 'array' AND jsonb_array_length(days) BETWEEN 1 AND 30),
	version integer NOT NULL DEFAULT 1,
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (space_id, id)
);

CREATE TABLE travel_marks (
	space_id uuid NOT NULL,
	user_id text NOT NULL,
	kind text NOT NULL CHECK (kind IN ('wish', 'route', 'like', 'share')),
	target text NOT NULL,
	place jsonb,
	PRIMARY KEY (space_id, user_id, kind, target),
	FOREIGN KEY (space_id, user_id) REFERENCES family_members(family_id, user_id) ON DELETE CASCADE,
	CHECK ((kind = 'wish') = (place IS NOT NULL))
);

CREATE TABLE travel_comments (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	space_id uuid NOT NULL,
	user_id text NOT NULL,
	note text NOT NULL,
	content text NOT NULL,
	created_at timestamptz NOT NULL DEFAULT now(),
	FOREIGN KEY (space_id, user_id) REFERENCES family_members(family_id, user_id) ON DELETE CASCADE
);
CREATE INDEX travel_comments_by_space ON travel_comments(space_id, created_at DESC);
