-- À appliquer après 018. Un signalement garde le texte tel qu'il était : le club peut le changer ensuite, et l'admin l'effacer.
-- Annonce : son titre et sa description. Club : sa présentation, sans titre.
-- reported_text vide (NULL) = signalement plus ancien, dont le texte n'a pas été gardé.
BEGIN;
SET LOCAL search_path = public, pg_catalog;

ALTER TABLE public.reports
  ADD COLUMN reported_title text,
  ADD COLUMN reported_text  text;

-- Les annonces jamais modifiées depuis leur signalement : leur texte d'aujourd'hui est celui qui a été signalé.
UPDATE public.reports SET reported_title = ads.title, reported_text = ads.description
FROM public.ads
WHERE ads.id = reports.ad_id AND (ads.edited_at IS NULL OR ads.edited_at <= reports.created_at);

COMMIT;
