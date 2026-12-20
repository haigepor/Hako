ALTER TABLE user_profiles ADD COLUMN birthday date;

CREATE TABLE taste_preferences (
	user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
	tastes jsonb NOT NULL DEFAULT '[]',
	custom_tags jsonb NOT NULL DEFAULT '[]',
	avoid jsonb NOT NULL DEFAULT '[]',
	preference varchar(40)
);

CREATE TABLE dish_categories (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	space_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
	name varchar(12) NOT NULL,
	position integer NOT NULL DEFAULT 4,
	created_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (space_id, id),
	UNIQUE (space_id, name)
);

INSERT INTO dish_categories (space_id, name, position)
SELECT f.id, c.name, c.position FROM families f CROSS JOIN (VALUES ('荤菜',0),('素菜',1),('汤羹',2),('主食',3)) AS c(name, position)
WHERE f.is_couple AND f.archived_at IS NULL;

CREATE TABLE dishes (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	space_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
	category_id uuid NOT NULL,
	name varchar(25) NOT NULL,
	minutes integer NOT NULL CHECK (minutes BETWEEN 1 AND 1440),
	difficulty text NOT NULL CHECK (difficulty IN ('简单','适中','困难')),
	flavor varchar(8) NOT NULL DEFAULT '',
	hidden boolean NOT NULL DEFAULT false,
	ingredients jsonb NOT NULL DEFAULT '[]',
	steps jsonb NOT NULL DEFAULT '[]',
	version integer NOT NULL DEFAULT 1,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (space_id, name),
	UNIQUE (space_id, id),
	FOREIGN KEY (space_id, category_id) REFERENCES dish_categories(space_id, id)
);
CREATE INDEX dishes_space_updated ON dishes(space_id, updated_at DESC, id);

CREATE TABLE dish_favorites (
	dish_id uuid NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
	user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
	PRIMARY KEY (dish_id, user_id)
);

-- Only explicit kitchen uploads are shareable. Unscoped private files stay personal.
ALTER TABLE images
	ADD COLUMN space_id uuid REFERENCES families(id) ON DELETE RESTRICT,
	ADD CONSTRAINT kitchen_private CHECK (space_id IS NULL OR (purpose <> 'avatar' AND visibility = 'private')),
	ADD CONSTRAINT image_space_id UNIQUE (space_id, id);

CREATE TABLE dish_images (
	space_id uuid NOT NULL,
	dish_id uuid NOT NULL,
	image_id uuid PRIMARY KEY,
	kind text NOT NULL CHECK (kind IN ('cover','step')),
	position integer NOT NULL CHECK (position >= 0),
	UNIQUE (dish_id, kind, position),
	FOREIGN KEY (space_id, dish_id) REFERENCES dishes(space_id, id) ON DELETE CASCADE,
	FOREIGN KEY (space_id, image_id) REFERENCES images(space_id, id) ON DELETE RESTRICT
);
