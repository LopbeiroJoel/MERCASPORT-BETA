BEGIN READ ONLY;
SET LOCAL search_path = mercasport_v2, pg_catalog;

-- Chaque doublon compte comme un groupe, même si ce groupe contient plusieurs lignes.
-- Les noms de club rapprochés sont des candidats à examiner, sans fusion automatique.
WITH duplicate_checks (controle, categorie) AS (
    VALUES
        ('emails_confirmes_normalises', 'doublon'),
        ('inscriptions_et_comptes_en_commun', 'doublon'),
        ('dossiers_ouverts_club_sport', 'doublon'),
        ('preuves_actives_sport', 'doublon'),
        ('preuves_normalisees', 'doublon'),
        ('profils_compte_sport', 'doublon'),
        ('inscriptions_joueur_actives_compte_sport', 'doublon'),
        ('candidatures_annonce_compte', 'doublon'),
        ('rattachements_club_compte', 'doublon'),
        ('equipes_nom_normalise_club_sport', 'doublon'),
        ('clubs_nom_et_ville_normalises', 'a_examiner')
),
duplicate_groups (controle) AS (
    SELECT 'emails_confirmes_normalises' FROM accounts
    WHERE email_verified_at IS NOT NULL
    GROUP BY lower(btrim(email)) HAVING count(*) > 1
    UNION ALL
    SELECT 'inscriptions_et_comptes_en_commun'
    FROM pending_email_registrations AS p JOIN accounts AS a ON lower(a.email) = p.email
    UNION ALL
    SELECT 'dossiers_ouverts_club_sport' FROM club_verifications
    WHERE status NOT IN ('REJECTED','EXPIRED')
    GROUP BY club_id, sport_code HAVING count(*) > 1
    UNION ALL
    SELECT 'preuves_actives_sport' FROM club_verifications
    WHERE status IN ('APPROVED','SUSPENDED')
    GROUP BY credential_id, sport_code HAVING count(*) > 1
    UNION ALL
    SELECT 'preuves_normalisees' FROM verification_credentials
    GROUP BY federation_code, kind, credential_number HAVING count(*) > 1
    UNION ALL
    SELECT 'profils_compte_sport' FROM player_profiles
    GROUP BY account_id, sport_code HAVING count(*) > 1
    UNION ALL
    SELECT 'inscriptions_joueur_actives_compte_sport' FROM team_memberships
    WHERE role = 'PLAYER' AND ended_at IS NULL
    GROUP BY account_id, sport_code HAVING count(*) > 1
    UNION ALL
    SELECT 'candidatures_annonce_compte' FROM applications
    GROUP BY ad_id, applicant_account_id HAVING count(*) > 1
    UNION ALL
    SELECT 'rattachements_club_compte' FROM club_memberships
    GROUP BY club_id, account_id HAVING count(*) > 1
    UNION ALL
    SELECT 'equipes_nom_normalise_club_sport' FROM teams
    GROUP BY club_id, sport_code, normalized_label(name)
    HAVING count(*) > 1
    UNION ALL
    SELECT 'clubs_nom_et_ville_normalises' FROM clubs
    GROUP BY normalized_label(name),
             normalized_label(city)
    HAVING count(*) > 1
),
inventory (controle, nombre) AS (
    SELECT 'comptes', count(*) FROM accounts
    UNION ALL
    SELECT 'comptes_avec_profil_joueur', count(DISTINCT account_id) FROM player_profiles
    UNION ALL
    SELECT 'profils_joueur_par_sport', count(*) FROM player_profiles
    UNION ALL
    SELECT 'comptes_joueur_et_representant_actif', count(DISTINCT profile.account_id)
    FROM player_profiles AS profile
    WHERE EXISTS (
        SELECT 1
        FROM club_memberships AS membership
        WHERE membership.account_id = profile.account_id
          AND membership.approved_at IS NOT NULL
          AND membership.revoked_at IS NULL
    )
    UNION ALL
    SELECT 'demandes_email_valides', count(*) FROM pending_email_registrations WHERE expires_at > statement_timestamp()
    UNION ALL
    SELECT 'clubs_valides_distincts', count(DISTINCT club_id) FROM verified_club_sports
    UNION ALL
    SELECT 'validations_club_sport', count(*) FROM verified_club_sports
    UNION ALL
    SELECT 'clubs', count(*) FROM clubs
    UNION ALL
    SELECT 'clubs_avec_equipe', count(DISTINCT club_id) FROM teams
    UNION ALL
    SELECT 'couples_club_sport_avec_equipe', count(DISTINCT (club_id, sport_code)) FROM teams
)
SELECT check_type.categorie, check_type.controle, count(duplicate.controle) AS nombre
FROM duplicate_checks AS check_type
LEFT JOIN duplicate_groups AS duplicate USING (controle)
GROUP BY check_type.categorie, check_type.controle
UNION ALL
SELECT 'inventaire_legitime', controle, nombre FROM inventory
ORDER BY categorie, controle;

COMMIT;
