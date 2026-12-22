-- À appliquer après 007. Le poste principal reste celui des statistiques.
BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

-- Aucune édition de l'ancienne colonne entre la copie et son retrait.
LOCK TABLE player_profiles IN ACCESS EXCLUSIVE MODE;

CREATE TABLE player_additional_positions (
    account_id bigint NOT NULL,
    sport_code text NOT NULL,
    sequence integer NOT NULL CHECK (sequence > 0),
    position_code text NOT NULL,
    PRIMARY KEY (account_id, sport_code, sequence),
    UNIQUE (account_id, sport_code, position_code),
    FOREIGN KEY (account_id, sport_code) REFERENCES player_profiles(account_id, sport_code) ON DELETE CASCADE,
    FOREIGN KEY (sport_code, position_code) REFERENCES positions(sport_code, code)
);

-- Transférer aussi les anciens codes V2 sans équivalent sur le terrain du site.
INSERT INTO player_additional_positions (account_id, sport_code, sequence, position_code)
SELECT account_id, sport_code, 1, secondary_position_code
FROM player_profiles
WHERE secondary_position_code IS NOT NULL;

-- L'ancien champ de lecture reste disponible. Les deux listes ont le même ordre,
-- avec les codes pour modifier son CV et les libellés pour lire une candidature.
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
           COALESCE(extra.labels, ARRAY[]::text[]) AS additional_position_labels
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

ALTER TABLE player_profiles DROP COLUMN secondary_position_code;
COMMIT;
