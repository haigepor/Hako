ALTER TABLE images DROP CONSTRAINT images_purpose_check,
	ADD CONSTRAINT images_purpose_check CHECK (purpose IN ('avatar','cover','step','record','receipt','date')),
	ADD CONSTRAINT private_life_image CHECK (purpose NOT IN ('receipt','date') OR (space_id IS NOT NULL AND visibility='private'));
