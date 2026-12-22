-- À appliquer après 009. Les limites du site : essais répétés, durée et nombre des annonces.
BEGIN;
SET LOCAL search_path = public, pg_catalog;

-- Une annonce se ferme toute seule après cette date. Aucune tâche programmée : la date est comparée
-- à chaque lecture. En JavaScript, cette règle est écrite dans backend/open-ads.js.
ALTER TABLE ads ADD COLUMN open_until TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '60 days';

-- Un club a 20 annonces ouvertes au plus. La règle est ici, dans un « trigger » (déclencheur : une action que
-- PostgreSQL lance tout seul), pour que publier, rouvrir ou rétablir une annonce ne puisse pas l'oublier.
-- « FOR NO KEY UPDATE » réserve la ligne du club un instant : si deux annonces partent au même moment,
-- la deuxième attend, puis compte la première. Sans lui, un club pourrait dépasser la limite.
CREATE FUNCTION limit_open_ads() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW.is_open OR NEW.open_until <= now() THEN RETURN NEW; END IF;                        -- elle ne s'ouvre pas
  IF TG_OP = 'UPDATE' AND OLD.is_open AND OLD.open_until > now() THEN RETURN NEW; END IF;       -- elle l'était déjà
  PERFORM 1 FROM mercasport_v2.clubs WHERE id = NEW.club_id FOR NO KEY UPDATE;
  IF (SELECT count(*) FROM ads WHERE club_id = NEW.club_id AND id <> NEW.id AND is_open AND open_until > now()) >= 20 THEN
    RAISE EXCEPTION '20 annonces ouvertes au plus par club' USING ERRCODE = 'MS020';            -- lu par backend/open-ads.js
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ads_limit_open BEFORE INSERT OR UPDATE ON ads
  FOR EACH ROW EXECUTE FUNCTION limit_open_ads();

-- Les essais récents, pour arrêter ceux qui insistent trop (voir backend/limits.js).
-- « key_hash » est une empreinte calculée avec une clé secrète : on ne peut pas y lire l'adresse IP, l'e-mail ou le compte.
CREATE TABLE attempts (
  key_hash   TEXT PRIMARY KEY,
  count      INTEGER NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL                  -- la ligne ne compte plus après cette date, puis elle est effacée
);
CREATE INDEX attempts_expires_idx ON attempts(expires_at);

-- L'inscription compte maintenant ses essais dans la même table : son ancien compteur ne sert plus.
DROP TABLE mercasport_v2.registration_limits;
COMMIT;
