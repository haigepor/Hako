ALTER TABLE images DROP CONSTRAINT media_format,
	ADD CONSTRAINT media_format CHECK (
		(mime IN ('image/jpeg','image/png','image/webp') AND bytes BETWEEN 1 AND 16777216 AND duration_ms IS NULL)
		OR (purpose='record' AND mime IN ('video/mp4','video/quicktime') AND bytes BETWEEN 1 AND 209715200
			AND (state <> 'ready' OR (duration_ms IS NOT NULL AND duration_ms BETWEEN 1 AND 60000)))
	);
