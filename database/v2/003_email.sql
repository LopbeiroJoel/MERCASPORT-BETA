BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

CREATE FUNCTION registration_email_key(p_email text)
RETURNS text
LANGUAGE sql
IMMUTABLE STRICT
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT lower(regexp_replace(p_email, '^[[:space:]]+|[[:space:]]+$', '', 'g'));
$$;

ALTER TABLE accounts ADD CONSTRAINT accounts_canonical_registration_email CHECK (
    email = registration_email_key(email) AND email ~ '^[^@[:space:]]+@[^@[:space:]]+$'
);

CREATE TABLE pending_email_registrations (
    email text PRIMARY KEY CHECK (
        email = registration_email_key(email) AND email ~ '^[^@[:space:]]+@[^@[:space:]]+$'
    ),
    token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
    requested_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL CHECK (expires_at > requested_at)
);

CREATE INDEX pending_email_registrations_expiration_idx ON pending_email_registrations (expires_at);

CREATE FUNCTION lock_registration_email(p_email text)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    -- Après avoir attendu le verrou, la prochaine instruction doit voir les écritures concurrentes.
    IF current_setting('transaction_isolation') NOT IN ('read committed', 'read uncommitted') THEN
        RAISE EXCEPTION 'Les inscriptions e-mail utilisent une transaction READ COMMITTED'
            USING ERRCODE = 'feature_not_supported';
    END IF;
    -- 256 compartiments bornent les verrous même lorsqu'un import crée beaucoup de comptes.
    PERFORM pg_advisory_xact_lock(1946812396, (hashtextextended(p_email, 0) & 255)::integer);
END;
$$;

CREATE FUNCTION normalize_and_lock_account_email()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, mercasport_v2, pg_temp
AS $$
BEGIN
    NEW.email := registration_email_key(NEW.email);
    IF NEW.email IS NULL THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        IF NEW.email = OLD.email THEN
            RETURN NEW;
        END IF;
        IF NEW.email_verified_at IS NOT DISTINCT FROM OLD.email_verified_at THEN
            RAISE EXCEPTION 'Une nouvelle adresse e-mail exige une nouvelle confirmation'
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;
    PERFORM lock_registration_email(NEW.email);
    RETURN NEW;
END;
$$;

CREATE FUNCTION clear_confirmed_email_registration()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, mercasport_v2, pg_temp
AS $$
BEGIN
    DELETE FROM pending_email_registrations WHERE email = NEW.email;
    RETURN NULL;
END;
$$;

-- Prendre le verrou avant la vérification d'unicité de accounts évite d'inverser
-- l'ordre des verrous entre une confirmation et un import privilégié.
CREATE TRIGGER accounts_normalize_and_lock_registration_email
    BEFORE INSERT OR UPDATE OF email ON accounts
    FOR EACH ROW EXECUTE FUNCTION normalize_and_lock_account_email();

CREATE TRIGGER accounts_clear_confirmed_registration_on_insert
    AFTER INSERT ON accounts
    FOR EACH ROW EXECUTE FUNCTION clear_confirmed_email_registration();

CREATE TRIGGER accounts_clear_confirmed_registration_on_update
    AFTER UPDATE OF email ON accounts
    FOR EACH ROW
    WHEN (OLD.email IS DISTINCT FROM NEW.email)
    EXECUTE FUNCTION clear_confirmed_email_registration();

CREATE FUNCTION request_email_registration(p_email text, p_token_digest bytea)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, mercasport_v2, pg_temp
AS $$
DECLARE
    normalized_email text := registration_email_key(p_email);
    issued_at timestamptz;
BEGIN
    IF normalized_email IS NULL OR octet_length(normalized_email) > 254
        OR normalized_email !~ '^[^@[:space:]]+@[^@[:space:]]+$'
        OR p_token_digest IS NULL OR octet_length(p_token_digest) <> 32 THEN
        RAISE EXCEPTION 'Adresse e-mail ou empreinte de confirmation invalide'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;

    PERFORM lock_registration_email(normalized_email);

    IF EXISTS (SELECT 1 FROM accounts WHERE lower(email) = normalized_email) THEN
        RETURN false;
    END IF;

    issued_at := clock_timestamp();
    INSERT INTO pending_email_registrations AS request (email, token_digest, requested_at, expires_at)
    VALUES (normalized_email, p_token_digest, issued_at, issued_at + interval '30 minutes')
    ON CONFLICT (email) DO UPDATE SET
        token_digest = EXCLUDED.token_digest,
        requested_at = EXCLUDED.requested_at,
        expires_at = EXCLUDED.expires_at
    WHERE request.token_digest <> EXCLUDED.token_digest;

    RETURN FOUND;
END;
$$;

CREATE FUNCTION confirm_email_registration(p_token_digest bytea)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, mercasport_v2, pg_temp
AS $$
DECLARE
    normalized_email text;
    confirmed_account_id bigint;
BEGIN
    SELECT request.email INTO normalized_email
    FROM pending_email_registrations AS request
    WHERE request.token_digest = p_token_digest;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    -- Relire le jeton après le verrou : une réémission a pu le remplacer entre-temps.
    PERFORM lock_registration_email(normalized_email);

    IF NOT EXISTS (
        SELECT 1 FROM pending_email_registrations
        WHERE email = normalized_email AND token_digest = p_token_digest AND expires_at > clock_timestamp()
    ) THEN
        RETURN NULL;
    END IF;

    INSERT INTO accounts (email, email_verified_at)
    VALUES (normalized_email, clock_timestamp())
    RETURNING id INTO confirmed_account_id;
    RETURN confirmed_account_id;
END;
$$;

CREATE FUNCTION email_registration_counts()
RETURNS TABLE (pending_active bigint, confirmed bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, mercasport_v2, pg_temp
AS $$
    SELECT
        (SELECT count(*) FROM pending_email_registrations WHERE expires_at > statement_timestamp()),
        (SELECT count(*) FROM accounts);
$$;

CREATE FUNCTION purge_expired_email_registrations()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, mercasport_v2, pg_temp
AS $$
DECLARE
    removed bigint;
BEGIN
    DELETE FROM pending_email_registrations WHERE expires_at <= statement_timestamp();
    GET DIAGNOSTICS removed = ROW_COUNT;
    RETURN removed;
END;
$$;

REVOKE ALL ON TABLE pending_email_registrations FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION
    registration_email_key(text),
    lock_registration_email(text),
    normalize_and_lock_account_email(),
    clear_confirmed_email_registration(),
    request_email_registration(text, bytea),
    confirm_email_registration(bytea),
    email_registration_counts(),
    purge_expired_email_registrations()
FROM PUBLIC;

COMMIT;
