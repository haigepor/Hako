-- Only the new upload path opts in. Existing mirrors stay dual-stored.
ALTER TABLE record_mirrors
    ADD COLUMN tiered boolean NOT NULL DEFAULT false,
    ADD COLUMN release_started_at timestamptz,
    ADD COLUMN oss_released_at timestamptz,
    ADD CONSTRAINT release_after_verification CHECK (
        release_started_at IS NULL OR
        (tiered AND verified_at IS NOT NULL AND release_started_at >= verified_at + interval '168 hours')
    ),
    ADD CONSTRAINT release_after_claim CHECK (
        oss_released_at IS NULL OR
        (release_started_at IS NOT NULL AND oss_released_at >= release_started_at)
    );
CREATE INDEX record_mirrors_retention ON record_mirrors(verified_at)
    WHERE tiered AND verified_at IS NOT NULL AND oss_released_at IS NULL;
