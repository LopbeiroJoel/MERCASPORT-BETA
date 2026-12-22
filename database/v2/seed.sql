\set ON_ERROR_STOP on
\if :{?scale}
\else
\set scale 1
\endif

BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;
SELECT set_config('mercasport_v2.fixture_scale', :'scale', true);

DO $$
DECLARE
    fixture_scale integer := current_setting('mercasport_v2.fixture_scale')::integer;
    club_count integer := 1000 * fixture_scale;
    account_count integer := 100000 * fixture_scale;
    sport_codes text[] := ARRAY['FOOTBALL', 'BASKET', 'VOLLEY'];
    position_codes text[] := ARRAY['GOALKEEPER', 'POINT_GUARD', 'LIBERO'];
    seeded_at timestamptz := now();
BEGIN
    IF current_database() <> 'mercasport_v2_load' OR current_user <> 'mercasport_v2' THEN
        RAISE EXCEPTION 'Les données fictives sont réservées à la base locale mercasport_v2_load';
    END IF;
    IF fixture_scale NOT BETWEEN 1 AND 10 THEN
        RAISE EXCEPTION 'Le facteur scale doit être compris entre 1 et 10';
    END IF;
    IF EXISTS (SELECT 1 FROM accounts) THEN
        RAISE EXCEPTION 'La base de charge doit être vide avant de charger les données fictives';
    END IF;

    IF (
        SELECT count(*) FROM positions
        WHERE (sport_code, code) IN (
            ('FOOTBALL', 'GOALKEEPER'), ('BASKET', 'POINT_GUARD'), ('VOLLEY', 'LIBERO')
        )
    ) <> 3 THEN
        RAISE EXCEPTION 'Installer le catalogue initial avant de charger le jeu fictif';
    END IF;

    INSERT INTO accounts (id, email, email_verified_at)
    SELECT i, 'compte-' || i || '@mercasport.test', seeded_at - interval '100 days'
    FROM generate_series(1, account_count) AS items(i);

    INSERT INTO clubs (id, name, city)
    SELECT i, 'Club de démonstration ' || i, 'Ville fictive ' || (1 + i % 120)
    FROM generate_series(1, club_count) AS items(i);

    INSERT INTO club_memberships (club_id, account_id, role, approved_at)
    SELECT i, i, 'OWNER', seeded_at - interval '100 days'
    FROM generate_series(1, club_count) AS items(i);

    INSERT INTO teams (id, club_id, sport_code, name)
    SELECT i, (i - 1) / 3 + 1, sport_codes[(i - 1) % 3 + 1], 'Équipe ' || i
    FROM generate_series(1, club_count * 3) AS items(i);

    INSERT INTO player_profiles (account_id, sport_code, preferred_position_code)
    SELECT club_count + i, sport_codes[(i - 1) % 3 + 1],
           CASE WHEN i % 4 <> 0 THEN position_codes[(i - 1) % 3 + 1] END
    FROM generate_series(1, account_count - club_count) AS items(i);

    INSERT INTO player_profiles (account_id, sport_code)
    SELECT club_count + i, sport_codes[i % 3 + 1]
    FROM generate_series(1, account_count - club_count) AS items(i)
    WHERE i % 10 = 0;

    INSERT INTO team_memberships (team_id, sport_code, account_id, role, started_at)
    SELECT (i - 1) % (club_count * 3) + 1, sport_codes[(i - 1) % 3 + 1],
           club_count + i, 'PLAYER', seeded_at - interval '90 days'
    FROM generate_series(1, account_count - club_count) AS items(i)
    UNION ALL
    SELECT i, sport_codes[(i - 1) % 3 + 1], (i - 1) / 3 + 1,
           'COACH', seeded_at - interval '90 days'
    FROM generate_series(1, club_count * 3) AS items(i);
END
$$;

CREATE TABLE benchmark_fixture (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    name text NOT NULL CHECK (name = 'MERCASPORT_V2_SYNTHETIC'),
    scale integer NOT NULL CHECK (scale BETWEEN 1 AND 10),
    as_of timestamptz NOT NULL DEFAULT now()
);
INSERT INTO benchmark_fixture (name, scale)
VALUES ('MERCASPORT_V2_SYNTHETIC', current_setting('mercasport_v2.fixture_scale')::integer);

\ir fixture_verifications.sql

