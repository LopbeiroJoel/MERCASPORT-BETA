\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

DO $$
DECLARE
    fixture_tag text := replace(gen_random_uuid()::text, '-', '');
    affiliation_number text := 'MSA' || left(fixture_tag, 16);
    affiliation_variant text := ' msa - ' || upper(left(fixture_tag, 16)) || ' ';
    licence_number text := 'MSL' || left(fixture_tag, 16);
    v_manager_id bigint;
    v_reviewer_id bigint;
    v_disabled_id bigint;
    v_outsider_id bigint;
    v_club_id bigint;
    v_second_club_id bigint;
    v_affiliation_id bigint;
    v_competing_affiliation_id bigint;
    v_cross_sport_affiliation_id bigint;
    v_licence_id bigint;
    v_resubmission_id bigint;
    v_competing_licence_id bigint;
    v_ad_id bigint;
    v_basket_ad_id bigint;
    v_valid_until timestamptz := now() + interval '30 days';
BEGIN
    INSERT INTO accounts (email, email_verified_at)
    VALUES ('clubs-manager-' || fixture_tag || '@example.invalid', now()) RETURNING id INTO v_manager_id;
    INSERT INTO accounts (email, email_verified_at)
    VALUES ('clubs-reviewer-' || fixture_tag || '@example.invalid', now()) RETURNING id INTO v_reviewer_id;
    INSERT INTO accounts (email, email_verified_at)
    VALUES ('clubs-disabled-' || fixture_tag || '@example.invalid', now()) RETURNING id INTO v_disabled_id;
    INSERT INTO accounts (email, email_verified_at)
    VALUES ('clubs-outsider-' || fixture_tag || '@example.invalid', now()) RETURNING id INTO v_outsider_id;

    INSERT INTO verification_reviewers (account_id, disabled_at)
    VALUES (v_reviewer_id, NULL), (v_manager_id, NULL), (v_disabled_id, now());

    INSERT INTO clubs (name, city) VALUES ('Club de test ' || fixture_tag, 'Ville de test')
    RETURNING id INTO v_club_id;
    INSERT INTO clubs (name, city) VALUES ('Autre club de test ' || fixture_tag, 'Ville de test')
    RETURNING id INTO v_second_club_id;
    INSERT INTO club_memberships (club_id, account_id, role)
    VALUES (v_club_id, v_manager_id, 'MANAGER'), (v_second_club_id, v_outsider_id, 'MANAGER');
    INSERT INTO teams (club_id, sport_code, name)
    VALUES (v_club_id, 'FOOTBALL', 'Football de test'), (v_club_id, 'BASKET', 'Basket de test'),
           (v_second_club_id, 'FOOTBALL', 'Autre équipe de football de test'),
           (v_second_club_id, 'BASKET', 'Autre équipe de basket de test');

    BEGIN
        INSERT INTO clubs (name, city) VALUES (' CLUB   DE TEST ' || upper(fixture_tag), '  VILLE DE   TEST ');
        RAISE EXCEPTION 'Une fiche club identique a été créée malgré les espaces et la casse';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO teams (club_id, sport_code, name) VALUES (v_club_id, 'FOOTBALL', 'Football   DE test ');
        RAISE EXCEPTION 'Une équipe identique a été créée malgré les espaces et la casse';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    BEGIN
        PERFORM submit_club_verification(v_club_id, 'FOOTBALL', v_manager_id, 'AFFILIATION', 'TEST', ' - ');
        RAISE EXCEPTION 'Une demande sans justificatif a été acceptée';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        PERFORM submit_club_verification(v_club_id, 'FOOTBALL', v_outsider_id, 'AFFILIATION', 'TEST', affiliation_number);
        RAISE EXCEPTION 'Une personne étrangère au club a soumis une vérification';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    INSERT INTO club_memberships (club_id, account_id, role, approved_at, revoked_at)
    VALUES (v_club_id, v_outsider_id, 'MANAGER', now() - interval '1 day', now());
    BEGIN
        PERFORM submit_club_verification(v_club_id, 'FOOTBALL', v_outsider_id, 'AFFILIATION', 'TEST', affiliation_number);
        RAISE EXCEPTION 'Un ancien représentant révoqué a soumis une vérification';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    v_affiliation_id := submit_club_verification(v_club_id, 'FOOTBALL', v_manager_id, 'AFFILIATION', 'TEST', affiliation_number);
    IF NOT EXISTS (
        SELECT 1 FROM club_verifications
        WHERE id = v_affiliation_id AND club_id = v_club_id AND sport_code = 'FOOTBALL'
          AND applicant_account_id = v_manager_id AND credential_id IS NOT NULL AND status = 'PENDING'
    ) THEN
        RAISE EXCEPTION 'La demande d’affiliation n’a pas été créée en attente';
    END IF;

    BEGIN
        PERFORM submit_club_verification(v_club_id, 'FOOTBALL', v_manager_id, 'AFFILIATION', 'TEST', affiliation_number || '02');
        RAISE EXCEPTION 'Deux demandes en cours ont été acceptées pour le même club et le même sport';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    v_competing_affiliation_id := submit_club_verification(
        v_second_club_id, 'FOOTBALL', v_outsider_id, 'AFFILIATION', 't e-st', affiliation_variant
    );
    IF NOT EXISTS (
        SELECT 1 FROM club_verifications AS original
        JOIN club_verifications AS competing USING (credential_id)
        WHERE original.id = v_affiliation_id AND competing.id = v_competing_affiliation_id
          AND original.status = 'PENDING' AND competing.status = 'PENDING'
    ) THEN
        RAISE EXCEPTION 'Les demandes en attente doivent partager le même justificatif normalisé';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM club_verification_queue WHERE id = v_affiliation_id AND possible_conflict) THEN
        RAISE EXCEPTION 'Le panel doit signaler les demandes concurrentes sans les rejeter';
    END IF;
    BEGIN
        PERFORM review_club_verification(v_affiliation_id, v_outsider_id, 'APPROVED', 'Essai hors administration', v_valid_until);
        RAISE EXCEPTION 'Un compte sans droit de vérification a pu approuver';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM review_club_verification(v_affiliation_id, v_disabled_id, 'APPROVED', 'Essai après désactivation', v_valid_until);
        RAISE EXCEPTION 'Un compte de vérification désactivé a pu approuver';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM review_club_verification(v_affiliation_id, v_manager_id, 'APPROVED', 'Essai d’auto-approbation', v_valid_until);
        RAISE EXCEPTION 'Un demandeur qui peut vérifier a approuvé sa propre demande';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM review_club_verification(v_affiliation_id, v_reviewer_id, 'SUSPENDED', 'Essai de transition invalide');
        RAISE EXCEPTION 'Une demande en attente est passée directement en suspension';
    EXCEPTION WHEN check_violation THEN NULL;
    END;

    INSERT INTO ads (club_id, sport_code, author_account_id, title, area_code)
    VALUES (v_club_id, 'FOOTBALL', v_manager_id, 'Annonce de football de test', 'TEST-ZONE')
    RETURNING id INTO v_ad_id;

    PERFORM review_club_verification(v_affiliation_id, v_reviewer_id, 'APPROVED', 'Affiliation contrôlée', v_valid_until, 'VALID');
    IF NOT EXISTS (
        SELECT 1 FROM club_verifications
        WHERE id = v_affiliation_id AND status = 'APPROVED' AND valid_until = v_valid_until
    ) THEN
        RAISE EXCEPTION 'L’approbation de l’affiliation ou sa date de fin manque';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM club_verification_expirations WHERE id = v_affiliation_id AND NOT expired)
        OR NOT EXISTS (SELECT 1 FROM club_verification_history WHERE verification_id = v_affiliation_id AND reason_code = 'VALID')
        OR NOT EXISTS (SELECT 1 FROM club_verification_queue WHERE id = v_competing_affiliation_id AND holder_mismatch) THEN
        RAISE EXCEPTION 'Échéance, motif ou conflit de titulaire absent du panel';
    END IF;
    BEGIN
        PERFORM review_club_verification(v_competing_affiliation_id, v_reviewer_id, 'APPROVED', 'Essai de double affiliation');
        RAISE EXCEPTION 'Deux clubs ont pu faire approuver la même affiliation normalisée dans le même sport';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    PERFORM review_club_verification(v_competing_affiliation_id, v_reviewer_id, 'REJECTED', 'Affiliation d’un autre club');

    v_cross_sport_affiliation_id := submit_club_verification(
        v_second_club_id, 'BASKET', v_outsider_id, 'AFFILIATION', 'TEST', affiliation_variant
    );
    BEGIN
        PERFORM review_club_verification(v_cross_sport_affiliation_id, v_reviewer_id, 'APPROVED', 'Essai dans un autre sport');
        RAISE EXCEPTION 'Un autre sport a permis d’attribuer l’affiliation à un autre club';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    IF EXISTS (
        SELECT 1 FROM club_memberships
        WHERE club_id = v_club_id AND account_id = v_manager_id AND approved_at IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'La vérification du club a aussi approuvé le mandat du représentant';
    END IF;
    BEGIN
        UPDATE ads SET status = 'PUBLISHED' WHERE id = v_ad_id;
        RAISE EXCEPTION 'Un représentant dont le mandat est en attente a pu publier pour un club vérifié';
    EXCEPTION WHEN check_violation THEN NULL;
    END;

    UPDATE club_memberships SET approved_at = now() WHERE club_id = v_club_id AND account_id = v_manager_id;
    UPDATE ads SET status = 'PUBLISHED' WHERE id = v_ad_id;
    IF NOT EXISTS (SELECT 1 FROM published_ads WHERE id = v_ad_id) THEN
        RAISE EXCEPTION 'L’annonce de football d’un représentant autorisé reste invisible';
    END IF;
    BEGIN
        UPDATE ads SET sport_code = 'BASKET' WHERE id = v_ad_id;
        RAISE EXCEPTION 'Une annonce publiée est passée sur un sport où le club n’est pas vérifié';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO ads (club_id, sport_code, author_account_id, title, area_code, status)
        VALUES (v_club_id, 'BASKET', v_manager_id, 'Annonce de basket sans vérification', 'TEST-ZONE', 'PUBLISHED');
        RAISE EXCEPTION 'L’approbation football a permis de publier en basket';
    EXCEPTION WHEN check_violation THEN NULL;
    END;

    v_licence_id := submit_club_verification(v_club_id, 'BASKET', v_manager_id, 'PERSONAL_LICENSE', 'TEST', licence_number);
    PERFORM review_club_verification(v_licence_id, v_reviewer_id, 'REJECTED', 'Document illisible');
    v_resubmission_id := submit_club_verification(v_club_id, 'BASKET', v_manager_id, 'PERSONAL_LICENSE', 'TEST', licence_number);
    IF v_resubmission_id IS NOT DISTINCT FROM v_licence_id OR NOT EXISTS (
        SELECT 1 FROM club_verifications
        WHERE id = v_licence_id AND status = 'REJECTED'
    ) OR NOT EXISTS (
        SELECT 1 FROM club_verifications
        WHERE id = v_resubmission_id AND club_id = v_club_id AND sport_code = 'BASKET' AND status = 'PENDING'
    ) THEN
        RAISE EXCEPTION 'La nouvelle demande a remplacé la demande rejetée ou n’a pas libéré son créneau';
    END IF;
    PERFORM review_club_verification(v_resubmission_id, v_reviewer_id, 'APPROVED', 'Licence contrôlée', v_valid_until);
    v_competing_licence_id := submit_club_verification(
        v_second_club_id, 'FOOTBALL', v_outsider_id, 'PERSONAL_LICENSE', 'TEST', licence_number
    );
    BEGIN
        PERFORM review_club_verification(v_competing_licence_id, v_reviewer_id, 'APPROVED', 'Essai avec la licence d’un tiers');
        RAISE EXCEPTION 'La licence a été approuvée pour un autre titulaire dans un autre sport';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    INSERT INTO ads (club_id, sport_code, author_account_id, title, area_code, status)
    VALUES (v_club_id, 'BASKET', v_manager_id, 'Annonce de basket de test', 'TEST-ZONE', 'PUBLISHED')
    RETURNING id INTO v_basket_ad_id;
    IF NOT EXISTS (SELECT 1 FROM published_ads WHERE id = v_basket_ad_id) THEN
        RAISE EXCEPTION 'La licence vérifiée ne permet pas de publier en basket';
    END IF;

    PERFORM review_club_verification(v_affiliation_id, v_reviewer_id, 'SUSPENDED', 'Contrôle du justificatif');
    IF EXISTS (SELECT 1 FROM published_ads WHERE id = v_ad_id)
        OR NOT EXISTS (SELECT 1 FROM published_ads WHERE id = v_basket_ad_id) THEN
        RAISE EXCEPTION 'La suspension doit masquer les annonces football et préserver les annonces basket';
    END IF;
    BEGIN
        INSERT INTO ads (club_id, sport_code, author_account_id, title, area_code, status)
        VALUES (v_club_id, 'FOOTBALL', v_manager_id, 'Tentative après suspension', 'TEST-ZONE', 'PUBLISHED');
        RAISE EXCEPTION 'Une nouvelle annonce a été publiée après suspension du club pour ce sport';
    EXCEPTION WHEN check_violation THEN NULL;
    END;

    IF NOT EXISTS (
        SELECT 1 FROM club_verification_history
        WHERE verification_id = v_affiliation_id AND previous_status = 'PENDING' AND status = 'APPROVED'
          AND actor_account_id = v_reviewer_id AND reason = 'Affiliation contrôlée' AND recorded_at IS NOT NULL
    ) OR NOT EXISTS (
        SELECT 1 FROM club_verification_history
        WHERE verification_id = v_affiliation_id AND previous_status = 'APPROVED' AND status = 'SUSPENDED'
          AND actor_account_id = v_reviewer_id AND reason = 'Contrôle du justificatif' AND recorded_at IS NOT NULL
    ) OR NOT EXISTS (
        SELECT 1 FROM club_verification_history
        WHERE verification_id = v_licence_id AND previous_status = 'PENDING' AND status = 'REJECTED'
          AND actor_account_id = v_reviewer_id AND reason = 'Document illisible' AND recorded_at IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'L’historique de vérification ne conserve pas les décisions et leur auteur';
    END IF;

    -- Simuler le passage de la date, sans ralentir la suite avec une temporisation.
    UPDATE club_verifications SET valid_until = statement_timestamp() - interval '1 minute'
    WHERE id = v_resubmission_id;
    IF EXISTS (SELECT 1 FROM published_ads WHERE id = v_basket_ad_id)
        OR EXISTS (SELECT 1 FROM verified_club_sports WHERE club_id = v_club_id AND sport_code = 'BASKET')
        OR NOT EXISTS (SELECT 1 FROM club_verification_expirations WHERE id = v_resubmission_id AND expired) THEN
        RAISE EXCEPTION 'Une échéance dépassée doit retirer le badge et les annonces sans tâche planifiée';
    END IF;
    PERFORM review_club_verification(v_resubmission_id, v_reviewer_id, 'EXPIRED', 'Fin de saison', NULL, 'EXPIRED');
    v_licence_id := submit_club_verification(
        v_club_id, 'BASKET', v_manager_id, 'PERSONAL_LICENSE', 'TEST', licence_number, '2027-2028'
    );
    IF NOT EXISTS (SELECT 1 FROM club_verification_queue WHERE id = v_licence_id AND renewal AND season = '2027-2028')
        OR (SELECT count(*) FROM verification_credentials WHERE credential_number = upper(licence_number)) <> 1 THEN
        RAISE EXCEPTION 'Le renouvellement doit réutiliser le justificatif et garder son historique';
    END IF;
    PERFORM review_club_verification(v_licence_id, v_reviewer_id, 'IN_REVIEW', 'Examen de la licence');
    PERFORM review_club_verification(v_licence_id, v_reviewer_id, 'NEEDS_INFO', 'Numéro à relire');
    BEGIN
        PERFORM review_club_verification(v_licence_id, v_reviewer_id, 'APPROVED', 'Essai', now() - interval '1 day');
        RAISE EXCEPTION 'Une licence expirée a été approuvée';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    PERFORM review_club_verification(v_licence_id, v_reviewer_id, 'APPROVED', 'Renouvellement vérifié', v_valid_until);
    IF (SELECT count(*) FROM published_ads WHERE id = v_basket_ad_id) <> 1 THEN
        RAISE EXCEPTION 'Un renouvellement doit rétablir une seule annonce';
    END IF;
    UPDATE club_memberships SET revoked_at = clock_timestamp() WHERE club_id = v_club_id AND account_id = v_manager_id;
    IF EXISTS (SELECT 1 FROM published_ads WHERE id = v_basket_ad_id)
        OR NOT EXISTS (SELECT 1 FROM verified_club_sports WHERE club_id = v_club_id AND sport_code = 'BASKET') THEN
        RAISE EXCEPTION 'La révocation doit retirer les annonces du représentant sans suspendre le club';
    END IF;
    RAISE NOTICE 'Scénarios de vérification des clubs validés.';
END
$$;
ROLLBACK;
