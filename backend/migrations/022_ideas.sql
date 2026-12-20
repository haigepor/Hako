CREATE TABLE ideas (
	id text PRIMARY KEY,
	kind text NOT NULL CHECK (kind IN ('original','note')),
	status text NOT NULL CHECK (status IN ('published','local_review','archived')),
	title text NOT NULL,
	category text NOT NULL,
	tags jsonb NOT NULL,
	duration_max integer,
	features jsonb NOT NULL,
	images jsonb NOT NULL CHECK (jsonb_typeof(images)='array' AND jsonb_array_length(images)>0),
	detail jsonb NOT NULL,
	provenance jsonb NOT NULL,
	weight integer NOT NULL,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	CHECK ((kind='note') = (id LIKE 'xhs-%')),
	CHECK (kind <> 'note' OR status <> 'published')
);

CREATE TABLE idea_threads (
	idea_id text NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
	position integer NOT NULL,
	content text NOT NULL,
	replies jsonb NOT NULL,
	PRIMARY KEY (idea_id,position)
);

CREATE TABLE idea_favorites (
	user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
	idea_id text NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
	created_at timestamptz NOT NULL DEFAULT now(),
	PRIMARY KEY (user_id,idea_id)
);

CREATE TABLE idea_progress (
	space_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
	idea_id text NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
	wishes jsonb NOT NULL DEFAULT '[]',
	checked jsonb NOT NULL DEFAULT '[]',
	plan jsonb,
	version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
	PRIMARY KEY (space_id,idea_id)
);

CREATE TABLE idea_completions (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	space_id uuid NOT NULL,
	idea_id text NOT NULL,
	completed_at timestamptz NOT NULL DEFAULT now(),
	record_id uuid REFERENCES records(id) ON DELETE SET NULL,
	FOREIGN KEY (space_id,idea_id) REFERENCES idea_progress(space_id,idea_id) ON DELETE CASCADE
);
CREATE INDEX idea_history ON idea_completions(space_id,idea_id,completed_at DESC);
CREATE INDEX idea_record ON idea_completions(record_id) WHERE record_id IS NOT NULL;
