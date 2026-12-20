CREATE TABLE travel_stop_notes (
    user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
    route_key text NOT NULL,
    station text NOT NULL,
    minutes integer NOT NULL CHECK (minutes BETWEEN 1 AND 1440),
    at_time text NOT NULL CHECK (at_time = '' OR at_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    note text NOT NULL CHECK (char_length(note) <= 500),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, route_key, station)
);
