-- Appliquer après le catalogue du site (database/schema.sql) et les migrations V2.
BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

-- Les terrains utilisent les sigles courts. La clé inclut le sport, car un même
-- sigle peut désigner des postes différents (ex. DC au football et au handball).
CREATE TABLE position_aliases (
    sport_code text NOT NULL,
    code text NOT NULL,
    v2_sport text GENERATED ALWAYS AS (upper(sport_code)) STORED,
    v2_code text NOT NULL,
    PRIMARY KEY (sport_code, code),
    UNIQUE (v2_sport, v2_code),
    FOREIGN KEY (sport_code, code) REFERENCES public.positions(sport_code, code)
);

INSERT INTO position_aliases (sport_code, code, v2_code) VALUES
    ('football', 'GB', 'GOALKEEPER'),
    ('football', 'DC', 'CENTRE_BACK'),
    ('football', 'DD', 'RIGHT_BACK'),
    ('football', 'DG', 'LEFT_BACK'),
    ('football', 'PD', 'RIGHT_WING_BACK'),
    ('football', 'PG', 'LEFT_WING_BACK'),
    ('football', 'MDC', 'DEFENSIVE_MIDFIELDER'),
    ('football', 'MC', 'CENTRAL_MIDFIELDER'),
    ('football', 'MD', 'RIGHT_MIDFIELDER'),
    ('football', 'MG', 'LEFT_MIDFIELDER'),
    ('football', 'MOC', 'ATTACKING_MIDFIELDER'),
    ('football', 'AD', 'RIGHT_WINGER'),
    ('football', 'AG', 'LEFT_WINGER'),
    ('football', 'BU', 'STRIKER'),
    ('basket', 'MJ', 'POINT_GUARD'),
    ('basket', 'AR', 'SHOOTING_GUARD'),
    ('basket', 'AI', 'SMALL_FORWARD'),
    ('basket', 'AF', 'POWER_FORWARD'),
    ('basket', 'PV', 'CENTER'),
    ('volley', 'PA', 'SETTER'),
    ('volley', 'PO', 'OPPOSITE'),
    ('volley', 'RA', 'OUTSIDE_HITTER'),
    ('volley', 'CE', 'MIDDLE_BLOCKER'),
    ('volley', 'LI', 'LIBERO'),
    ('handball', 'GB', 'GOALKEEPER'),
    ('handball', 'AG', 'LEFT_WING'),
    ('handball', 'ARG', 'LEFT_BACK'),
    ('handball', 'DC', 'CENTER_BACK'),
    ('handball', 'ARD', 'RIGHT_BACK'),
    ('handball', 'AD', 'RIGHT_WING'),
    ('handball', 'PV', 'PIVOT');

-- Conserver les anciens postes génériques et ajouter les spécialités du football.
INSERT INTO positions (sport_code, code, label)
SELECT alias.v2_sport, alias.v2_code, p.label
FROM position_aliases alias
JOIN public.positions p USING (sport_code, code)
ON CONFLICT (sport_code, code) DO NOTHING;

ALTER TABLE position_aliases ADD FOREIGN KEY (v2_sport, v2_code)
    REFERENCES positions(sport_code, code);

ALTER TABLE player_profiles
    DROP CONSTRAINT player_profiles_account_id_fkey,
    ADD FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE,
    ADD COLUMN catalog_sport text GENERATED ALWAYS AS (lower(sport_code)) STORED,
    ADD COLUMN adult_confirmed_at timestamptz,
    ADD COLUMN secondary_position_code text,
    ADD COLUMN hand text CHECK (sport_code <> 'FOOTBALL' AND hand IN ('Droite', 'Gauche', 'Les deux') OR hand IS NULL),
    ADD COLUMN foot text CHECK (sport_code = 'FOOTBALL' AND foot IN ('Droit', 'Gauche', 'Deux pieds') OR foot IS NULL),
    ADD COLUMN height_cm smallint CHECK (height_cm BETWEEN 100 AND 250),
    ADD COLUMN bio varchar(1000) NOT NULL DEFAULT '',
    ADD COLUMN target_division text,
    ADD COLUMN availability text NOT NULL DEFAULT 'discuss' CHECK (availability IN ('now', 'next_season', 'discuss')),
    ADD COLUMN radius_km smallint CHECK (radius_km BETWEEN 0 AND 1000),
    ADD FOREIGN KEY (sport_code, secondary_position_code) REFERENCES positions(sport_code, code),
    ADD CHECK (secondary_position_code <> preferred_position_code),
    ADD FOREIGN KEY (catalog_sport, target_division) REFERENCES public.divisions(sport_code, code);

-- Une ligne par passage dans un club. Les compteurs varient selon le poste.
-- Une statistique inconnue n'a pas de clé, un zéro déclaré reste un zéro.
CREATE TABLE player_seasons (
    account_id bigint NOT NULL,
    sport_code text NOT NULL,
    catalog_sport text GENERATED ALWAYS AS (lower(sport_code)) STORED,
    sequence smallint NOT NULL CHECK (sequence BETWEEN 1 AND 15),
    year smallint NOT NULL CHECK (year BETWEEN 1900 AND 9999),
    club varchar(150) NOT NULL CHECK (normalized_label(club) <> ''),
    division text,
    stats jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(stats) = 'object'),
    PRIMARY KEY (account_id, sport_code, sequence),
    FOREIGN KEY (account_id, sport_code) REFERENCES player_profiles(account_id, sport_code) ON DELETE CASCADE,
    FOREIGN KEY (catalog_sport, division) REFERENCES public.divisions(sport_code, code)
);
CREATE UNIQUE INDEX player_seasons_club_idx
    ON player_seasons(account_id, sport_code, year, normalized_label(club));

ALTER TABLE teams
    ADD COLUMN catalog_sport text GENERATED ALWAYS AS (lower(sport_code)) STORED,
    ADD COLUMN division text,
    ADD FOREIGN KEY (catalog_sport, division) REFERENCES public.divisions(sport_code, code);

-- Le même CV alimente le profil, son export et les candidatures du sport concerné.
CREATE VIEW public.sports_cv AS
    SELECT cv.account_id, cv.adult_confirmed_at IS NOT NULL AS adult,
           cv.catalog_sport AS sport_code,
           main.code AS position_code, other.code AS secondary_position,
           cv.foot, cv.hand, cv.height_cm, cv.bio, cv.target_division AS division,
           cv.availability, cv.radius_km,
           COALESCE((
             SELECT jsonb_agg(jsonb_build_object('year', s.year, 'club', s.club,
                              'division', s.division, 'stats', s.stats) ORDER BY s.sequence)
             FROM mercasport_v2.player_seasons s
             WHERE s.account_id = cv.account_id AND s.sport_code = cv.sport_code
           ), '[]'::jsonb) AS seasons
    FROM mercasport_v2.player_profiles cv
    LEFT JOIN mercasport_v2.position_aliases main
      ON main.v2_sport = cv.sport_code AND main.v2_code = cv.preferred_position_code
    LEFT JOIN mercasport_v2.position_aliases other
      ON other.v2_sport = cv.sport_code AND other.v2_code = cv.secondary_position_code;

COMMIT;
