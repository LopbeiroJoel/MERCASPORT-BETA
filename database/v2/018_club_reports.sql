-- À appliquer après 017. Un signalement vise une annonce ou un club, jamais les deux.
-- Les signalements d'annonces déjà reçus ne changent pas : leur club_id reste vide.
BEGIN;
SET LOCAL search_path = public, pg_catalog;

ALTER TABLE public.reports
  ALTER COLUMN ad_id DROP NOT NULL,
  -- ON DELETE CASCADE : un club supprimé emporte ses signalements, comme une annonce emporte les siens.
  ADD COLUMN club_id bigint REFERENCES mercasport_v2.clubs(id) ON DELETE CASCADE,
  ADD CONSTRAINT reports_target_check CHECK ((ad_id IS NULL) <> (club_id IS NULL));

-- Une personne signale un club une seule fois tant que l'admin n'a pas répondu, puis elle peut recommencer :
-- un club reste des années sur le site, et il peut changer sa présentation quand il veut.
CREATE UNIQUE INDEX reports_pending_club ON public.reports (club_id, user_id) WHERE NOT is_handled;

COMMIT;
