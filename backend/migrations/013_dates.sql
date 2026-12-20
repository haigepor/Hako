CREATE TABLE couple_dates (
	space_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
	id text NOT NULL,
	title varchar(40) NOT NULL CHECK (btrim(title) <> ''),
	kind text NOT NULL CHECK (kind IN ('anniversary','birthday','countdown')),
	start_date date NOT NULL,
	cadence text NOT NULL CHECK (cadence IN ('once','monthly','yearly')),
	cover text NOT NULL,
	cover_image_id uuid,
	location jsonb,
	pinned boolean NOT NULL DEFAULT false,
	archived boolean NOT NULL DEFAULT false,
	enabled boolean NOT NULL DEFAULT true,
	trip_id uuid,
	version integer NOT NULL DEFAULT 1,
	PRIMARY KEY (space_id, id),
	FOREIGN KEY (space_id, cover_image_id) REFERENCES images(space_id, id) ON DELETE RESTRICT,
	FOREIGN KEY (space_id, trip_id) REFERENCES trips(space_id, id) ON DELETE SET NULL (trip_id)
);
CREATE INDEX couple_dates_covers ON couple_dates(cover_image_id);
CREATE INDEX couple_dates_trips ON couple_dates(space_id, trip_id);

-- The space anniversary is day one. Anniversary dates recur from the original day.
INSERT INTO couple_dates(space_id, id, title, kind, start_date, cadence, cover, enabled)
SELECT f.id, d.key, d.label, 'anniversary', f.anniversary + d.days, d.cadence, d.cover, d.days IN (0,519)
FROM families f CROSS JOIN (VALUES
	('love','恋爱纪念日',0,'yearly','calendar'),
	('mile-520','在一起第 520 天',519,'once','hearts'),
	('mile-1000','在一起第 1000 天',999,'once','hearts'),
	('mile-1314','在一起第 1314 天',1313,'once','hearts')
) d(key,label,days,cadence,cover)
WHERE f.is_couple AND f.anniversary IS NOT NULL;

CREATE TABLE date_records (
	space_id uuid NOT NULL,
	date_id text NOT NULL,
	record_id uuid NOT NULL,
	day date NOT NULL,
	PRIMARY KEY (space_id,date_id,record_id),
	FOREIGN KEY (space_id,date_id) REFERENCES couple_dates(space_id,id) ON DELETE CASCADE,
	FOREIGN KEY (space_id,record_id) REFERENCES records(space_id,id) ON DELETE CASCADE
);
CREATE INDEX date_records_by_record ON date_records(record_id);
