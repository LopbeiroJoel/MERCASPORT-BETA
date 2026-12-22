\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

DO $$
DECLARE
    v_player_id bigint;
    v_manager_id bigint;
    v_outsider_id bigint;
    v_club_id bigint;
    v_verification_id bigint;
    v_team_a bigint;
    v_team_b bigint;
    v_team_basket bigint;
    v_team_handball bigint;
    v_old_registration bigint;
    v_new_registration bigint;
    v_coach_registration bigint;
    v_ad_id bigint;
    v_handball_ad_id bigint;
    v_application_id bigint;
    v_conversation_id bigint;
    v_match_id bigint;
    v_training_id bigint;
    v_poll_a bigint;
    v_poll_b bigint;
    v_choice_a bigint;
    v_choice_b bigint;
BEGIN
    INSERT INTO sports (code, label) VALUES
        ('TEST_FOOTBALL', 'Football de test'),
        ('TEST_BASKET', 'Basket de test'),
        ('TEST_EXTRA', 'Nouveau sport de test');
    INSERT INTO positions (sport_code, code, label) VALUES
        ('TEST_FOOTBALL', 'TEST_GOALKEEPER', 'Gardien'),
        ('TEST_BASKET', 'TEST_POINT_GUARD', 'Meneur'),
        ('TEST_EXTRA', 'TEST_PIVOT', 'Pivot');

    IF (
        SELECT array_agg(code ORDER BY code COLLATE "C") FROM positions WHERE sport_code = 'HANDBALL'
    ) IS DISTINCT FROM ARRAY['CENTER_BACK', 'GOALKEEPER', 'LEFT_BACK', 'LEFT_WING', 'PIVOT', 'RIGHT_BACK', 'RIGHT_WING'] THEN
        RAISE EXCEPTION 'Les sept postes du référentiel handball sont incomplets ou incorrects';
    END IF;

    BEGIN
        INSERT INTO accounts (email) VALUES ('unverified@example.invalid');
        RAISE EXCEPTION 'Un compte sans date de confirmation a été accepté';
    EXCEPTION WHEN not_null_violation THEN NULL;
    END;
    INSERT INTO accounts (email, email_verified_at) VALUES ('player-v2-test@example.invalid', now()) RETURNING id INTO v_player_id;
    INSERT INTO accounts (email, email_verified_at) VALUES ('manager-v2-test@example.invalid', now()) RETURNING id INTO v_manager_id;
    INSERT INTO accounts (email, email_verified_at) VALUES ('outsider-v2-test@example.invalid', now()) RETURNING id INTO v_outsider_id;
    BEGIN
        INSERT INTO accounts (email, email_verified_at) VALUES ('PLAYER-V2-TEST@example.invalid', now());
        RAISE EXCEPTION 'Deux comptes ont la même adresse malgré la casse';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    INSERT INTO clubs (name, city) VALUES ('Club du test V2', 'Ville de test') RETURNING id INTO v_club_id;
    INSERT INTO club_memberships (club_id, account_id, role) VALUES (v_club_id, v_manager_id, 'MANAGER');
    INSERT INTO teams (club_id, sport_code, name) VALUES (v_club_id, 'TEST_FOOTBALL', 'Équipe A') RETURNING id INTO v_team_a;
    INSERT INTO teams (club_id, sport_code, name) VALUES (v_club_id, 'TEST_FOOTBALL', 'Équipe B') RETURNING id INTO v_team_b;
    INSERT INTO teams (club_id, sport_code, name) VALUES (v_club_id, 'TEST_BASKET', 'Équipe basket') RETURNING id INTO v_team_basket;
    INSERT INTO teams (club_id, sport_code, name) VALUES (v_club_id, 'HANDBALL', 'Équipe handball') RETURNING id INTO v_team_handball;
    INSERT INTO teams (club_id, sport_code, name) VALUES (v_club_id, 'TEST_EXTRA', 'Équipe du nouveau sport');

    BEGIN
        INSERT INTO player_profiles (account_id, sport_code, preferred_position_code)
        VALUES (v_player_id, 'TEST_FOOTBALL', 'TEST_POINT_GUARD');
        RAISE EXCEPTION 'Un poste de basket a été accepté sur un profil de football';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    INSERT INTO player_profiles (account_id, sport_code, preferred_position_code)
    VALUES (v_player_id, 'TEST_FOOTBALL', 'TEST_GOALKEEPER'),
           (v_player_id, 'TEST_BASKET', NULL),
           (v_player_id, 'HANDBALL', 'PIVOT'),
           (v_player_id, 'TEST_EXTRA', 'TEST_PIVOT'),
           (v_outsider_id, 'TEST_BASKET', NULL);
    INSERT INTO team_memberships (account_id, team_id, sport_code, role, started_at)
    VALUES (v_player_id, v_team_a, 'TEST_FOOTBALL', 'PLAYER', now() - interval '1 day')
    RETURNING id INTO v_old_registration;
    INSERT INTO team_memberships (account_id, team_id, sport_code, role)
    VALUES (v_player_id, v_team_basket, 'TEST_BASKET', 'PLAYER'),
           (v_player_id, v_team_handball, 'HANDBALL', 'PLAYER'),
           (v_player_id, v_team_b, 'TEST_FOOTBALL', 'COACH');
    INSERT INTO team_memberships (account_id, team_id, sport_code, role)
    VALUES (v_manager_id, v_team_b, 'TEST_FOOTBALL', 'COACH') RETURNING id INTO v_coach_registration;
    BEGIN
        INSERT INTO team_memberships (account_id, team_id, sport_code, role)
        VALUES (v_manager_id, v_team_a, 'TEST_BASKET', 'COACH');
        RAISE EXCEPTION 'Une inscription a été acceptée avec le mauvais sport pour son équipe';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO team_memberships (account_id, team_id, sport_code, role)
        VALUES (v_player_id, v_team_b, 'TEST_FOOTBALL', 'PLAYER');
        RAISE EXCEPTION 'Deux inscriptions joueur actives dans le même sport ont été acceptées';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO team_memberships (account_id, team_id, sport_code, role)
        VALUES (v_manager_id, v_team_a, 'TEST_FOOTBALL', 'PLAYER');
        RAISE EXCEPTION 'Un joueur sans profil de ce sport a été accepté';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    UPDATE team_memberships SET ended_at = now() WHERE id = v_old_registration;
    INSERT INTO team_memberships (account_id, team_id, sport_code, role)
    VALUES (v_player_id, v_team_b, 'TEST_FOOTBALL', 'PLAYER') RETURNING id INTO v_new_registration;

    BEGIN
        INSERT INTO ads (club_id, team_id, sport_code, author_account_id, title, area_code, status)
        VALUES (v_club_id, v_team_b, 'TEST_FOOTBALL', v_manager_id, 'Annonce V2', 'TEST-ZONE', 'PUBLISHED');
        RAISE EXCEPTION 'Un représentant en attente a pu publier';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    INSERT INTO verification_reviewers (account_id) VALUES (v_outsider_id);
    v_verification_id := submit_club_verification(
        v_club_id, 'TEST_FOOTBALL', v_manager_id, 'AFFILIATION', 'TEST', '001-F'
    );
    PERFORM review_club_verification(v_verification_id, v_outsider_id, 'APPROVED', 'Affiliation vérifiée');
    UPDATE club_memberships AS membership
    SET approved_at = now()
    WHERE membership.club_id = v_club_id AND membership.account_id = v_manager_id;
    INSERT INTO ads (club_id, team_id, sport_code, author_account_id, title, area_code, status)
    VALUES (v_club_id, v_team_b, 'TEST_FOOTBALL', v_manager_id, 'Annonce V2', 'TEST-ZONE', 'PUBLISHED')
    RETURNING id INTO v_ad_id;

    INSERT INTO ads (club_id, team_id, sport_code, author_account_id, title, area_code, position_code)
    VALUES (v_club_id, v_team_handball, 'HANDBALL', v_manager_id, 'Annonce handball V2', 'TEST-ZONE', 'PIVOT')
    RETURNING id INTO v_handball_ad_id;
    BEGIN
        UPDATE ads SET status = 'PUBLISHED' WHERE id = v_handball_ad_id;
        RAISE EXCEPTION 'La validation en football a permis de publier l’annonce du club en handball';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    v_verification_id := submit_club_verification(
        v_club_id, 'HANDBALL', v_manager_id, 'AFFILIATION', 'TEST', '001-H'
    );
    PERFORM review_club_verification(v_verification_id, v_outsider_id, 'APPROVED', 'Affiliation handball vérifiée');
    UPDATE ads SET status = 'PUBLISHED' WHERE id = v_handball_ad_id;
    IF NOT EXISTS (
        SELECT 1 FROM published_ads WHERE id = v_handball_ad_id AND sport_code = 'HANDBALL' AND position_code = 'PIVOT'
    ) THEN
        RAISE EXCEPTION 'L’annonce de handball est invisible après la validation du club pour ce sport';
    END IF;

    INSERT INTO ads (publisher_kind, sport_code, author_account_id, title, area_code, status)
    VALUES ('PLAYER', 'TEST_BASKET', v_player_id, 'Annonce joueur V2', 'TEST-ZONE', 'PUBLISHED');
    BEGIN
        INSERT INTO ads (club_id, team_id, sport_code, author_account_id, title, area_code, position_code)
        VALUES (v_club_id, v_team_b, 'TEST_FOOTBALL', v_manager_id, 'Mauvais poste', 'TEST-ZONE', 'TEST_POINT_GUARD');
        RAISE EXCEPTION 'Un poste incompatible a été accepté sur une annonce';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;

    INSERT INTO applications (ad_id, applicant_account_id, sport_code)
    VALUES (v_ad_id, v_player_id, 'TEST_FOOTBALL') RETURNING id INTO v_application_id;
    BEGIN
        INSERT INTO applications (ad_id, applicant_account_id, sport_code)
        VALUES (v_ad_id, v_outsider_id, 'TEST_BASKET');
        RAISE EXCEPTION 'Une candidature dans un autre sport a été acceptée';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO applications (ad_id, applicant_account_id, sport_code)
        VALUES (v_ad_id, v_player_id, 'TEST_FOOTBALL');
        RAISE EXCEPTION 'Une candidature en double a été acceptée';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    UPDATE applications SET status = 'ACCEPTED' WHERE id = v_application_id;
    IF NOT EXISTS (
        SELECT 1 FROM application_status_history AS history
        WHERE history.application_id = v_application_id AND history.previous_status = 'SUBMITTED' AND history.status = 'ACCEPTED'
    ) THEN
        RAISE EXCEPTION 'Le changement de statut de la candidature manque dans son historique';
    END IF;

    INSERT INTO conversations (application_id) VALUES (v_application_id) RETURNING id INTO v_conversation_id;
    INSERT INTO conversation_participants (conversation_id, account_id)
    VALUES (v_conversation_id, v_player_id), (v_conversation_id, v_manager_id);
    INSERT INTO messages (conversation_id, sender_account_id, body)
    VALUES (v_conversation_id, v_player_id, 'Message de test');
    BEGIN
        INSERT INTO messages (conversation_id, sender_account_id, body)
        VALUES (v_conversation_id, v_outsider_id, 'Message interdit');
        RAISE EXCEPTION 'Un tiers a pu écrire dans une conversation';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;

    INSERT INTO team_events (team_id, kind, title, starts_at, ends_at)
    VALUES (v_team_b, 'MATCH', 'Match de test', now(), now() + interval '1 hour') RETURNING id INTO v_match_id;
    INSERT INTO team_events (team_id, kind, title, starts_at, ends_at)
    VALUES (v_team_b, 'TRAINING', 'Entraînement de test', now(), now() + interval '1 hour') RETURNING id INTO v_training_id;
    INSERT INTO event_attendance (event_id, team_id, team_membership_id, account_id, status)
    VALUES (v_training_id, v_team_b, v_new_registration, v_player_id, 'COMING');
    INSERT INTO polls (team_id, event_id, question) VALUES (v_team_b, v_training_id, 'Disponible ?') RETURNING id INTO v_poll_a;
    INSERT INTO polls (team_id, question) VALUES (v_team_b, 'Autre question') RETURNING id INTO v_poll_b;
    INSERT INTO poll_options (poll_id, label) VALUES (v_poll_a, 'Oui') RETURNING id INTO v_choice_a;
    INSERT INTO poll_options (poll_id, label) VALUES (v_poll_b, 'Non') RETURNING id INTO v_choice_b;
    BEGIN
        INSERT INTO poll_votes (poll_id, option_id, team_id, team_membership_id, account_id)
        VALUES (v_poll_a, v_choice_b, v_team_b, v_new_registration, v_player_id);
        RAISE EXCEPTION 'Un vote pour l’option d’un autre sondage a été accepté';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    INSERT INTO poll_votes (poll_id, option_id, team_id, team_membership_id, account_id)
    VALUES (v_poll_a, v_choice_a, v_team_b, v_new_registration, v_player_id);

    BEGIN
        INSERT INTO lineups (event_id, team_id, sport_code) VALUES (v_training_id, v_team_b, 'TEST_FOOTBALL');
        RAISE EXCEPTION 'Une composition a été acceptée pour un entraînement';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    INSERT INTO lineups (event_id, team_id, sport_code) VALUES (v_match_id, v_team_b, 'TEST_FOOTBALL');
    BEGIN
        INSERT INTO lineup_entries (event_id, team_id, sport_code, team_membership_id, account_id, slot)
        VALUES (v_match_id, v_team_b, 'TEST_FOOTBALL', v_coach_registration, v_manager_id, 1);
        RAISE EXCEPTION 'Une inscription d’entraîneur a été utilisée comme joueur en composition';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    INSERT INTO lineup_entries (event_id, team_id, sport_code, team_membership_id, account_id, slot, position_code)
    VALUES (v_match_id, v_team_b, 'TEST_FOOTBALL', v_new_registration, v_player_id, 1, 'TEST_GOALKEEPER');
    RAISE NOTICE 'Scénarios d’intégrité MercaSport 2.0 validés.';
END
$$;
ROLLBACK;
