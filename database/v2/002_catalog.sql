BEGIN;
SET LOCAL search_path = mercasport_v2, pg_catalog;

-- Référentiel initial. Les identifiants restent stables quand les libellés changent.
INSERT INTO sports (code, label) VALUES
    ('FOOTBALL', 'Football'),
    ('BASKET', 'Basket'),
    ('VOLLEY', 'Volley')
ON CONFLICT (code) DO NOTHING;

INSERT INTO positions (sport_code, code, label) VALUES
    ('FOOTBALL', 'GOALKEEPER', 'Gardien'),
    ('FOOTBALL', 'DEFENDER', 'Défenseur'),
    ('FOOTBALL', 'MIDFIELDER', 'Milieu'),
    ('FOOTBALL', 'FORWARD', 'Attaquant'),
    ('BASKET', 'POINT_GUARD', 'Meneur'),
    ('BASKET', 'SHOOTING_GUARD', 'Arrière'),
    ('BASKET', 'SMALL_FORWARD', 'Ailier'),
    ('BASKET', 'POWER_FORWARD', 'Ailier fort'),
    ('BASKET', 'CENTER', 'Pivot'),
    ('VOLLEY', 'SETTER', 'Passeur'),
    ('VOLLEY', 'OUTSIDE_HITTER', 'Réceptionneur-attaquant'),
    ('VOLLEY', 'OPPOSITE', 'Pointu'),
    ('VOLLEY', 'MIDDLE_BLOCKER', 'Central'),
    ('VOLLEY', 'LIBERO', 'Libéro')
ON CONFLICT (sport_code, code) DO NOTHING;

COMMIT;
