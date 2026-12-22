DO $fixture$
DECLARE
    fixture_scale integer;
    account_count bigint;
    club_count bigint;
    reviewer_id bigint;
    verification_id bigint;
    club_sport record;
    sport_codes text[] := ARRAY['FOOTBALL', 'BASKET', 'VOLLEY'];
BEGIN
    IF current_database() <> 'mercasport_v2_load' OR current_user <> 'mercasport_v2' THEN
        RAISE EXCEPTION 'Les vérifications fictives sont réservées à la base locale mercasport_v2_load';
    END IF;

    IF pg_catalog.to_regclass('mercasport_v2.benchmark_fixture') IS NULL THEN
        RAISE EXCEPTION 'Le marqueur du jeu de données fictif est obligatoire';
    END IF;
    LOCK TABLE mercasport_v2.benchmark_fixture IN SHARE MODE;
    SELECT scale INTO fixture_scale
    FROM mercasport_v2.benchmark_fixture
    WHERE id IS TRUE AND name = 'MERCASPORT_V2_SYNTHETIC';
    IF fixture_scale IS NULL OR fixture_scale NOT BETWEEN 1 AND 10 THEN
        RAISE EXCEPTION 'Le marqueur du jeu de données fictif est obligatoire';
    END IF;

    account_count := 100000 * fixture_scale;
    club_count := 1000 * fixture_scale;
    reviewer_id := account_count;

    LOCK TABLE mercasport_v2.accounts, mercasport_v2.clubs, mercasport_v2.teams,
        mercasport_v2.club_memberships IN SHARE MODE;
    LOCK TABLE mercasport_v2.club_verifications, mercasport_v2.verification_reviewers
        IN SHARE ROW EXCLUSIVE MODE;

    IF EXISTS (SELECT 1 FROM mercasport_v2.club_verifications) THEN
        RAISE EXCEPTION 'La base contient déjà des vérifications de club';
    END IF;
    IF EXISTS (SELECT 1 FROM mercasport_v2.verification_reviewers) THEN
        RAISE EXCEPTION 'La base contient déjà des comptes habilités à vérifier les clubs';
    END IF;

    IF (SELECT count(*) FROM mercasport_v2.accounts) <> account_count
       OR EXISTS (
           SELECT 1 FROM mercasport_v2.accounts
           WHERE id NOT BETWEEN 1 AND account_count OR email <> ('compte-' || id || '@mercasport.test')
       ) THEN
        RAISE EXCEPTION 'Les comptes ne correspondent pas au jeu fictif attendu';
    END IF;

    IF (SELECT count(*) FROM mercasport_v2.clubs) <> club_count
       OR EXISTS (
           SELECT 1 FROM mercasport_v2.clubs
           WHERE id NOT BETWEEN 1 AND club_count
              OR name <> ('Club de démonstration ' || id)
              OR city <> ('Ville fictive ' || (1 + id % 120))
       ) THEN
        RAISE EXCEPTION 'Les clubs ne correspondent pas au jeu fictif attendu';
    END IF;

    IF (SELECT count(*) FROM mercasport_v2.teams) <> club_count * 3
       OR EXISTS (
           SELECT 1 FROM mercasport_v2.teams
           WHERE id NOT BETWEEN 1 AND club_count * 3
              OR name <> ('Équipe ' || id)
              OR club_id <> (id - 1) / 3 + 1
              OR sport_code <> sport_codes[((id - 1) % 3 + 1)::integer]
       ) THEN
        RAISE EXCEPTION 'Les équipes ne correspondent pas au jeu fictif attendu';
    END IF;

    IF (SELECT count(*) FROM mercasport_v2.club_memberships) <> club_count
       OR EXISTS (
           SELECT 1 FROM mercasport_v2.club_memberships
           WHERE account_id <> club_id OR role <> 'OWNER'
              OR approved_at IS NULL OR revoked_at IS NOT NULL
       ) THEN
        RAISE EXCEPTION 'Les responsables de clubs ne correspondent pas au jeu fictif attendu';
    END IF;

    INSERT INTO mercasport_v2.verification_reviewers (account_id) VALUES (reviewer_id);
    FOR club_sport IN
        SELECT DISTINCT team.club_id, team.sport_code, membership.account_id
        FROM mercasport_v2.teams AS team
        JOIN mercasport_v2.club_memberships AS membership ON membership.club_id = team.club_id
        ORDER BY team.club_id, team.sport_code
    LOOP
        verification_id := mercasport_v2.submit_club_verification(
            club_sport.club_id, club_sport.sport_code, club_sport.account_id,
            'AFFILIATION', 'TEST' || club_sport.sport_code, 'DEMO' || club_sport.club_id
        );
        PERFORM mercasport_v2.review_club_verification(
            verification_id, reviewer_id, 'APPROVED', 'Simulation locale'
        );
    END LOOP;

    UPDATE mercasport_v2.verification_reviewers
    SET disabled_at = clock_timestamp()
    WHERE account_id = reviewer_id;
END
$fixture$;
