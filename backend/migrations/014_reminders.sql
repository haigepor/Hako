CREATE TABLE reminders (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	space_id uuid NOT NULL,
	user_id text NOT NULL,
	kind text NOT NULL CHECK(kind IN ('date','trip','message','menu')),
	subject_id text NOT NULL,
	due_at timestamptz NOT NULL,
	event_date date NOT NULL,
	template_id text NOT NULL,
	status text NOT NULL DEFAULT 'pending' CHECK(status IN ('waiting','pending','sending','sent','failed')),
	error_code text,
	UNIQUE(space_id,user_id,kind,subject_id),
	FOREIGN KEY(space_id,user_id) REFERENCES family_members(family_id,user_id) ON DELETE CASCADE
);
CREATE INDEX reminder_due ON reminders(due_at) WHERE status='pending';
