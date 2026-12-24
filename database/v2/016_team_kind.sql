-- À appliquer après 015. Une annonce dit si l'équipe est féminine, masculine ou mixte.
-- Les annonces déjà publiées gardent NULL (« non précisé ») : on ne devine pas à la place du club.
-- Pour les nouvelles, le serveur demande toujours une réponse (POST /ads).
BEGIN;
SET LOCAL search_path = public, pg_catalog;

ALTER TABLE public.ads ADD COLUMN team_kind text
  CONSTRAINT ads_team_kind_check CHECK (team_kind IN ('women', 'men', 'mixed'));

COMMIT;
