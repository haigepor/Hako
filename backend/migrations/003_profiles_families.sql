-- Better Auth remains the source of user identity, name and image.
CREATE TABLE user_profiles (
	user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
	bio varchar(200),
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE families (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	name varchar(40) NOT NULL CHECK (btrim(name) <> ''),
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE family_members (
	family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
	user_id text NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
	role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
	joined_at timestamptz NOT NULL DEFAULT now(),
	PRIMARY KEY (family_id, user_id)
);

CREATE UNIQUE INDEX family_one_owner ON family_members (family_id) WHERE role = 'owner';
CREATE INDEX family_members_by_user ON family_members (user_id, joined_at, family_id);
