-- Données fictives pour essayer le site. Aucune de ces annonces n'est réelle.
-- Tous les comptes ont le mot de passe « mercasport » : ne pas lancer ce fichier sur le site en ligne.
-- Leurs adresses sont marquées comme confirmées, pour pouvoir postuler et publier tout de suite.
BEGIN;

-- Les clubs : on crée d'abord les comptes, puis les fiches qui s'y rattachent.
-- Les noms des clubs sont inventés : seules les villes sont réelles.
CREATE TEMP TABLE demo_clubs (name TEXT, city TEXT, email TEXT) ON COMMIT DROP;
INSERT INTO demo_clubs VALUES
  ('Étoile du Houblon', 'Hégenheim', 'houblon@mercasport.example'),
  ('Racing des Quais', 'Strasbourg', 'quais@mercasport.example'),
  ('Union des Vignes', 'Colmar', 'vignes@mercasport.example'),
  ('FC Pont-Levis', 'Saint-Louis', 'pont-levis@mercasport.example'),
  ('Sporting des Écluses', 'Strasbourg', 'ecluses@mercasport.example'),
  ('US Cerf-Volant', 'Ittenheim', 'cerf-volant@mercasport.example'),
  ('Olympique des Moulins', 'Mulhouse', 'moulins@mercasport.example'),
  ('Entente des Blés', 'Truchtersheim', 'bles@mercasport.example'),
  ('AS Pierre-Haute', 'Belfort', 'pierre-haute@mercasport.example'),
  ('FC Coquelicot', 'Hirsingue', 'coquelicot@mercasport.example'),
  ('Stade des Mouettes', 'Huningue', 'mouettes@mercasport.example'),
  ('Réveil Sportif du Lundi', 'Strasbourg', 'reveil@mercasport.example'),
  ('Jeunesse des Peupliers', 'Mulhouse', 'peupliers@mercasport.example'),
  ('Basket Club du Ried', 'Sélestat', 'ried@mercasport.example'),
  ('Volley des Remparts', 'Obernai', 'remparts@mercasport.example'),
  ('Handball de la Bruche', 'Molsheim', 'bruche@mercasport.example'),
  ('Omnisports de l''Ill', 'Strasbourg', 'ill@mercasport.example'),   -- un club, plusieurs sports
  ('Basket des Trois Ponts', 'Haguenau', 'trois-ponts@mercasport.example');   -- pas encore validé : à traiter par l'admin

INSERT INTO users (email, password_hash, role, email_verified_at)
SELECT email, 'a5b895bc61d7d40e9643503dc9cf28ae:63f307c8e318032b2d95c4c2c08c3cbead3374c7e74415d1de48ff3fe23ab5c3', 'club', now() FROM demo_clubs;

INSERT INTO clubs (user_id, name, city, description, contact_name, contact_role, website, status)
SELECT users.id, demo_clubs.name, demo_clubs.city, 'Club amateur de ' || demo_clubs.city || '.',
       'Camille Exemple', 'Secrétaire', 'https://club.example/',
       CASE WHEN demo_clubs.email = 'trois-ponts@mercasport.example' THEN 'pending' ELSE 'approved' END
FROM demo_clubs JOIN users ON users.email = demo_clubs.email;

-- Leur présentation, lue sur la page du club. Le Volley des Remparts n'en a pas encore, et celle du FC Coquelicot
-- pose problème : l'admin y trouve un signalement (plus bas).
UPDATE clubs SET description = CASE name
  WHEN 'Omnisports de l''Ill' THEN 'Trois sections partagent le même gymnase et le même club-house. On accueille des joueurs du niveau départemental au régional.

Les entraînements ont lieu en semaine, le soir. Viens nous voir avant de postuler si tu hésites.'
  WHEN 'US Cerf-Volant' THEN 'Un club de village, avec deux équipes seniors et un terrain synthétique. Après l''entraînement du jeudi, tout le monde reste manger.'
  WHEN 'FC Coquelicot' THEN 'Envoie 50 € au trésorier pour réserver ton essai.'
  ELSE '' END
WHERE name IN ('Omnisports de l''Ill', 'US Cerf-Volant', 'FC Coquelicot', 'Volley des Remparts');

