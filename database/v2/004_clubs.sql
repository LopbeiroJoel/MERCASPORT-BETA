BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

-- Les mêmes règles valent pour l'audit et pour les écritures concurrentes.
CREATE FUNCTION normalized_label(value text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT btrim(regexp_replace(lower(value), '[[:space:]]+', ' ', 'g'));
$$;

ALTER TABLE clubs ADD CONSTRAINT clubs_labels_present
    CHECK (normalized_label(name) <> '' AND normalized_label(city) <> '');
ALTER TABLE teams ADD CONSTRAINT teams_label_present CHECK (normalized_label(name) <> '');

-- Un homonyme exact doit être distingué par son nom officiel ou sa localité avant insertion.
CREATE UNIQUE INDEX clubs_name_city_key ON clubs (normalized_label(name), normalized_label(city));
CREATE UNIQUE INDEX teams_name_key ON teams (club_id, sport_code, normalized_label(name));

CREATE TABLE verification_reviewers (
    account_id bigint PRIMARY KEY REFERENCES accounts(id),
    disabled_at timestamptz
);

-- Une preuve partagée entre plusieurs demandes n'est enregistrée qu'une fois.
-- Le premier dépôt ne réserve aucun droit. Seule la décision humaine fixe le titulaire.
CREATE TABLE verification_credentials (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('AFFILIATION', 'PERSONAL_LICENSE')),
    federation_code text NOT NULL CHECK (federation_code ~ '^[A-Z0-9]{1,48}$'),
    credential_number text NOT NULL CHECK (credential_number ~ '^[A-Z0-9]{1,80}$'),
    affiliated_club_id bigint REFERENCES clubs(id),
    licensee_account_id bigint REFERENCES accounts(id),
    UNIQUE (federation_code, kind, credential_number),
    CHECK ((kind = 'AFFILIATION' AND licensee_account_id IS NULL)
        OR (kind = 'PERSONAL_LICENSE' AND affiliated_club_id IS NULL))
);

CREATE TABLE verification_reasons (
    code text PRIMARY KEY,
    label text NOT NULL
);
INSERT INTO verification_reasons (code, label) VALUES
    ('VALID', 'Justificatif vérifié'),
    ('UNREADABLE', 'Justificatif illisible'),
    ('EXPIRED', 'Justificatif expiré'),
    ('WRONG_CLUB', 'Rattachement au club non confirmé'),
    ('CONFLICT', 'Numéro déjà utilisé, à examiner');

CREATE TABLE club_verifications (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    club_id bigint NOT NULL,
    sport_code text NOT NULL REFERENCES sports(code),
    applicant_account_id bigint NOT NULL,
    credential_id bigint NOT NULL REFERENCES verification_credentials(id),
    season text CHECK (season ~ '^[0-9]{4}(-[0-9]{4})?$'),
    status text NOT NULL DEFAULT 'PENDING' CHECK (
        status IN ('PENDING','IN_REVIEW','NEEDS_INFO','APPROVED','REJECTED','SUSPENDED','EXPIRED')
    ),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    reviewed_by bigint REFERENCES verification_reviewers(account_id),
    reviewed_at timestamptz,
    reason text,
    reason_code text REFERENCES verification_reasons(code),
    valid_until timestamptz,
    FOREIGN KEY (club_id, applicant_account_id) REFERENCES club_memberships(club_id, account_id),
    CHECK (reviewed_by IS DISTINCT FROM applicant_account_id),
    CHECK ((status = 'PENDING' AND reviewed_by IS NULL AND reviewed_at IS NULL AND reason IS NULL)
        OR (status <> 'PENDING' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
            AND reason IS NOT NULL AND normalized_label(reason) <> ''))
);

CREATE UNIQUE INDEX club_verifications_one_open_case ON club_verifications (club_id, sport_code)
    WHERE status NOT IN ('REJECTED','EXPIRED');
CREATE UNIQUE INDEX club_verifications_one_active_proof ON club_verifications (credential_id, sport_code)
    WHERE status IN ('APPROVED','SUSPENDED');
CREATE INDEX club_verifications_queue_idx ON club_verifications (sport_code, status, created_at, id);
CREATE INDEX club_verifications_member_idx ON club_verifications (club_id, applicant_account_id);
CREATE INDEX club_verifications_credential_idx ON club_verifications (credential_id);

CREATE INDEX club_verifications_expiration_idx ON club_verifications (valid_until)
    WHERE status = 'APPROVED' AND valid_until IS NOT NULL;

CREATE TABLE club_verification_history (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    verification_id bigint NOT NULL REFERENCES club_verifications(id),
    previous_status text,
    status text NOT NULL,
    actor_account_id bigint NOT NULL REFERENCES accounts(id),
    reason text,
    reason_code text REFERENCES verification_reasons(code),
    recorded_at timestamptz NOT NULL,
    valid_until timestamptz,
    CHECK (previous_status IS DISTINCT FROM status)
);
CREATE INDEX club_verification_history_idx ON club_verification_history (verification_id, id DESC);

