ALTER TABLE families ADD COLUMN meal_revision integer NOT NULL DEFAULT 0;

CREATE TABLE dish_tastes (
	dish_id uuid NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
	user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
	tags jsonb NOT NULL,
	note varchar(40) NOT NULL,
	PRIMARY KEY (dish_id, user_id)
);

-- A draft becomes the order. Retrying submission cannot produce a second order.
CREATE TABLE meals (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	space_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
	meal_date date NOT NULL,
	slot text NOT NULL CHECK (slot IN ('breakfast','lunch','dinner','supper')),
	serve_time varchar(5) NOT NULL,
	diners integer NOT NULL DEFAULT 2 CHECK (diners BETWEEN 1 AND 99),
	items jsonb NOT NULL DEFAULT '[]',
	groceries jsonb NOT NULL DEFAULT '[]',
	version integer NOT NULL DEFAULT 1,
	status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','accepted','completed','withdrawn','declined')),
	initiator_id text,
	partner_id text,
	submission jsonb,
	proposed_time varchar(5),
	submitted_at timestamptz,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now(),
	FOREIGN KEY (space_id, initiator_id) REFERENCES family_members(family_id, user_id),
	FOREIGN KEY (space_id, partner_id) REFERENCES family_members(family_id, user_id),
	CHECK (CASE WHEN status='draft' THEN
		initiator_id IS NULL AND partner_id IS NULL AND submission IS NULL AND submitted_at IS NULL
	ELSE
		initiator_id IS NOT NULL AND partner_id IS NOT NULL AND initiator_id <> partner_id
		AND submission IS NOT NULL AND submitted_at IS NOT NULL
	END),
	CHECK (proposed_time IS NULL OR status='pending')
);
CREATE UNIQUE INDEX one_draft_per_meal ON meals(space_id, meal_date, slot) WHERE status='draft';
CREATE INDEX orders_by_space ON meals(space_id, submitted_at DESC, id) WHERE status <> 'draft';
