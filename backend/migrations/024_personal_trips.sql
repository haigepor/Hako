-- Existing rows stay in their original space. A private original and its shared
-- copy have independent versions, lifetimes and reminders.
ALTER TABLE trips
	ALTER COLUMN space_id DROP NOT NULL,
	ADD COLUMN owner_id text REFERENCES "user"(id) ON DELETE CASCADE,
	ADD COLUMN source_trip_id uuid REFERENCES trips(id) ON DELETE SET NULL,
	ADD CONSTRAINT trips_one_owner CHECK ((owner_id IS NULL) <> (space_id IS NULL)),
	ADD CONSTRAINT trips_copy_in_space CHECK (source_trip_id IS NULL OR space_id IS NOT NULL),
	ADD CONSTRAINT trips_one_copy UNIQUE (space_id, source_trip_id);

CREATE INDEX trips_by_owner ON trips(owner_id, updated_at DESC) WHERE owner_id IS NOT NULL;
