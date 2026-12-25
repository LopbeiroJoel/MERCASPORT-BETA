-- À appliquer après 019. La convocation d'un match de football : l'heure et le lieu de rendez-vous, un message, et les joueurs.
-- Deux lignes au plus par match : celle que l'équipe voit (sent), et le brouillon du staff, effacé dès qu'il envoie.
-- Le football seulement, pour commencer : ouvrir un autre sport demandera de changer les deux CHECK.
BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

CREATE TABLE convocations (
    event_id bigint NOT NULL,
    sent boolean NOT NULL,
    team_id bigint NOT NULL,
    sport_code text NOT NULL DEFAULT 'FOOTBALL' CHECK (sport_code = 'FOOTBALL'),
    event_kind text GENERATED ALWAYS AS ('MATCH'::text) STORED,
    revision integer NOT NULL CHECK (revision > 0),
    meets_at timestamptz,
    place text NOT NULL DEFAULT '' CHECK (length(place) <= 250),
    message text NOT NULL DEFAULT '' CHECK (length(message) <= 500),
    -- Comparée à team_events.rescheduled_at : un match déplacé après l'envoi rend le rendez-vous douteux.
    saved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (event_id, sent),
    UNIQUE (event_id, sent, team_id, sport_code),
    CHECK (NOT sent OR (meets_at IS NOT NULL AND place <> '')),
    FOREIGN KEY (team_id, sport_code) REFERENCES teams(id, sport_code),
    FOREIGN KEY (event_id, team_id, event_kind) REFERENCES team_events(id, team_id, kind) ON DELETE CASCADE
);

-- Le rôle et le sport imposés sur les clés étrangères excluent les entraîneurs et les autres équipes.
CREATE TABLE convocation_players (
    event_id bigint NOT NULL,
    sent boolean NOT NULL,
    team_id bigint NOT NULL,
    sport_code text NOT NULL DEFAULT 'FOOTBALL' CHECK (sport_code = 'FOOTBALL'),
    player_role text NOT NULL DEFAULT 'PLAYER' CHECK (player_role = 'PLAYER'),
    membership_id bigint NOT NULL,
    PRIMARY KEY (event_id, sent, membership_id),
    FOREIGN KEY (event_id, sent, team_id, sport_code)
        REFERENCES convocations(event_id, sent, team_id, sport_code) ON DELETE CASCADE,
    FOREIGN KEY (membership_id, team_id, sport_code, player_role)
        REFERENCES team_memberships(id, team_id, sport_code, role)
);
CREATE INDEX convocation_players_member ON convocation_players (membership_id);

COMMIT;
