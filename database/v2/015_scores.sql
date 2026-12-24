BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

-- Un résultat appartient à une rencontre d'une seule équipe.
-- Un retrait conserve la révision pour bloquer les anciennes fiches ouvertes.
CREATE TABLE match_scores (
    event_id bigint PRIMARY KEY,
    team_id bigint NOT NULL,
    sport_code text NOT NULL,
    event_kind text GENERATED ALWAYS AS ('MATCH'::text) STORED,
    team_score smallint CHECK (team_score >= 0),
    opponent_score smallint CHECK (opponent_score >= 0),
    revision integer NOT NULL CHECK (revision > 0),
    CHECK (num_nonnulls(team_score, opponent_score) IN (0, 2)),
    FOREIGN KEY (event_id, team_id, event_kind) REFERENCES team_events(id, team_id, kind) ON DELETE CASCADE,
    FOREIGN KEY (team_id, sport_code) REFERENCES teams(id, sport_code),
    UNIQUE (event_id, team_id, sport_code)
);

-- Le rôle et le sport imposés sur les clés étrangères excluent les entraîneurs,
-- les autres équipes et toute attribution individuelle dans un autre sport.
ALTER TABLE team_memberships ADD UNIQUE (id, team_id, sport_code, role);
CREATE TABLE match_goals (
    event_id bigint NOT NULL,
    team_id bigint NOT NULL,
    sport_code text NOT NULL DEFAULT 'FOOTBALL' CHECK (sport_code = 'FOOTBALL'),
    player_role text NOT NULL DEFAULT 'PLAYER' CHECK (player_role = 'PLAYER'),
    goal_index smallint NOT NULL CHECK (goal_index > 0),
    scorer_id bigint,
    assist_id bigint,
    PRIMARY KEY (event_id, goal_index),
    CHECK (scorer_id <> assist_id),
    FOREIGN KEY (event_id, team_id, sport_code)
        REFERENCES match_scores(event_id, team_id, sport_code) ON DELETE CASCADE,
    FOREIGN KEY (scorer_id, team_id, sport_code, player_role)
        REFERENCES team_memberships(id, team_id, sport_code, role) ON DELETE SET NULL (scorer_id),
    FOREIGN KEY (assist_id, team_id, sport_code, player_role)
        REFERENCES team_memberships(id, team_id, sport_code, role) ON DELETE SET NULL (assist_id)
);

COMMIT;
