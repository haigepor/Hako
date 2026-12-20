CREATE TABLE images (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	user_id text NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
	purpose text NOT NULL CHECK (purpose IN ('avatar','cover','step')),
	visibility text NOT NULL CHECK (visibility IN ('private','public')),
	CHECK (purpose <> 'avatar' OR visibility = 'public'),
	mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
	bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 8388608),
	state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','processing','ready','deleting','purging','deleted')),
	width integer,
	height integer,
	main_bytes integer,
	thumb_bytes integer,
	expires_at timestamptz NOT NULL,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX images_user_created ON images(user_id,created_at);
CREATE INDEX images_state_updated ON images(state,updated_at);
