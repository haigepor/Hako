-- An upload is enrolled at authorization time only. Never backfill existing images.
CREATE TABLE record_mirrors (
	image_id uuid PRIMARY KEY REFERENCES images(id) ON DELETE CASCADE,
	destination text NOT NULL,
	attempts integer NOT NULL DEFAULT 0,
	retry_at timestamptz NOT NULL DEFAULT now(),
	verified_at timestamptz,
	checksum text,
	failure text,
	CHECK ((verified_at IS NULL) = (checksum IS NULL))
);
CREATE INDEX record_mirrors_due ON record_mirrors(retry_at) WHERE verified_at IS NULL;
