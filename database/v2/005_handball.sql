BEGIN;

INSERT INTO mercasport_v2.sports (code, label)
VALUES ('HANDBALL', 'Handball')
ON CONFLICT (code) DO NOTHING;

INSERT INTO mercasport_v2.positions (sport_code, code, label) VALUES
    ('HANDBALL', 'GOALKEEPER', 'Gardien de but'),
    ('HANDBALL', 'LEFT_WING', 'Ailier gauche'),
    ('HANDBALL', 'LEFT_BACK', 'Arrière gauche'),
    ('HANDBALL', 'CENTER_BACK', 'Demi-centre'),
    ('HANDBALL', 'RIGHT_BACK', 'Arrière droit'),
    ('HANDBALL', 'RIGHT_WING', 'Ailier droit'),
    ('HANDBALL', 'PIVOT', 'Pivot')
ON CONFLICT (sport_code, code) DO NOTHING;

COMMIT;
