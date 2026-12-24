BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

-- Une seule fiche par match. La dernière version publiée reste consultable
-- pendant que le staff travaille sur le brouillon suivant.
ALTER TABLE lineups
    ADD COLUMN revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
    ADD COLUMN formation text,
    ADD COLUMN published_revision integer CHECK (published_revision BETWEEN 1 AND revision),
    ADD COLUMN published_formation text,
    ADD CONSTRAINT lineup_publication_complete
        CHECK ((published_revision IS NULL) = (published_formation IS NULL));

-- Les feuilles antérieures, sans trace de publication, restent privées.
ALTER TABLE lineup_entries
    ADD COLUMN published boolean NOT NULL DEFAULT false,
    DROP CONSTRAINT lineup_entries_pkey,
    DROP CONSTRAINT lineup_entries_event_id_slot_key,
    ADD PRIMARY KEY (event_id, published, account_id),
    ADD UNIQUE (event_id, published, slot);

COMMIT;