CREATE FUNCTION submit_club_verification(
    p_club_id bigint, p_sport_code text, p_applicant_account_id bigint,
    p_kind text, p_federation_code text, p_credential_number text, p_season text DEFAULT NULL
)
RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, mercasport_v2, pg_temp
AS $$
DECLARE
    proof_id bigint;
    case_id bigint;
BEGIN
    PERFORM 1 FROM club_memberships
    WHERE club_id = p_club_id AND account_id = p_applicant_account_id AND revoked_at IS NULL
    FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Le demandeur doit être rattaché au club' USING ERRCODE = 'insufficient_privilege';
    END IF;

    INSERT INTO verification_credentials AS proof (kind, federation_code, credential_number)
    VALUES (p_kind, upper(regexp_replace(p_federation_code, '[[:space:]-]+', '', 'g')),
        upper(regexp_replace(p_credential_number, '[[:space:]-]+', '', 'g')))
    ON CONFLICT (federation_code, kind, credential_number)
        DO UPDATE SET kind = proof.kind
    RETURNING id INTO proof_id;

    INSERT INTO club_verifications (club_id, sport_code, applicant_account_id, credential_id, season)
    VALUES (p_club_id, p_sport_code, p_applicant_account_id, proof_id, p_season)
    RETURNING id INTO case_id;
    INSERT INTO club_verification_history (verification_id, status, actor_account_id, recorded_at)
    SELECT id, status, applicant_account_id, created_at FROM club_verifications WHERE id = case_id;
    RETURN case_id;
END;
$$;

