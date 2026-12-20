-- Ordinary families keep their existing multi-member and multi-family semantics.
ALTER TABLE families
	ADD COLUMN is_couple boolean NOT NULL DEFAULT false,
	ADD COLUMN anniversary date,
	ADD COLUMN archived_at timestamptz,
	ADD CONSTRAINT families_id_kind UNIQUE (id, is_couple);

ALTER TABLE family_members
	ADD COLUMN is_couple boolean NOT NULL DEFAULT false,
	ADD COLUMN ended_at timestamptz,
	ADD COLUMN partner_alias varchar(32),
	ADD COLUMN notify_menu boolean NOT NULL DEFAULT true,
	ADD COLUMN share_taste boolean NOT NULL DEFAULT false,
	ADD CONSTRAINT member_family_kind FOREIGN KEY (family_id, is_couple)
		REFERENCES families(id, is_couple) ON DELETE CASCADE,
	ADD CONSTRAINT couple_roles CHECK (NOT is_couple OR role IN ('owner', 'member'));

-- Each pair has two distinct seats. Both have equal couple permissions.
CREATE UNIQUE INDEX couple_seats ON family_members(family_id, role) WHERE is_couple;
CREATE UNIQUE INDEX one_active_couple ON family_members(user_id) WHERE is_couple AND ended_at IS NULL;

CREATE TABLE family_invitations (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	inviter_id text NOT NULL UNIQUE REFERENCES "user"(id) ON DELETE CASCADE,
	code_digest text NOT NULL UNIQUE,
	expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')
);
CREATE INDEX invitation_expiry ON family_invitations(expires_at);

CREATE TABLE invitation_limits (
	user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
	hits integer NOT NULL,
	until_at timestamptz NOT NULL
);