DO $$
DECLARE
    fixture_scale integer := current_setting('mercasport_v2.fixture_scale')::integer;
    club_count integer := 1000 * fixture_scale;
    account_count integer := 100000 * fixture_scale;
    ad_count integer := 90000 * fixture_scale;
    thread_count integer := 30000 * fixture_scale;
    sport_codes text[] := ARRAY['FOOTBALL', 'BASKET', 'VOLLEY'];
    position_codes text[] := ARRAY['GOALKEEPER', 'POINT_GUARD', 'LIBERO'];
    seeded_at timestamptz := now();
BEGIN
    INSERT INTO ads (
        id, club_id, team_id, sport_code, author_account_id, title, body,
        area_code, status, position_code, created_at
    )
    SELECT i, t.club_id, t.id, t.sport_code, t.club_id, 'Annonce fictive ' || i,
           'Recherche de joueurs pour une équipe amateur de démonstration.',
           'ZONE-' || lpad((1 + (i / 9) % 30)::text, 2, '0'),
           CASE WHEN i <= thread_count OR i % 10 < 8 THEN 'PUBLISHED' ELSE 'CLOSED' END,
           CASE WHEN i % 4 <> 0 THEN position_codes[(i - 1) % 3 + 1] END,
           seeded_at - interval '60 days' + (i % 80) * interval '12 hours'
    FROM generate_series(1, ad_count) AS items(i)
    JOIN teams AS t ON t.id = (i - 1) % (club_count * 3) + 1;

    INSERT INTO applications (id, ad_id, applicant_account_id, sport_code, message, status, created_at)
    SELECT i, i, club_count + i + 3, sport_codes[(i - 1) % 3 + 1], 'Candidature fictive ' || i,
           (CASE WHEN i % 7 = 0 THEN 'ACCEPTED' ELSE 'SUBMITTED' END)::application_status,
           seeded_at - interval '15 days'
    FROM generate_series(1, thread_count) AS items(i);

    INSERT INTO conversations (id, application_id)
    SELECT i, i FROM generate_series(1, thread_count) AS items(i);

    INSERT INTO conversation_participants (conversation_id, account_id)
    SELECT i, club_count + i + 3 FROM generate_series(1, thread_count) AS items(i)
    UNION ALL
    SELECT i, ((i - 1) % (club_count * 3)) / 3 + 1
    FROM generate_series(1, thread_count) AS items(i);

    INSERT INTO messages (conversation_id, sender_account_id, body, created_at)
    SELECT i, CASE WHEN reply % 2 = 0 THEN club_count + i + 3 ELSE ((i - 1) % (club_count * 3)) / 3 + 1 END,
           'Message fictif ' || reply || ' de la conversation ' || i,
           seeded_at - interval '60 days' + reply * interval '6 hours'
    FROM generate_series(1, thread_count) AS threads(i)
    CROSS JOIN LATERAL generate_series(1, CASE WHEN i % 10 = 0 THEN 110 ELSE 10 END) AS replies(reply);

    INSERT INTO team_events (team_id, kind, title, starts_at, ends_at)
    SELECT t.id, CASE WHEN day_offset % 3 = 0 THEN 'MATCH' ELSE 'TRAINING' END,
           'Événement fictif ' || day_offset,
           seeded_at + day_offset * interval '2 days',
           seeded_at + day_offset * interval '2 days' + interval '2 hours'
    FROM teams AS t
    CROSS JOIN generate_series(1, 10) AS days(day_offset);

    PERFORM setval(pg_get_serial_sequence('accounts', 'id'), account_count);
    PERFORM setval(pg_get_serial_sequence('clubs', 'id'), club_count);
    PERFORM setval(pg_get_serial_sequence('teams', 'id'), club_count * 3);
    PERFORM setval(pg_get_serial_sequence('ads', 'id'), ad_count);
    PERFORM setval(pg_get_serial_sequence('applications', 'id'), thread_count);
    PERFORM setval(pg_get_serial_sequence('conversations', 'id'), thread_count);
END
$$;

\ir fixture_handball.sql

COMMIT;
ANALYZE mercasport_v2.club_verifications;
ANALYZE mercasport_v2.club_memberships;
ANALYZE mercasport_v2.ads;
ANALYZE mercasport_v2.applications;
ANALYZE mercasport_v2.conversation_participants;
ANALYZE mercasport_v2.messages;
ANALYZE mercasport_v2.team_events;
