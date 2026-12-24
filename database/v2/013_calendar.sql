BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

ALTER TABLE teams ADD COLUMN fff_url text
    CHECK (fff_url IS NULL OR (sport_code = 'FOOTBALL' AND length(fff_url) <= 1024
        AND fff_url ~ '^https://([a-z0-9-]+\.)*fff\.fr/'));

-- L'identité iCalendar survit aux reports et aux annulations.
ALTER TABLE team_events
    ADD COLUMN location text NOT NULL DEFAULT '' CHECK (length(location) <= 250),
    ADD COLUMN notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 1500),
    ADD COLUMN cancelled_at timestamptz,
    ADD COLUMN rescheduled_at timestamptz,
    ADD COLUMN calendar_uid uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    ADD COLUMN revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
    ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

COMMIT;
