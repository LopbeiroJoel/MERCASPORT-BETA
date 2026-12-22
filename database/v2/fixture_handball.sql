-- Complément au jeu de référence. Fonctionne aussi sur le volume créé avant la migration 005.
DO $handball$
DECLARE
    club_count integer;
    reviewer_id bigint;
    seeded_at timestamptz;
    verification_id bigint;
    club_number integer;
    position_codes text[];
BEGIN
    IF current_database() <> 'mercasport_v2_load' OR current_user <> 'mercasport_v2'
        OR to_regclass('mercasport_v2.benchmark_fixture') IS NULL THEN
        RAISE EXCEPTION 'Le jeu de handball est réservé à la base de charge locale';
    END IF;
    PERFORM set_config('search_path', 'pg_catalog, mercasport_v2, pg_temp', true);
    SELECT scale * 1000, scale * 100000 - 1, as_of INTO STRICT club_count, reviewer_id, seeded_at
    FROM benchmark_fixture WHERE id AND name = 'MERCASPORT_V2_SYNTHETIC' FOR UPDATE;

    IF (SELECT count(*) FROM clubs) <> club_count
        OR EXISTS (SELECT 1 FROM clubs WHERE id NOT BETWEEN 1 AND club_count
            OR name <> 'Club de démonstration ' || id OR city <> 'Ville fictive ' || (1 + id % 120))
        OR (SELECT count(*) FROM accounts) <> club_count * 100
        OR EXISTS (SELECT 1 FROM accounts WHERE id NOT BETWEEN 1 AND club_count * 100
            OR email <> 'compte-' || id || '@mercasport.test')
        OR (SELECT count(*) FROM club_memberships WHERE club_id = account_id AND role = 'OWNER'
            AND approved_at IS NOT NULL AND revoked_at IS NULL) <> club_count THEN
        RAISE EXCEPTION 'Comptes et clubs de démonstration attendus';
    END IF;
    IF EXISTS (SELECT 1 FROM teams WHERE sport_code = 'HANDBALL')
        OR EXISTS (SELECT 1 FROM club_verifications WHERE sport_code = 'HANDBALL')
        OR EXISTS (SELECT 1 FROM player_profiles WHERE sport_code = 'HANDBALL') THEN
        RAISE EXCEPTION 'Des données de handball existent déjà. Chargement annulé';
    END IF;
    SELECT array_agg(code ORDER BY code) INTO position_codes FROM positions WHERE sport_code = 'HANDBALL';
    IF cardinality(position_codes) IS DISTINCT FROM 7 THEN
        RAISE EXCEPTION 'Installer le catalogue de handball avant de charger le jeu fictif';
    END IF;

    INSERT INTO verification_reviewers (account_id) VALUES (reviewer_id);
    FOR club_number IN 1..club_count LOOP
        verification_id := submit_club_verification(club_number, 'HANDBALL', club_number,
            'AFFILIATION', 'TESTHANDBALL', 'DEMO' || club_number);
        PERFORM review_club_verification(verification_id, reviewer_id, 'APPROVED', 'Simulation locale');
    END LOOP;
    UPDATE verification_reviewers SET disabled_at = clock_timestamp() WHERE account_id = reviewer_id;

    INSERT INTO teams (club_id, sport_code, name)
    SELECT id, 'HANDBALL', 'Handball ' || id FROM clubs;

    -- Sept joueurs en équipe et un candidat libre par club, sans recréer de compte.
    INSERT INTO player_profiles (account_id, sport_code, preferred_position_code)
    SELECT club_count + (id - 1) * 8 + n, 'HANDBALL',
        position_codes[CASE WHEN n = 8 THEN (id - 1) % 7 + 1 ELSE n END]
    FROM clubs CROSS JOIN generate_series(1, 8) AS slots(n);

    INSERT INTO team_memberships (team_id, sport_code, account_id, role, started_at)
    SELECT id, sport_code, CASE WHEN n = 0 THEN club_id ELSE club_count + (club_id - 1) * 8 + n END,
        CASE WHEN n = 0 THEN 'COACH' ELSE 'PLAYER' END, seeded_at - interval '90 days'
    FROM teams CROSS JOIN generate_series(0, 7) AS slots(n) WHERE sport_code = 'HANDBALL';

    WITH new_ads AS (
        INSERT INTO ads (club_id, team_id, sport_code, author_account_id, title, area_code,
                         status, position_code, created_at)
        SELECT club_id, id, sport_code, club_id, 'Recrutement handball ' || club_id,
            'ZONE-' || lpad((1 + club_id % 30)::text, 2, '0'), 'PUBLISHED',
            position_codes[(club_id - 1) % 7 + 1], seeded_at - interval '10 days'
        FROM teams WHERE sport_code = 'HANDBALL'
        RETURNING id, club_id
    )
    INSERT INTO applications (ad_id, applicant_account_id, sport_code, created_at)
    SELECT id, club_count + club_id * 8, 'HANDBALL', seeded_at - interval '5 days' FROM new_ads;

    INSERT INTO team_events (team_id, kind, title, starts_at, ends_at)
    SELECT id, 'TRAINING', 'Entraînement handball', seeded_at + interval '2 days',
        seeded_at + interval '2 days 90 minutes'
    FROM teams WHERE sport_code = 'HANDBALL';
END
$handball$;