-- Les joueurs.
CREATE TEMP TABLE demo_players (first_name TEXT, last_name TEXT, city TEXT, email TEXT, sport_code TEXT, position_code TEXT, foot TEXT, bio TEXT) ON COMMIT DROP;
INSERT INTO demo_players VALUES
  ('Joel', 'Lopes Ribeiro', 'Mulhouse', 'joel@mercasport.example', 'football', 'GB', 'Droit', 'Gardien depuis les U13, bon jeu au pied.'),
  ('Thomas', 'Lapin', 'Ittenheim', 'thomas@mercasport.example', 'football', 'BU', 'Droit', 'Buteur, j''aime jouer dans le dos de la défense.'),
  ('Matteo', 'GrosBras', 'Strasbourg', 'matteo@mercasport.example', 'football', 'MC', 'Gauche', 'Milieu qui court beaucoup et qui parle beaucoup.'),
  ('Lina', 'Weber', 'Sélestat', 'lina@mercasport.example', 'basket', 'MJ', NULL, 'Meneuse, dix ans de basket. J''aime courir et faire jouer les autres.');

INSERT INTO users (email, password_hash, role, email_verified_at)
SELECT email, 'a5b895bc61d7d40e9643503dc9cf28ae:63f307c8e318032b2d95c4c2c08c3cbead3374c7e74415d1de48ff3fe23ab5c3', 'player', now() FROM demo_players;

INSERT INTO players (user_id, first_name, last_name, city, sport_code, position_code, foot, bio)
SELECT users.id, first_name, last_name, city, sport_code, position_code, foot, bio
FROM demo_players JOIN users ON users.email = demo_players.email;

