\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

DO $$
DECLARE
    first_digest bytea := decode(repeat('11', 32), 'hex');
    second_digest bytea := decode(repeat('22', 32), 'hex');
    expired_digest bytea := decode(repeat('33', 32), 'hex');
    import_digest bytea := decode(repeat('44', 32), 'hex');
    test_email text := 'registration-v2-test@example.invalid';
    expired_email text := 'registration-v2-expired@example.invalid';
    imported_email text := 'registration-v2-import@example.invalid';
    initial_pending bigint;
    initial_confirmed bigint;
    current_pending bigint;
    current_confirmed bigint;
    confirmed_id bigint;
    original_expiry timestamptz;
BEGIN
    SELECT pending_active, confirmed
    INTO initial_pending, initial_confirmed
    FROM email_registration_counts();

    IF NOT request_email_registration(E'\tRegistration-V2-Test@EXAMPLE.INVALID \r\n', first_digest) THEN
        RAISE EXCEPTION 'La demande d’inscription normalisée a été rejetée';
    END IF;
    SELECT expires_at INTO original_expiry FROM pending_email_registrations WHERE email = test_email;
    IF NOT FOUND OR EXISTS (SELECT 1 FROM accounts WHERE email = test_email) THEN
        RAISE EXCEPTION 'Une demande doit être temporaire sans compte créé';
    END IF;
    SELECT pending_active, confirmed
    INTO current_pending, current_confirmed
    FROM email_registration_counts();
    IF current_pending <> initial_pending + 1 OR current_confirmed <> initial_confirmed THEN
        RAISE EXCEPTION 'Les compteurs doivent séparer une demande et un compte validé';
    END IF;

    IF request_email_registration(test_email, first_digest)
        OR (SELECT expires_at FROM pending_email_registrations WHERE email = test_email)
            IS DISTINCT FROM original_expiry THEN
        RAISE EXCEPTION 'Le même jeton ne doit pas prolonger la demande';
    END IF;
    IF NOT request_email_registration(upper(test_email), second_digest) THEN
        RAISE EXCEPTION 'La réémission n’a pas remplacé le jeton';
    END IF;
    IF (SELECT count(*) FROM pending_email_registrations WHERE email = test_email) <> 1
        OR confirm_email_registration(first_digest) IS NOT NULL THEN
        RAISE EXCEPTION 'Une réémission a laissé une demande en double ou le jeton précédent actif';
    END IF;

    confirmed_id := confirm_email_registration(second_digest);
    IF confirmed_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM accounts WHERE id = confirmed_id AND email = test_email AND email_verified_at IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'La confirmation valide n’a pas créé le compte';
    END IF;
    IF EXISTS (SELECT 1 FROM pending_email_registrations WHERE email = test_email)
        OR confirm_email_registration(second_digest) IS NOT NULL
        OR request_email_registration(upper(test_email) || chr(9), first_digest) THEN
        RAISE EXCEPTION 'Un compte confirmé ne doit conserver aucune demande et son jeton ne peut être rejoué';
    END IF;
    SELECT pending_active, confirmed
    INTO current_pending, current_confirmed
    FROM email_registration_counts();
    IF current_pending <> initial_pending OR current_confirmed <> initial_confirmed + 1 THEN
        RAISE EXCEPTION 'Les compteurs finaux de demande et de compte sont incorrects';
    END IF;

    PERFORM request_email_registration(expired_email, expired_digest);
    UPDATE pending_email_registrations
    SET requested_at = clock_timestamp() - interval '60 minutes',
        expires_at = clock_timestamp() - interval '30 minutes'
    WHERE email = expired_email;
    IF confirm_email_registration(expired_digest) IS NOT NULL
        OR EXISTS (SELECT 1 FROM accounts WHERE email = expired_email)
        OR (SELECT pending_active FROM email_registration_counts()) <> initial_pending THEN
        RAISE EXCEPTION 'Une demande expirée ne peut plus être confirmée ou comptée';
    END IF;
    PERFORM purge_expired_email_registrations();
    IF EXISTS (SELECT 1 FROM pending_email_registrations WHERE email = expired_email) THEN
        RAISE EXCEPTION 'Le nettoyage n’a pas supprimé la demande expirée';
    END IF;

    PERFORM request_email_registration(imported_email, import_digest);
    INSERT INTO accounts (email, email_verified_at)
    VALUES (upper(imported_email), clock_timestamp());
    IF EXISTS (SELECT 1 FROM pending_email_registrations WHERE email = imported_email)
        OR confirm_email_registration(import_digest) IS NOT NULL THEN
        RAISE EXCEPTION 'Une insertion privilégiée a laissé une demande concurrente';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_proc AS routine
        CROSS JOIN LATERAL aclexplode(coalesce(routine.proacl, acldefault('f', routine.proowner))) AS privilege
        WHERE routine.pronamespace = 'mercasport_v2'::regnamespace
            AND routine.proname IN (
                'request_email_registration', 'confirm_email_registration',
                'email_registration_counts', 'purge_expired_email_registrations'
            )
            AND privilege.grantee = 0 AND privilege.privilege_type = 'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'Le rôle PUBLIC peut invoquer une fonction de vérification';
    END IF;
    RAISE NOTICE 'Scénarios de confirmation e-mail et de déduplication validés.';
END
$$;
ROLLBACK;
