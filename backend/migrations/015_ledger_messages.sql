CREATE TABLE ledger_messages (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	space_id uuid NOT NULL,
	bill_id uuid NOT NULL,
	author_id text NOT NULL,
	client_id uuid NOT NULL,
	content varchar(300) NOT NULL CHECK (btrim(content) <> ''),
	created_at timestamptz NOT NULL DEFAULT now(),
	FOREIGN KEY (space_id,bill_id) REFERENCES ledger_bills(space_id,id) ON DELETE CASCADE,
	FOREIGN KEY (space_id,author_id) REFERENCES family_members(family_id,user_id),
	UNIQUE (bill_id,author_id,client_id)
);
CREATE INDEX ledger_thread ON ledger_messages(bill_id,created_at,id);
