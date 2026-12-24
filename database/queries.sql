-- Trois requêtes d'exemple, pour interroger la base à la main. À lancer une par une.

-- 1. Toutes les annonces ouvertes, avec le nom du club et du poste.
SELECT ads.id, ads.title, ads.division, ads.team_kind AS equipe, clubs.name AS club, clubs.city, sports.label AS sport, positions.label AS poste
FROM ads
JOIN visible_club_sports AS clubs ON clubs.id = ads.club_id AND clubs.sport_code = ads.sport_code
JOIN sports    ON sports.code = ads.sport_code
JOIN positions ON positions.sport_code = ads.sport_code AND positions.code = ads.position_code
WHERE ads.is_open AND NOT ads.closed_by_admin AND ads.open_until > now()
ORDER BY ads.created_at DESC;

-- 2. Toutes les annonces d'un club (ici US Cerf-Volant).
SELECT ads.id, ads.title, ads.division, ads.is_open, ads.closed_by_admin, ads.open_until
FROM ads
JOIN clubs ON clubs.id = ads.club_id
WHERE clubs.name = 'US Cerf-Volant'
ORDER BY ads.created_at DESC;

-- 3. Le nombre de candidatures par annonce, y compris celles qui n'en ont aucune (LEFT JOIN).
SELECT ads.id, ads.title, count(applications.id) AS candidatures
FROM ads
LEFT JOIN applications ON applications.ad_id = ads.id
GROUP BY ads.id, ads.title
ORDER BY candidatures DESC, ads.id;
