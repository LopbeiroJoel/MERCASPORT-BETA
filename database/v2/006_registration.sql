-- À appliquer après 005. Comptes et clubs ont chacun une seule identité V2.
BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

-- Le rôle choisit l'espace à compléter. Les mandats sont dans club_memberships.
-- Les imports et la fonction 003 créent d'abord l'identité seule.
ALTER TABLE accounts
  ADD COLUMN password_hash text,
  ADD COLUMN role text CHECK (role IN ('player','club','admin')),
  ADD COLUMN is_blocked boolean NOT NULL DEFAULT false,
  ADD COLUMN lang text NOT NULL DEFAULT 'fr' CHECK (lang IN ('fr','en')),
  ADD COLUMN last_seen_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN inactivity_warned_at timestamptz,
  ADD COLUMN email_alerts boolean NOT NULL DEFAULT true,
  ADD CONSTRAINT account_credentials_pair CHECK ((password_hash IS NULL) = (role IS NULL));

ALTER TABLE clubs
  ADD COLUMN user_id bigint UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
  ADD COLUMN description varchar(1000) NOT NULL DEFAULT '',
  ADD COLUMN contact_name varchar(150),
  ADD COLUMN contact_role varchar(100),
  ADD COLUMN website varchar(300),
  ADD COLUMN status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  ADD COLUMN review_note varchar(500) NOT NULL DEFAULT '';

-- Les anciennes routes utilisent ces vues modifiables, y compris en démo.
CREATE VIEW public.users AS
  SELECT id, email, password_hash, role, email_verified_at, is_blocked, lang, last_seen_at,
         inactivity_warned_at, email_alerts, created_at FROM accounts WHERE password_hash IS NOT NULL;
CREATE VIEW public.clubs AS
  SELECT id, user_id, name, city, description, contact_name, contact_role, website, status, review_note
    FROM clubs WHERE user_id IS NOT NULL;

CREATE TABLE registration_limits (
  bucket text PRIMARY KEY,
  attempts integer NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX registration_limits_expiry ON registration_limits (expires_at);

-- Ouvrir le lien ne le consomme pas. Seule la finalisation prend le verrou de 003.
CREATE FUNCTION pending_registration_email(digest bytea)
RETURNS text LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, mercasport_v2, pg_temp AS $$
  SELECT email FROM pending_email_registrations
  WHERE token_digest = digest AND expires_at > clock_timestamp()
$$;

CREATE FUNCTION finish_registration(digest bytea, password_digest text, initial_role text)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, mercasport_v2, pg_temp AS $$
DECLARE
  new_id bigint;
BEGIN
  IF initial_role IS NULL OR initial_role NOT IN ('player', 'club')
     OR password_digest IS NULL OR password_digest = '' THEN
    RAISE EXCEPTION 'Inscription invalide' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  new_id := confirm_email_registration(digest);
  IF new_id IS NOT NULL THEN
    UPDATE accounts SET password_hash = password_digest, role = initial_role WHERE id = new_id;
  END IF;
  RETURN new_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION pending_registration_email(bytea), finish_registration(bytea,text,text) FROM PUBLIC;

-- Ne retirer que la fiche créée à l'inscription. Si d'autres membres ou des
-- données d'équipe en dépendent, les clés étrangères bloquent toute la suppression.
CREATE FUNCTION remove_registration_details()
RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, mercasport_v2, pg_temp AS $$
DECLARE
  owned_id bigint;
  proofs bigint[];
BEGIN
  IF OLD.role = 'admin' THEN
    DELETE FROM verification_reviewers WHERE account_id = OLD.id;
  ELSIF OLD.role = 'club' THEN
    SELECT id INTO owned_id FROM clubs WHERE user_id = OLD.id FOR UPDATE;
    IF owned_id IS NULL THEN RETURN OLD; END IF;
    SELECT array_agg(credential_id) INTO proofs FROM club_verifications
      WHERE club_id = owned_id AND applicant_account_id = OLD.id;
    DELETE FROM club_verification_history h USING club_verifications v
      WHERE h.verification_id = v.id AND v.club_id = owned_id AND v.applicant_account_id = OLD.id;
    DELETE FROM club_verifications WHERE club_id = owned_id AND applicant_account_id = OLD.id;
    DELETE FROM verification_credentials c WHERE c.id = ANY(proofs)
      AND NOT EXISTS (SELECT 1 FROM club_verifications v WHERE v.credential_id = c.id);
    DELETE FROM teams WHERE club_id = owned_id;
    DELETE FROM club_memberships WHERE club_id = owned_id AND account_id = OLD.id;
  END IF;
  RETURN OLD;
END;
$$;
CREATE TRIGGER remove_registration_details BEFORE DELETE ON accounts
  FOR EACH ROW EXECUTE FUNCTION remove_registration_details();
COMMIT;
