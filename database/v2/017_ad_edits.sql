-- À appliquer après 016. La date à laquelle un club a modifié son annonce ; NULL = jamais modifiée.
-- Elle sert à prévenir les joueurs qui avaient déjà postulé, et l'admin qui lit un signalement :
-- le texte signalé n'est peut-être plus celui qu'il a sous les yeux.
BEGIN;
SET LOCAL search_path = public, pg_catalog;

ALTER TABLE public.ads ADD COLUMN edited_at timestamptz;

COMMIT;
