ALTER TABLE images DROP CONSTRAINT images_purpose_check,
	ADD CONSTRAINT images_purpose_check CHECK (purpose IN ('avatar','cover','step','record')),
	ADD CONSTRAINT private_record_image CHECK (purpose <> 'record' OR (space_id IS NOT NULL AND visibility='private'));
ALTER TABLE meals ADD CONSTRAINT meal_space_id UNIQUE (space_id, id);

CREATE TABLE records (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	space_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
	author_id text NOT NULL,
	client_id uuid NOT NULL,
	order_id uuid,
	occurred_at timestamptz NOT NULL,
	location varchar(80),
	tags jsonb NOT NULL DEFAULT '[]',
	draft boolean NOT NULL DEFAULT false,
	version integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (space_id, id),
	UNIQUE (space_id, author_id, client_id),
	FOREIGN KEY (space_id, author_id) REFERENCES family_members(family_id,user_id),
	FOREIGN KEY (space_id, order_id) REFERENCES meals(space_id,id)
);
CREATE INDEX records_timeline ON records(space_id, draft, occurred_at DESC, id);
CREATE INDEX records_orders ON records(space_id, order_id) WHERE order_id IS NOT NULL;

CREATE TABLE record_views (
	record_id uuid NOT NULL REFERENCES records(id) ON DELETE CASCADE,
	user_id text NOT NULL REFERENCES "user"(id),
	body varchar(2000) NOT NULL DEFAULT '',
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	PRIMARY KEY (record_id, user_id)
);

CREATE TABLE record_photos (
	space_id uuid NOT NULL,
	record_id uuid NOT NULL,
	user_id text NOT NULL,
	image_id uuid NOT NULL,
	position integer NOT NULL CHECK (position BETWEEN 0 AND 8),
	PRIMARY KEY (record_id, image_id),
	UNIQUE (record_id, user_id, position),
	FOREIGN KEY (space_id,record_id) REFERENCES records(space_id,id) ON DELETE CASCADE,
	FOREIGN KEY (record_id,user_id) REFERENCES record_views(record_id,user_id) ON DELETE CASCADE,
	FOREIGN KEY (space_id,image_id) REFERENCES images(space_id,id) ON DELETE RESTRICT
);
CREATE INDEX record_photos_image ON record_photos(image_id);

CREATE TABLE record_replies (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	record_id uuid NOT NULL REFERENCES records(id) ON DELETE CASCADE,
	user_id text NOT NULL REFERENCES "user"(id),
	client_id uuid NOT NULL,
	body varchar(500) NOT NULL,
	created_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (record_id,user_id,client_id)
);
CREATE INDEX replies_by_record ON record_replies(record_id,created_at,id);

CREATE TABLE record_marks (
	record_id uuid NOT NULL REFERENCES records(id) ON DELETE CASCADE,
	user_id text NOT NULL REFERENCES "user"(id),
	liked boolean NOT NULL DEFAULT false,
	favorite boolean NOT NULL DEFAULT false,
	PRIMARY KEY(record_id,user_id)
);
