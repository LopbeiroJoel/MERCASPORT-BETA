-- À appliquer après le catalogue du site et les CV (007 à 009).
-- Seules les annonces du site sont concernées. Les annonces joueur de la V2
-- et la table de compteurs commune de 006 ne sont pas modifiées.
BEGIN;
SET LOCAL search_path = public, pg_catalog;

-- Les anciennes annonces gardent leur ancienneté, même les annonces retirées.
ALTER TABLE public.ads ADD COLUMN open_until timestamptz;
UPDATE public.ads SET open_until = created_at + interval '60 days';
ALTER TABLE public.ads
  ALTER COLUMN open_until SET DEFAULT (now() + interval '60 days'),
  ALTER COLUMN open_until SET NOT NULL;

-- Une ligne par sport du club, même si plusieurs équipes le pratiquent.
-- Un club en attente peut préparer une annonce. La rendre visible exige
-- une fiche approuvée, un mandat actif et le dossier valide du même sport.
CREATE VIEW public.club_ad_sports AS
SELECT c.id, c.user_id, c.name, c.city, c.description, s.code AS sport_code,
       c.status = 'approved' AND NOT u.is_blocked AND (
         m.account_id IS NULL OR (
           m.approved_at IS NOT NULL AND EXISTS (
             SELECT 1 FROM mercasport_v2.club_verifications v
             WHERE v.club_id = c.id AND v.applicant_account_id = c.user_id
               AND v.sport_code = upper(s.code) AND v.status = 'APPROVED'
               AND (v.valid_until IS NULL OR v.valid_until > statement_timestamp())
           )
         )
       ) AS is_visible
FROM public.clubs c
JOIN public.users u ON u.id = c.user_id
CROSS JOIN public.sports s
LEFT JOIN mercasport_v2.club_memberships m ON m.club_id = c.id AND m.account_id = c.user_id
WHERE (
    m.account_id IS NOT NULL AND m.revoked_at IS NULL
    AND EXISTS (SELECT 1 FROM mercasport_v2.teams t
                WHERE t.club_id = c.id AND t.sport_code = upper(s.code))
  ) OR (
    -- Les clubs de démonstration n'ont ni équipe ni mandat. Dès le premier
    -- rattachement V2 (requis pour tout dossier), cette exception disparaît.
    NOT EXISTS (SELECT 1 FROM mercasport_v2.teams t WHERE t.club_id = c.id)
    AND NOT EXISTS (SELECT 1 FROM mercasport_v2.club_memberships other WHERE other.club_id = c.id)
  );

CREATE VIEW public.visible_club_sports AS
SELECT id, user_id, name, city, description, sport_code
FROM public.club_ad_sports WHERE is_visible;

-- Le lien vers une fiche club n'a pas de sport. Les annonces de la fiche
-- restent filtrées individuellement sur visible_club_sports.
CREATE OR REPLACE VIEW public.visible_clubs AS
SELECT c.id, c.user_id, c.name, c.city, c.description
FROM public.clubs c
WHERE EXISTS (SELECT 1 FROM public.visible_club_sports v WHERE v.id = c.id);

-- Un blocage du compte ou une suspension du justificatif masque les annonces
-- sans libérer leurs places. Un retrait administratif, lui, libère une place.
CREATE INDEX ads_open_by_club_sport ON public.ads (club_id, sport_code, open_until)
  WHERE is_open AND NOT closed_by_admin;

CREATE FUNCTION public.limit_open_ads() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT NEW.is_open OR NEW.closed_by_admin OR NEW.open_until <= statement_timestamp() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.club_id = OLD.club_id AND NEW.sport_code = OLD.sport_code
      AND OLD.is_open AND NOT OLD.closed_by_admin AND OLD.open_until > statement_timestamp() THEN
    RETURN NEW;
  END IF;
  -- Le verrou est pris avant de compter, y compris pour la première annonce.
  -- Deux publications simultanées d'un même club passent donc à tour de rôle.
  PERFORM 1 FROM mercasport_v2.clubs WHERE id = NEW.club_id FOR NO KEY UPDATE;
  IF (SELECT count(*) FROM public.ads
      WHERE club_id = NEW.club_id AND sport_code = NEW.sport_code AND id <> NEW.id
        AND is_open AND NOT closed_by_admin AND open_until > statement_timestamp()) >= 20 THEN
    RAISE EXCEPTION '20 annonces ouvertes au plus par club et par sport' USING ERRCODE = 'MS020';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ads_limit_open BEFORE INSERT OR UPDATE ON public.ads
  FOR EACH ROW EXECUTE FUNCTION public.limit_open_ads();

COMMIT;
