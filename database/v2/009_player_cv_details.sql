-- À appliquer après 008. Chaque CV conserve les choix propres à son sport.
BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

-- Les codes sont de petites listes ordonnées. Un code ne peut pas être répété
-- et une absence de réponse se traduit par une liste vide.
CREATE FUNCTION distinct_cv_codes(codes text[])
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
SET search_path = pg_catalog, pg_temp AS $$
    SELECT (cardinality(codes) = 0 OR array_ndims(codes) = 1)
       AND cardinality(codes) = count(DISTINCT code)
    FROM unnest(codes) AS item(code)
$$;

ALTER TABLE player_profiles
    ADD COLUMN available_days text[] NOT NULL DEFAULT '{}'
        CHECK (available_days <@ ARRAY['mon','tue','wed','thu','fri','sat','sun']
               AND distinct_cv_codes(available_days)),
    ADD COLUMN motivations text[] NOT NULL DEFAULT '{}'
        CHECK (motivations <@ ARRAY['find_club','promotion','playing_time','return',
                                     'competition','fun','trials','new_position']
               AND distinct_cv_codes(motivations));

-- Un trophée, un classement ou une distinction peut être déclaré sans saison.
CREATE TABLE player_honours (
    account_id bigint NOT NULL,
    sport_code text NOT NULL,
    sequence integer NOT NULL CHECK (sequence > 0),
    title varchar(120) NOT NULL CHECK (normalized_label(title) <> ''),
    year smallint CHECK (year BETWEEN 1900 AND extract(year FROM CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + 1),
    club varchar(150) CHECK (normalized_label(club) <> ''),
    PRIMARY KEY (account_id, sport_code, sequence),
    FOREIGN KEY (account_id, sport_code) REFERENCES player_profiles(account_id, sport_code) ON DELETE CASCADE
);

CREATE OR REPLACE VIEW public.sports_cv AS
    SELECT cv.account_id, cv.adult_confirmed_at IS NOT NULL AS adult,
           cv.catalog_sport AS sport_code,
           main.code AS position_code, extra.codes[1] AS secondary_position,
           cv.foot, cv.hand, cv.height_cm, cv.bio, cv.target_division AS division,
           cv.availability, cv.radius_km,
           COALESCE((
             SELECT jsonb_agg(jsonb_build_object('year', s.year, 'club', s.club,
                              'division', s.division, 'stats', s.stats) ORDER BY s.sequence)
             FROM mercasport_v2.player_seasons s
             WHERE s.account_id = cv.account_id AND s.sport_code = cv.sport_code
           ), '[]'::jsonb) AS seasons,
           COALESCE(extra.codes, ARRAY[]::text[]) AS additional_positions,
           COALESCE(extra.labels, ARRAY[]::text[]) AS additional_position_labels,
           cv.available_days, cv.motivations,
           COALESCE((
             SELECT jsonb_agg(jsonb_build_object('title', h.title, 'year', h.year,
                              'club', h.club) ORDER BY h.sequence)
             FROM mercasport_v2.player_honours h
             WHERE h.account_id = cv.account_id AND h.sport_code = cv.sport_code
           ), '[]'::jsonb) AS honours
    FROM mercasport_v2.player_profiles cv
    LEFT JOIN mercasport_v2.position_aliases main
      ON main.v2_sport = cv.sport_code AND main.v2_code = cv.preferred_position_code
    LEFT JOIN LATERAL (
        SELECT array_agg(a.code ORDER BY p.sequence) AS codes,
               array_agg(pos.label::text ORDER BY p.sequence) AS labels
        FROM mercasport_v2.player_additional_positions p
        JOIN mercasport_v2.position_aliases a ON a.v2_sport = p.sport_code AND a.v2_code = p.position_code
        JOIN public.positions pos ON pos.sport_code = a.sport_code AND pos.code = a.code
        WHERE p.account_id = cv.account_id AND p.sport_code = cv.sport_code
    ) extra ON true;

COMMIT;
