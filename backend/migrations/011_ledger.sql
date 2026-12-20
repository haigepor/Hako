CREATE TABLE ledger_bills (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	space_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
	author_id text NOT NULL,
	payer_id text NOT NULL,
	client_id uuid NOT NULL,
	batch_id uuid,
	status text NOT NULL CHECK (status IN ('posted','review','duplicate','failed','deleted')),
	spent_at varchar(16) NOT NULL,
	amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 0 AND 999999999),
	category varchar(6) NOT NULL,
	note varchar(100) NOT NULL,
	merchant varchar(80) NOT NULL DEFAULT '',
	items jsonb NOT NULL DEFAULT '[]',
	image_ids jsonb NOT NULL DEFAULT '[]',
	refunds jsonb NOT NULL DEFAULT '[]',
	keep_photo boolean NOT NULL DEFAULT true,
	candidates jsonb NOT NULL DEFAULT '[]',
	reason text NOT NULL DEFAULT '',
	duplicate_id uuid,
	version integer NOT NULL DEFAULT 1,
	updated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (space_id, id),
	UNIQUE (space_id, author_id, client_id),
	FOREIGN KEY (space_id,author_id) REFERENCES family_members(family_id,user_id),
	FOREIGN KEY (space_id,payer_id) REFERENCES family_members(family_id,user_id),
	CHECK (status <> 'posted' OR amount_cents > 0)
);
CREATE INDEX ledger_month ON ledger_bills(space_id,status,spent_at DESC);
CREATE INDEX ledger_batches ON ledger_bills(space_id,batch_id);
CREATE TABLE ledger_photos (
	space_id uuid NOT NULL,
	bill_id uuid NOT NULL,
	image_id uuid NOT NULL,
	PRIMARY KEY(bill_id,image_id),
	FOREIGN KEY(space_id,bill_id) REFERENCES ledger_bills(space_id,id) ON DELETE CASCADE,
	FOREIGN KEY(space_id,image_id) REFERENCES images(space_id,id) ON DELETE RESTRICT
);
CREATE INDEX ledger_photo_lookup ON ledger_photos(image_id);
CREATE TABLE ledger_budgets (
	space_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
	month varchar(7) NOT NULL,
	cents integer NOT NULL CHECK (cents BETWEEN 0 AND 999999999),
	PRIMARY KEY(space_id,month)
);
CREATE TABLE ledger_categories (
	space_id uuid PRIMARY KEY REFERENCES families(id) ON DELETE CASCADE,
	categories jsonb NOT NULL,
	version integer NOT NULL
);
