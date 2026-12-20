CREATE TABLE travel_map_drafts (
    user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
    route_key text NOT NULL,
    spots jsonb NOT NULL CHECK (jsonb_typeof(spots) = 'array' AND jsonb_array_length(spots) <= 20),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    PRIMARY KEY (user_id, route_key)
);
