ALTER TABLE images DROP CONSTRAINT images_mime_check, DROP CONSTRAINT images_bytes_check,
	ADD COLUMN duration_ms integer,
	ADD CONSTRAINT media_format CHECK (
		(mime IN ('image/jpeg','image/png','image/webp') AND bytes BETWEEN 1 AND 8388608 AND duration_ms IS NULL)
		OR (purpose='record' AND mime IN ('video/mp4','video/quicktime') AND bytes BETWEEN 1 AND 33554432
			AND (state <> 'ready' OR (duration_ms IS NOT NULL AND duration_ms BETWEEN 1 AND 60000)))
	);

ALTER TABLE families ADD COLUMN record_revision integer NOT NULL DEFAULT 0;
ALTER TABLE records ADD COLUMN anniversary_date date;
CREATE UNIQUE INDEX record_anniversary ON records(space_id, anniversary_date) WHERE anniversary_date IS NOT NULL;

CREATE TABLE record_labels (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	space_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
	kind text NOT NULL CHECK (kind IN ('tag','place')),
	name varchar(80) NOT NULL CHECK (btrim(name) <> '' AND (kind <> 'tag' OR char_length(name) <= 16)),
	UNIQUE(space_id,kind,name)
);

-- Keep the cover a submitted order actually used, not the latest recipe photo.
CREATE TABLE meal_covers (
	space_id uuid NOT NULL,
	meal_id uuid NOT NULL,
	image_id uuid NOT NULL,
	PRIMARY KEY(meal_id,image_id),
	FOREIGN KEY(space_id,meal_id) REFERENCES meals(space_id,id) ON DELETE CASCADE,
	FOREIGN KEY(space_id,image_id) REFERENCES images(space_id,id) ON DELETE RESTRICT
);
CREATE INDEX meal_covers_image ON meal_covers(image_id);
INSERT INTO meal_covers(space_id,meal_id,image_id)
SELECT DISTINCT m.space_id,m.id,i.id FROM meals m CROSS JOIN LATERAL jsonb_array_elements(m.items) item
JOIN images i ON i.id=(item->>'coverImageId')::uuid AND i.space_id=m.space_id
WHERE m.status IN ('pending','accepted','completed') AND i.purpose='cover' AND i.state='ready';
