ALTER TABLE meals ADD COLUMN shared boolean NOT NULL DEFAULT false,
	ADD COLUMN message varchar(100) NOT NULL DEFAULT '',
	ADD CONSTRAINT meals_shared_dinner CHECK (NOT shared OR (slot='dinner' AND status='draft'));
ALTER TABLE records ADD COLUMN menu_snapshot jsonb;
CREATE INDEX menus_by_date ON meals(space_id,meal_date DESC,id);

-- Submitted meals remain orders. Upgrade just the unique open dinner for each date.
WITH upgraded AS (
	UPDATE meals SET shared=true, version=version+1, updated_at=now()
	WHERE slot='dinner' AND status='draft'
	RETURNING space_id
)
UPDATE families SET meal_revision=meal_revision+1 WHERE id IN (SELECT space_id FROM upgraded);

DELETE FROM reminders r USING meals m
WHERE r.space_id=m.space_id AND r.kind='menu' AND r.subject_id=m.id::text
	AND m.shared AND r.status='waiting';

INSERT INTO meal_covers(space_id,meal_id,image_id)
SELECT DISTINCT m.space_id,m.id,i.id
FROM meals m CROSS JOIN LATERAL jsonb_array_elements(m.items) item
JOIN images i ON i.id=(item->>'coverImageId')::uuid AND i.space_id=m.space_id
WHERE m.shared AND i.purpose='cover' AND i.state='ready'
ON CONFLICT DO NOTHING;