-- Les annonces. Le dernier nombre est l'âge de l'annonce, en heures.
CREATE TEMP TABLE demo_ads (club TEXT, sport_code TEXT, position_code TEXT, division TEXT, team_kind TEXT, foot TEXT, title TEXT, description TEXT, hours INT) ON COMMIT DROP;
INSERT INTO demo_ads VALUES
  ('Étoile du Houblon', 'football', 'GB', 'R3', 'men', NULL, 'Gardien pour l''équipe R3',
   'On prépare la deuxième partie de saison avec notre équipe senior R3 et il nous manque un gardien.

Ce qu''on recherche : bons réflexes, communication avec la défense et jeu au pied propre.

Entraînements le mardi et le jeudi soir, match le dimanche.', 5),
  ('Étoile du Houblon', 'football', 'BU', 'D4', 'men', NULL, 'On cherche un buteur en D4',
   'Notre buteur part en mutation cet hiver. L''équipe D4 cherche quelqu''un pour prendre la suite.

Ce qu''on recherche : appels de balle et finition dans la surface.

Deux entraînements par semaine, match le dimanche après-midi.', 14),
  ('Racing des Quais', 'football', 'MC', 'D1', 'men', NULL, 'Essai ouvert : milieu central, équipe D1',
   'Le groupe D1 est court à ce poste depuis la trêve : on veut un milieu central de plus pour finir la saison.

Ce qu''on recherche : bonne qualité de passe et capacité à jouer sous pression.

Licence prise en charge par le club, équipement fourni.', 23),
  ('Racing des Quais', 'football', 'DD', 'D6', 'men', NULL, 'Latéral droit pour l''équipe D6',
   'Le staff de l''équipe D6 ouvre un essai pour un latéral droit, avec du temps de jeu à la clé.

Ce qu''on recherche : joueur sérieux, disponible et solide défensivement.

Viens faire un entraînement avec nous avant de te décider.', 32),
  ('Union des Vignes', 'football', 'MOC', 'R1', 'men', 'Deux pieds', 'On cherche un milieu offensif en R1',
   'On prépare la deuxième partie de saison avec notre équipe senior R1 et il nous manque un milieu offensif.

Ce qu''on recherche : technique, vision du jeu et dernière passe. Tireur de coups francs ; sait tirer les corners.

Entraînements le mardi et le jeudi soir, match le dimanche.', 41),
  ('Union des Vignes', 'football', 'DC', 'R3', 'men', NULL, 'Essai ouvert : défenseur central, équipe R3',
   'Notre défenseur central part en mutation cet hiver. L''équipe R3 cherche quelqu''un pour prendre la suite.

Ce qu''on recherche : solide dans les duels, bon jeu de tête et bonne relance.

Deux entraînements par semaine, match le dimanche après-midi.', 50),
  ('Union des Vignes', 'football', 'AG', 'D2', 'men', 'Droit', 'Ailier gauche pour l''équipe D2',
   'Le groupe D2 est court à ce poste depuis la trêve : on veut un ailier gauche de plus pour finir la saison.

Ce qu''on recherche : rapide et bon en un contre un, capable de rentrer dans l''axe sur son pied droit.

Licence prise en charge par le club, équipement fourni.', 59),
  ('FC Pont-Levis', 'football', 'BU', 'R1', 'men', 'Deux pieds', 'On cherche un buteur en R1',
   'Le staff de l''équipe R1 ouvre un essai pour un buteur, avec du temps de jeu à la clé.

Ce qu''on recherche : finition des deux pieds, jeu dos au but et appels de balle.

Viens faire un entraînement avec nous avant de te décider.', 68),
  ('FC Pont-Levis', 'football', 'MDC', 'R3', 'women', NULL, 'Essai ouvert : milieu défensive, équipe R3',
   'On prépare la deuxième partie de saison avec notre équipe senior R3 et il nous manque une milieu défensive.

Ce qu''on recherche : récupération, placement et qualité de passe pour la première relance.

Entraînements le mardi et le jeudi soir, match le dimanche.', 77),
  ('Sporting des Écluses', 'football', 'DG', 'D1', 'men', 'Gauche', 'Latéral gauche pour l''équipe D1',
   'Notre latéral gauche part en mutation cet hiver. L''équipe D1 cherche quelqu''un pour prendre la suite.

Ce qu''on recherche : profil gaucher avec un bon volume de jeu et une bonne qualité de centre.

Deux entraînements par semaine, match le dimanche après-midi.', 86),
  ('Sporting des Écluses', 'football', 'GB', 'D5', 'men', NULL, 'On cherche un gardien en D5',
   'Le groupe D5 est court à ce poste depuis la trêve : on veut un gardien de plus pour finir la saison.

Ce qu''on recherche : placement fiable et communication avec ses défenseurs.

Licence prise en charge par le club, équipement fourni.', 95),
  ('US Cerf-Volant', 'football', 'AD', 'R2', 'men', 'Gauche', 'Essai ouvert : ailier droit, équipe R2',
   'Le staff de l''équipe R2 ouvre un essai pour un ailier droit, avec du temps de jeu à la clé.

Ce qu''on recherche : profil gaucher, technique et bon en un contre un pour rentrer intérieur.

Viens faire un entraînement avec nous avant de te décider.', 104),
  ('US Cerf-Volant', 'football', 'MC', 'R3', 'men', 'Deux pieds', 'Milieu central pour l''équipe R3',
   'On prépare la deuxième partie de saison avec notre équipe senior R3 et il nous manque un milieu central.

Ce qu''on recherche : bonne vision du jeu, qualité de passe et aisance des deux pieds.

Entraînements le mardi et le jeudi soir, match le dimanche.', 113),
  ('US Cerf-Volant', 'football', 'BU', 'D4', 'men', 'Deux pieds', 'On cherche un buteur en D4',
   'Notre buteur part en mutation cet hiver. L''équipe D4 cherche quelqu''un pour prendre la suite.

Ce qu''on recherche : efficace dans la surface, bon jeu de tête et finition des deux pieds.

Deux entraînements par semaine, match le dimanche après-midi.', 122),
  ('Olympique des Moulins', 'football', 'GB', 'N3', 'men', NULL, 'Essai ouvert : gardien, équipe N3',
   'Le groupe N3 est court à ce poste depuis la trêve : on veut un gardien de plus pour finir la saison.

Ce qu''on recherche : réflexes, sorties aériennes, communication et qualité du jeu au pied.

Licence prise en charge par le club, équipement fourni.', 131),
  ('Olympique des Moulins', 'football', 'DC', 'R3', 'men', 'Gauche', 'Défenseur central pour l''équipe R3',
   'Le staff de l''équipe R3 ouvre un essai pour un défenseur central, avec du temps de jeu à la clé.

Ce qu''on recherche : défenseur gaucher solide dans les duels, bon dans le jeu aérien et propre à la relance.

Viens faire un entraînement avec nous avant de te décider.', 140),
  ('Olympique des Moulins', 'football', 'BU', 'D2', 'women', NULL, 'On cherche une buteuse en D2',
   'On prépare la deuxième partie de saison avec notre équipe senior D2 et il nous manque une buteuse.

Ce qu''on recherche : puissance, jeu dos au but et finition.

Entraînements le mardi et le jeudi soir, match le dimanche.', 149),
  ('Entente des Blés', 'football', 'MOC', 'D1', 'men', NULL, 'Essai ouvert : milieu offensif, équipe D1',
   'Notre milieu offensif part en mutation cet hiver. L''équipe D1 cherche quelqu''un pour prendre la suite.

Ce qu''on recherche : créativité et dernière passe. Savoir tirer les corners est un plus.

Deux entraînements par semaine, match le dimanche après-midi.', 158),
  ('Entente des Blés', 'football', 'DD', 'D5', 'women', 'Droit', 'Latérale droite pour l''équipe D5',
   'Le groupe D5 est court à ce poste depuis la trêve : on veut une latérale droite de plus pour finir la saison.

Ce qu''on recherche : endurance et bonne qualité de centre du pied droit.

Licence prise en charge par le club, équipement fourni.', 167),
  ('AS Pierre-Haute', 'football', 'AG', 'R2', 'men', 'Gauche', 'On cherche un ailier gauche en R2',
   'Le staff de l''équipe R2 ouvre un essai pour un ailier gauche, avec du temps de jeu à la clé.

Ce qu''on recherche : rapide, capable de déborder et de centrer du pied gauche.

Viens faire un entraînement avec nous avant de te décider.', 176),
  ('AS Pierre-Haute', 'football', 'MDC', 'D6', 'men', NULL, 'Essai ouvert : milieu défensif, équipe D6',
   'On prépare la deuxième partie de saison avec notre équipe senior D6 et il nous manque un milieu défensif.

Ce qu''on recherche : placement et impact dans les duels.

Entraînements le mardi et le jeudi soir, match le dimanche.', 185),
  ('FC Coquelicot', 'football', 'DC', 'R3', 'men', NULL, 'Défenseur central pour l''équipe R3',
   'Notre défenseur central part en mutation cet hiver. L''équipe R3 cherche quelqu''un pour prendre la suite.

Ce qu''on recherche : bon jeu de tête, puissance et placement.

Deux entraînements par semaine, match le dimanche après-midi.', 194),
  ('FC Coquelicot', 'football', 'MC', 'D4', 'men', NULL, 'On cherche un milieu central en D4',
   'Le groupe D4 est court à ce poste depuis la trêve : on veut un milieu central de plus pour finir la saison.

Ce qu''on recherche : joueur technique avec une bonne qualité de passe ; sait tirer les corners.

Licence prise en charge par le club, équipement fourni.', 203),
  ('Stade des Mouettes', 'football', 'DG', 'R2', 'men', 'Gauche', 'Essai ouvert : latéral gauche, équipe R2',
   'Le staff de l''équipe R2 ouvre un essai pour un latéral gauche, avec du temps de jeu à la clé.

Ce qu''on recherche : rapidité, endurance et capacité à répéter les efforts sur le côté gauche.

Viens faire un entraînement avec nous avant de te décider.', 212),
  ('Stade des Mouettes', 'football', 'AD', 'D1', 'men', 'Droit', 'Ailier droit pour l''équipe D1',
   'On prépare la deuxième partie de saison avec notre équipe senior D1 et il nous manque un ailier droit.

Ce qu''on recherche : rapide et bon en un contre un, avec une bonne qualité de centre.

Entraînements le mardi et le jeudi soir, match le dimanche.', 221),
  ('Jeunesse des Peupliers', 'football', 'MOC', 'R2', 'women', 'Deux pieds', 'On cherche une milieu offensive en R2',
   'Notre milieu offensive part en mutation cet hiver. L''équipe R2 cherche quelqu''un pour prendre la suite.

Ce qu''on recherche : technique, créativité et aisance des deux pieds. Savoir tirer les coups francs est un plus.

Deux entraînements par semaine, match le dimanche après-midi.', 230),
  ('Jeunesse des Peupliers', 'football', 'DC', 'D3', 'men', NULL, 'Essai ouvert : défenseur central, équipe D3',
   'Le groupe D3 est court à ce poste depuis la trêve : on veut un défenseur central de plus pour finir la saison.

Ce qu''on recherche : solide dans les duels et capable de relancer simplement.

Licence prise en charge par le club, équipement fourni.', 239),
  ('Réveil Sportif du Lundi', 'football', 'BU', 'R1', 'men', NULL, 'Buteur pour l''équipe R1',
   'Le staff de l''équipe R1 ouvre un essai pour un buteur, avec du temps de jeu à la clé.

Ce qu''on recherche : appels de balle, bon jeu de tête et efficacité devant le but.

Viens faire un entraînement avec nous avant de te décider.', 248),
  ('US Cerf-Volant', 'football', 'PD', 'R2', 'men', NULL, 'On cherche un piston droit en R2',
   'On prépare la deuxième partie de saison avec notre équipe senior R2 et il nous manque un piston droit.

Ce qu''on recherche : du volume de jeu et de bons centres pour animer tout le couloir.

Entraînements le mardi et le jeudi soir, match le dimanche.', 96),
  ('Union des Vignes', 'football', 'PG', 'R1', 'men', NULL, 'Essai ouvert : piston gauche, équipe R1',
   'Notre piston gauche part en mutation cet hiver. L''équipe R1 cherche quelqu''un pour prendre la suite.

Ce qu''on recherche : un joueur endurant, à l''aise dans une défense à trois.

Deux entraînements par semaine, match le dimanche après-midi.', 113),
  ('Jeunesse des Peupliers', 'football', 'MD', 'D3', 'men', NULL, 'Milieu droit pour l''équipe D3',
   'Le groupe D3 est court à ce poste depuis la trêve : on veut un milieu droit de plus pour finir la saison.

Ce qu''on recherche : de l''activité et du repli défensif.

Licence prise en charge par le club, équipement fourni.', 130),
  ('Sporting des Écluses', 'football', 'MG', 'D1', 'men', NULL, 'On cherche un milieu gauche en D1',
   'Le staff de l''équipe D1 ouvre un essai pour un milieu gauche, avec du temps de jeu à la clé.

Ce qu''on recherche : de la qualité de passe et de l''envie.

Viens faire un entraînement avec nous avant de te décider.', 147),
  ('Basket Club du Ried', 'basket', 'MJ', 'PN', 'women', NULL, 'Meneuse pour l''équipe première',
   'Notre meneuse titulaire est blessée jusqu''au printemps. On cherche quelqu''un pour prendre le jeu en main dès janvier.

Ce qu''on recherche : de la vision, du calme sous pression et l''envie de défendre.

Entraînements le mardi et le vendredi soir, match le samedi.', 2),
  ('Omnisports de l''Ill', 'basket', 'AF', 'R2', 'men', NULL, 'Ailier fort en R2',
   'L''équipe R2 est jeune et manque de taille à l''intérieur.

Ce qu''on recherche : du rebond, des écrans solides et un tir à mi-distance correct.

Deux entraînements par semaine à Strasbourg.', 30),
  ('Basket Club du Ried', 'basket', 'PV', 'R3', 'men', NULL, 'On cherche un pivot en R3',
   'On joue souvent sans vrai pivot et ça se voit au rebond.

Ce qu''on recherche : de la présence dans la raquette, même si tu reprends après une pause.

Un entraînement par semaine, match le dimanche matin.', 52),
  ('Omnisports de l''Ill', 'basket', 'AR', 'D1', 'men', NULL, 'Arrière shooteur, équipe D1',
   'La D1 vise la montée et cherche de l''adresse à trois points.

Ce qu''on recherche : un tireur en confiance qui défend sur l''homme.

Viens faire un entraînement avec nous avant de te décider.', 75),
  ('Basket Club du Ried', 'basket', 'AI', 'D2', 'mixed', NULL, 'Ailier pour compléter la D2',
   'Groupe loisir sérieux : on aime gagner, et on reste manger après le match.

Ce qu''on recherche : quelqu''un de polyvalent, disponible un week-end sur deux.

Licence prise en charge à moitié par le club.', 120),
  ('Volley des Remparts', 'volley', 'PA', 'PN', 'women', NULL, 'Passeuse pour la pré-nationale',
   'Notre passeuse déménage en février et on veut préparer la suite dès maintenant.

Ce qu''on recherche : de la régularité à la passe et une bonne entente avec les centrales.

Entraînements le lundi et le jeudi soir, match le samedi soir.', 8),
  ('Volley des Remparts', 'volley', 'LI', 'R1', 'men', NULL, 'Libéro en R1',
   'On prend trop de points au service adverse.

Ce qu''on recherche : une réception solide et de la voix en défense.

Entraînements le mardi et le jeudi soir.', 41),
  ('Omnisports de l''Ill', 'volley', 'CE', 'R2', 'men', NULL, 'On cherche un central en R2',
   'L''équipe R2 n''a plus que deux centraux pour finir la saison.

Ce qu''on recherche : du bloc, de la mobilité et une attaque rapide au centre.

Deux entraînements par semaine à Strasbourg.', 63),
  ('Volley des Remparts', 'volley', 'RA', 'D1', 'mixed', NULL, 'Réceptionneur-attaquant, équipe départementale',
   'L''équipe se relance cette année avec un groupe mélangé, jeunes et anciens.

Ce qu''on recherche : quelqu''un à l''aise en réception, le reste se travaille.

Un entraînement par semaine, bonne ambiance garantie.', 98),
  ('Omnisports de l''Ill', 'volley', 'PO', 'PN', 'men', NULL, 'Pointu pour la fin de saison',
   'On joue le maintien et il nous manque un vrai finisseur.

Ce qu''on recherche : de la puissance côté droit et un bon service.

Essai possible dès la reprise de janvier.', 140),
  ('Handball de la Bruche', 'handball', 'GB', 'N3', 'men', NULL, 'Gardien pour la N3',
   'Un de nos deux gardiens arrête en décembre.

Ce qu''on recherche : de l''expérience au niveau régional ou national et une relance rapide.

Trois entraînements par semaine, match le samedi soir.', 11),
  ('Handball de la Bruche', 'handball', 'PV', 'PN', 'women', NULL, 'Pivot en pré-nationale',
   'Notre jeu passe beaucoup par le pivot et on manque de rotation.

Ce qu''on recherche : du gabarit, de bonnes mains et de l''endurance en défense.

Entraînements le mercredi et le vendredi soir.', 36),
  ('Omnisports de l''Ill', 'handball', 'DC', 'EXC', 'men', NULL, 'Demi-centre, équipe Excellence',
   'On cherche un meneur de jeu pour encadrer un groupe très jeune.

Ce qu''on recherche : de la lecture du jeu et de la patience.

Deux entraînements par semaine à Strasbourg.', 58),
  ('Handball de la Bruche', 'handball', 'AG', 'EXC', 'men', NULL, 'Ailier gauche rapide',
   'On récupère beaucoup de ballons, il nous manque quelqu''un pour finir les contre-attaques.

Ce qu''on recherche : de la vitesse et de l''adresse dans les petits angles.

Licence prise en charge par le club.', 85),
  ('Omnisports de l''Ill', 'handball', 'ARG', 'HON', 'men', NULL, 'Arrière gauche pour l''équipe Honneur',
   'L''équipe tourne à neuf joueurs depuis la rentrée.

Ce qu''on recherche : un bon tir de loin et de l''envie en défense.

Un entraînement par semaine, match le dimanche.', 110),
  ('Handball de la Bruche', 'handball', 'ARD', 'D1', 'men', NULL, 'Arrière droit gaucher, si possible',
   'La D1 joue sans gaucher depuis deux saisons.

Ce qu''on recherche : un gaucher, ou un droitier que le poste n''effraie pas.

Viens faire un entraînement avec nous avant de te décider.', 150),
  ('Omnisports de l''Ill', 'handball', 'AD', 'D2', 'mixed', NULL, 'Ailier droit en D2',
   'Groupe loisir qui joue en championnat départemental.

Ce qu''on recherche : quelqu''un de régulier, tous niveaux acceptés.

Match le dimanche matin.', 165),
  ('Basket des Trois Ponts', 'basket', 'AR', 'R2', 'men', NULL, 'Arrière pour notre équipe R2',
   'Annonce préparée par un club en attente : elle devient visible quand un admin valide le club.', 6);

INSERT INTO ads (club_id, sport_code, position_code, division, team_kind, foot, title, description, created_at)
SELECT clubs.id, sport_code, position_code, division, team_kind, foot, title, demo_ads.description, now() - hours * INTERVAL '1 hour'
FROM demo_ads JOIN clubs ON clubs.name = demo_ads.club;

-- Quelques candidatures, pour que les pages ne soient pas vides.
CREATE TEMP TABLE demo_applications (email TEXT, club TEXT, sport_code TEXT, division TEXT, position_code TEXT, status TEXT, message TEXT) ON COMMIT DROP;
INSERT INTO demo_applications VALUES
  ('thomas@mercasport.example', 'US Cerf-Volant', 'football', 'D4', 'BU', 'pending', 'Bonjour, j''habite à côté du stade et je cherche une équipe senior. Je peux venir à l''entraînement de jeudi.'),
  ('thomas@mercasport.example', 'Réveil Sportif du Lundi', 'football', 'R1', 'BU', 'accepted', 'Bonjour, buteur disponible tout de suite, partant pour un essai.'),
  ('matteo@mercasport.example', 'US Cerf-Volant', 'football', 'R3', 'MC', 'pending', 'Salut, milieu gaucher, deux saisons en R3. Je suis libre les mardis et jeudis soir.'),
  ('joel@mercasport.example', 'Olympique des Moulins', 'football', 'N3', 'GB', 'rejected', 'Bonjour, gardien motivé, je souhaite tenter ma chance avec votre équipe N3.'),
  ('lina@mercasport.example', 'Basket Club du Ried', 'basket', 'PN', 'MJ', 'pending', 'Bonjour, meneuse, j''habite Sélestat et je suis libre les mardis et vendredis.');

INSERT INTO applications (ad_id, player_id, message, status)
SELECT ads.id, players.id, demo_applications.message, demo_applications.status
FROM demo_applications
JOIN users   ON users.email = demo_applications.email
JOIN players ON players.user_id = users.id
JOIN clubs   ON clubs.name = demo_applications.club
JOIN ads     ON ads.club_id = clubs.id AND ads.sport_code = demo_applications.sport_code
            AND ads.division = demo_applications.division
            AND ads.position_code = demo_applications.position_code;

-- Deux signalements, pour essayer l'espace admin : un club, puis une annonce.
INSERT INTO reports (club_id, user_id, reason, details, reported_text)
SELECT clubs.id, users.id, 'scam', 'Le club demande de l''argent avant l''essai.', clubs.description
FROM clubs, users WHERE clubs.name = 'FC Coquelicot' AND users.email = 'matteo@mercasport.example';

-- Le club a changé cette annonce une heure après : l'admin lit quand même le texte signalé.
INSERT INTO reports (ad_id, user_id, reason, details, reported_title, reported_text, created_at)
SELECT ads.id, users.id, 'fake', 'Je connais ce club, il n''a pas d''équipe à ce niveau.', 'Gardien pour notre future équipe N3',
       'On n''a pas encore d''équipe en N3, mais on prend déjà les noms des gardiens intéressés.', now() - INTERVAL '2 hours'
FROM ads JOIN clubs ON clubs.id = ads.club_id, users
WHERE clubs.name = 'Olympique des Moulins' AND ads.division = 'N3' AND users.email = 'lina@mercasport.example'
LIMIT 1;
UPDATE ads SET edited_at = now() - INTERVAL '1 hour' WHERE id IN (SELECT ad_id FROM reports);

COMMIT;