CREATE FUNCTION review_club_verification(
    p_verification_id bigint, p_reviewer_id bigint, p_status text, p_reason text,
    p_valid_until timestamptz DEFAULT NULL, p_reason_code text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, mercasport_v2, pg_temp
AS $$
DECLARE
    request club_verifications%ROWTYPE;
    proof verification_credentials%ROWTYPE;
    decision_time timestamptz;
BEGIN
    PERFORM 1 FROM verification_reviewers
    WHERE account_id = p_reviewer_id AND disabled_at IS NULL FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Validation réservée aux modérateurs habilités' USING ERRCODE = 'insufficient_privilege';
    END IF;
    SELECT * INTO STRICT request FROM club_verifications WHERE id = p_verification_id FOR UPDATE;
    IF request.applicant_account_id = p_reviewer_id THEN
        RAISE EXCEPTION 'Un modérateur ne peut pas traiter sa propre demande' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_status IS NULL OR p_status = request.status OR NOT (
        (request.status IN ('PENDING','IN_REVIEW','NEEDS_INFO')
            AND p_status IN ('IN_REVIEW','NEEDS_INFO','APPROVED','REJECTED'))
        OR (request.status = 'APPROVED' AND p_status IN ('SUSPENDED','EXPIRED'))
        OR (request.status = 'SUSPENDED' AND p_status IN ('APPROVED','REJECTED','EXPIRED'))
    ) THEN
        RAISE EXCEPTION 'Changement de statut interdit' USING ERRCODE = 'check_violation';
    END IF;
    IF p_status = 'APPROVED' THEN
        PERFORM 1 FROM club_memberships
        WHERE club_id = request.club_id AND account_id = request.applicant_account_id
            AND revoked_at IS NULL FOR SHARE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Le rattachement au club doit être actif' USING ERRCODE = 'insufficient_privilege';
        END IF;
        SELECT * INTO STRICT proof FROM verification_credentials WHERE id = request.credential_id FOR UPDATE;
        IF proof.kind = 'AFFILIATION' THEN
            IF proof.affiliated_club_id IS NOT NULL AND proof.affiliated_club_id <> request.club_id THEN
                RAISE EXCEPTION 'Affiliation déjà attribuée à un autre club' USING ERRCODE = 'unique_violation';
            END IF;
            UPDATE verification_credentials SET affiliated_club_id = request.club_id
            WHERE id = proof.id AND affiliated_club_id IS NULL;
        ELSE
            IF proof.licensee_account_id IS NOT NULL AND proof.licensee_account_id <> request.applicant_account_id THEN
                RAISE EXCEPTION 'Licence déjà attribuée à un autre titulaire' USING ERRCODE = 'unique_violation';
            END IF;
            UPDATE verification_credentials SET licensee_account_id = request.applicant_account_id
            WHERE id = proof.id AND licensee_account_id IS NULL;
        END IF;
        -- La levée d'une suspension sans nouvelle échéance conserve la date initiale.
        request.valid_until := coalesce(p_valid_until, request.valid_until);
        IF request.valid_until IS NOT NULL AND request.valid_until <= clock_timestamp() THEN
            RAISE EXCEPTION 'Le justificatif est expiré' USING ERRCODE = 'check_violation';
        END IF;
    ELSIF p_valid_until IS NOT NULL THEN
        RAISE EXCEPTION 'Échéance réservée à une approbation' USING ERRCODE = 'check_violation';
    END IF;

    decision_time := clock_timestamp();
    UPDATE club_verifications
    SET status = p_status, reason = p_reason, reason_code = p_reason_code, reviewed_by = p_reviewer_id,
        reviewed_at = decision_time, valid_until = request.valid_until
    WHERE id = request.id;
    INSERT INTO club_verification_history
        (verification_id, previous_status, status, actor_account_id, reason, reason_code, recorded_at, valid_until)
    VALUES (request.id, request.status, p_status, p_reviewer_id, p_reason, p_reason_code, decision_time, request.valid_until);
END;
$$;

-- Aucun numéro de preuve n'est exposé par les vues destinées au site.
CREATE VIEW verified_club_sports AS
SELECT club_id, sport_code, reviewed_at AS verified_at, valid_until FROM club_verifications
WHERE status = 'APPROVED' AND (valid_until IS NULL OR valid_until > statement_timestamp());

-- Réservé à la modération. Un rapprochement n'entraîne aucun rejet automatique.
CREATE VIEW club_verification_queue AS
SELECT v.id, v.club_id, v.sport_code, v.applicant_account_id, v.status, v.created_at,
    v.season, proof.kind, proof.federation_code,
    EXISTS (
        SELECT 1 FROM club_verifications AS other
        WHERE other.credential_id = v.credential_id AND other.club_id <> v.club_id
          AND other.status NOT IN ('REJECTED','EXPIRED')
          AND (v.season IS NULL OR other.season IS NULL OR other.season = v.season)
    ) AS possible_conflict,
    EXISTS (
        SELECT 1 FROM club_verifications AS prior
        WHERE prior.club_id = v.club_id AND prior.sport_code = v.sport_code
          AND prior.id <> v.id AND prior.status = 'EXPIRED'
    ) AS renewal,
    (proof.affiliated_club_id IS NOT NULL AND proof.affiliated_club_id <> v.club_id)
        OR (proof.licensee_account_id IS NOT NULL AND proof.licensee_account_id <> v.applicant_account_id)
        AS holder_mismatch
FROM club_verifications AS v
JOIN verification_credentials AS proof ON proof.id = v.credential_id
WHERE v.status IN ('PENDING','IN_REVIEW','NEEDS_INFO');

CREATE VIEW club_verification_expirations AS
SELECT id, club_id, sport_code, valid_until, valid_until <= statement_timestamp() AS expired
FROM club_verifications
WHERE status = 'APPROVED' AND valid_until <= statement_timestamp() + interval '30 days';

CREATE OR REPLACE FUNCTION check_club_publication_permission()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, mercasport_v2, pg_temp
AS $$
BEGIN
    IF NEW.publisher_kind = 'CLUB' AND NEW.status = 'PUBLISHED' THEN
        PERFORM 1 FROM club_verifications
        WHERE club_id = NEW.club_id AND sport_code = NEW.sport_code AND status = 'APPROVED'
            AND (valid_until IS NULL OR valid_until > clock_timestamp()) FOR SHARE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Club non validé pour ce sport' USING ERRCODE = 'check_violation';
        END IF;
        PERFORM 1 FROM club_memberships
        WHERE club_id = NEW.club_id AND account_id = NEW.author_account_id
            AND approved_at IS NOT NULL AND revoked_at IS NULL FOR SHARE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Le représentant du club doit être approuvé pour publier'
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER ads_require_approved_representative
    BEFORE INSERT OR UPDATE ON ads
    FOR EACH ROW EXECUTE FUNCTION check_club_publication_permission();

CREATE VIEW published_ads AS
SELECT ad.* FROM ads AS ad
LEFT JOIN verified_club_sports AS verified
    ON verified.club_id = ad.club_id AND verified.sport_code = ad.sport_code
LEFT JOIN club_memberships AS member
    ON member.club_id = ad.club_id AND member.account_id = ad.author_account_id
    AND member.approved_at IS NOT NULL AND member.revoked_at IS NULL
WHERE ad.status = 'PUBLISHED'
    AND (ad.publisher_kind = 'PLAYER' OR (verified.club_id IS NOT NULL AND member.club_id IS NOT NULL));

REVOKE ALL ON TABLE verification_reviewers, verification_credentials,
    club_verifications, club_verification_history, verified_club_sports, published_ads,
    verification_reasons, club_verification_queue, club_verification_expirations FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION submit_club_verification(bigint, text, bigint, text, text, text, text),
    review_club_verification(bigint, bigint, text, text, timestamptz, text),
    check_club_publication_permission() FROM PUBLIC;

COMMIT;
