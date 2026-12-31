-- Trip-level collaborative packing list, visited check-ins, and trip budget.
-- Stored separately from trips.days so checklist/check-in updates never conflict
-- with itinerary route edits or reset departure reminders.
CREATE TABLE trip_companions (
	trip_id uuid PRIMARY KEY REFERENCES trips(id) ON DELETE CASCADE,
	packing jsonb NOT NULL DEFAULT '[]'::jsonb,
	visited jsonb NOT NULL DEFAULT '[]'::jsonb,
	budget_cents integer NOT NULL DEFAULT 0 CHECK (budget_cents >= 0),
	version integer NOT NULL DEFAULT 1,
	updated_at timestamptz NOT NULL DEFAULT now()
);
