# Base de données MercaSport 2.0

Prototype PostgreSQL local pour le recrutement et l’organisation du sport amateur. Le schéma couvre le football, le basket et le volley par configuration. Le site historique utilise encore ses propres tables. La V2 pourra être raccordée au serveur une fois les parcours et la reprise de données validés.

## Organisation

| Fichier | Rôle |
| --- | --- |
| [001_schema.sql](001_schema.sql) | Première migration du schéma mercasport_v2, tables, clés, contraintes et index. |
| [002_catalog.sql](002_catalog.sql) | Sports et postes initiaux, utilisables sans les données fictives. |
| [compose.yaml](compose.yaml) | Instance PostgreSQL locale dédiée au prototype et au test de charge. |
| [test.sql](test.sql) | Vérifications métier sur PostgreSQL. La transaction de test est annulée. |
| [seed.sql](seed.sql) | Générateur de données fictives, à exécuter après avoir testé le schéma. |
| [bench.cjs](bench.cjs) | Simulateur de personnes actives, exécuté contre l’instance locale marquée comme synthétique. |

## Démarrer en local

Utiliser Docker Desktop avec le moteur Linux, Docker Compose et Node.js 22 pour installer les dépendances du dépôt. Les commandes partent de la racine du dépôt. Sur Docker Desktop Windows, préciser le contexte local desktop-linux. Sur Linux, remplacer cet argument par le contexte local qui pointe vers le socket Unix de Docker.

~~~powershell
npm ci --ignore-scripts
docker --context desktop-linux compose -f database/v2/compose.yaml up -d --wait
docker --context desktop-linux compose -f database/v2/compose.yaml exec -T db psql -X -v ON_ERROR_STOP=1 -U mercasport_v2 -d mercasport_v2_load -f /workload/test.sql
docker --context desktop-linux compose -f database/v2/compose.yaml exec -T db psql -X -v ON_ERROR_STOP=1 -v scale=1 -U mercasport_v2 -d mercasport_v2_load -f /workload/seed.sql
~~~

L’instance écoute sur 127.0.0.1:55432. PostgreSQL exécute les migrations 001 et 002 à la création du volume. Conservez ce volume pour retrouver les données fictives après un arrêt. Pour repartir de zéro lors d’une modification de la première migration, utilisez un nouveau volume de test ou supprimez explicitement le volume du projet local après avoir vérifié son nom. Les changements futurs d’une base déjà créée doivent passer par une nouvelle migration numérotée.

### Se connecter ou arrêter

~~~powershell
docker --context desktop-linux compose -f database/v2/compose.yaml exec db psql -X -U mercasport_v2 -d mercasport_v2_load
docker --context desktop-linux compose -f database/v2/compose.yaml stop
~~~

Les identifiants de Compose sont réservés au conteneur local. Pour un déploiement, prévoir un rôle de migration distinct du rôle d’application, des identifiants injectés par l’hébergeur et des permissions limitées aux opérations du serveur.

## Règles du modèle

- Un compte représente une personne. La création du compte exige un horodatage de vérification de l’e-mail fourni par le serveur d’authentification.
- Un club possède une fiche de référence. Les comptes habilités ont un rôle dans le club. La validation de ce rôle est distincte de celle de l’adresse e-mail.
- Une équipe appartient à un club et à un sport. Un compte peut avoir un profil par sport. Le poste préféré est facultatif et doit appartenir au même sport.
- Un compte peut jouer dans une seule équipe active par sport et entraîner une autre équipe. Une adhésion active est une adhésion sans date de fin. Lors d’un transfert, clôturer l’ancienne adhésion puis ouvrir la nouvelle dans la même transaction.
- Les annonces peuvent venir d’un club ou d’un joueur. Le poste recherché est facultatif. Une candidature reprend le sport de l’annonce et possède son historique de statut.
- Une conversation est accessible via ses participants. Un message doit venir d’un participant de cette conversation. Le serveur devra aussi vérifier les droits de lecture à chaque accès.
- Les événements d’équipe couvrent les matchs, les entraînements et les autres rendez-vous. Les présences et les sondages sont distincts. Les compositions sont rattachées aux matchs.

## Ajouter un sport

Le code d’un sport est stable et le libellé est destiné à l’affichage. Les équipes, profils et annonces pointent vers le catalogue. Le même code de poste peut être utilisé dans deux sports, car la clé d’un poste combine le sport et le code.

~~~sql
BEGIN;
INSERT INTO mercasport_v2.sports (code, label)
VALUES ('HANDBALL', 'Handball');

INSERT INTO mercasport_v2.positions (sport_code, code, label)
VALUES ('HANDBALL', 'GOALKEEPER', 'Gardien'),
       ('HANDBALL', 'WING', 'Ailier');
COMMIT;
~~~

L’ajout de la discipline passe par une migration de données. Le catalogue des postes peut rester vide si le sport n’en utilise pas. Côté site, les sélecteurs devront lire le catalogue via le serveur pour afficher un nouveau sport.

## Mesurer la capacité

Exécuter le test après le chargement du jeu fictif. Le facteur scale permet de régénérer le jeu à une autre taille sur une base vierge. Le facteur 1 crée 100 000 comptes, 1 000 clubs, 3 000 équipes, 90 000 annonces, 30 000 candidatures, 30 000 conversations, 600 000 messages et 30 000 événements.

~~~powershell
node database/v2/bench.cjs --users 50,200,500,1000,2000,4000,8000 --seconds 12 --think-ms 500 --pool 24 --warmup-seconds 2 --json
~~~

Un utilisateur simulé exécute une opération à la fois, puis attend environ 500 ms. Le scénario mêle recherche d’annonces avec et sans poste, lecture des messages et de l’agenda, et envoi de messages. Le p95 est le délai sous lequel passent 95 % des opérations réussies. Le chronomètre couvre l’attente d’une connexion et l’aller-retour SQL. Le débit compte les opérations réussies par seconde. Le rapport donne aussi le taux d’erreur, les délais d’expiration, l’attente du pool et le p95 par opération.

Le simulateur est volontairement raccordé à l’adresse de boucle locale. Il exige le marqueur du jeu fictif. Le scénario lit les premières pages de filtres qui contiennent des résultats et un échantillon de conversations. L’agenda utilise la date de référence enregistrée lors du chargement. Comme chaque utilisateur attend sa réponse, une base en saturation ralentit automatiquement le rythme du scénario. Les résultats caractérisent le SQL et le pool utilisés sur la machine de test. L’étape de capacité du site complet devra inclure le serveur HTTP, la vérification des droits, la messagerie en direct et l’hébergement choisi.

## Résultats du 22 décembre 2026

PostgreSQL 18.7 dans Docker Desktop sur Windows ARM64, 8 processeurs logiques et environ 7,5 Gio alloués au moteur Docker. Générateur Node.js 24.21.0 sur la même machine. Le repère choisi pour ce test est un p95 SQL et attente de connexion de 100 ms ou moins, avec zéro opération en erreur.

**Le plus haut palier prolongé qui a respecté le repère est de 125 utilisateurs actifs simulés.** Il a tenu 25 secondes à 246,0 opérations SQL réussies/s, avec un p95 de 11,8 ms et zéro erreur.

| Utilisateurs actifs simulés | Durée | Opérations réussies/s | p95 total (ms) | p95 attente du pool (ms) | Erreurs |
| ---: | --- | ---: | ---: | ---: | ---: |
| 125 | 25 s | 246,0 | 11,8 | 0,1 | 0 |
| 250 | 25 s | 472,9 | 179,0 | 121,6 | 0 |
| 500 | 45 s | 836,8 | 478,5 | 433,0 | 0 |
| 1 000 | 12 s | 1 935,6 | 44,2 | 26,5 | 0 |
| 1 000 | 18 s | 1 738,9 | 407,4 | 390,1 | 0 |
| 2 000 | 12 s | 3 761,5 | 144,3 | 138,1 | 0 |
| 4 000 | 12 s | 4 030,6 | 905,7 | 900,0 | 0 |
| 8 000 | 12 s | 1 996,1 | 2 522,6 | 2 502,1 | 12 110 |

À 1 000 utilisateurs et 24 connexions, les passages ont été variables. À 8 000, 29,1 % des opérations ont expiré. Sur les paliers difficiles, l’attente d’une connexion explique l’essentiel du délai mesuré. Le passage à 48 connexions donne des résultats contrastés sur 12 secondes : 123,1 ms à 750 utilisateurs et 79,6 ms à 1 000. Le pool de 24 reste la référence de ce rapport.

Les trois requêtes de référence ont utilisé leurs index lors du contrôle avec EXPLAIN ANALYZE. La restauration d’une sauvegarde du jeu complet a retrouvé les mêmes décomptes et la même empreinte sur les liens des 100 premières candidatures. Les scénarios SQL sont aussi passés sur cette copie restaurée.

Le résultat caractérise cette machine et ce scénario de laboratoire. Avant d’annoncer une capacité pour le site, mesurer le même mélange via l’API V2, avec les droits, la messagerie en direct et une durée au moins égale au pic attendu.

## Préparer la reprise de l’ancienne base

1. Relever les identifiants et les relations comptes → profils / clubs → équipes → annonces → candidatures dans une copie autorisée.
2. Associer les anciens postes au bon sport et fusionner les fiches club avec une correspondance d’identifiants vérifiable. Les valeurs ambiguës passent en revue manuelle.
3. Vérifier les comptes et les droits des représentants selon la politique retenue. Un ancien indicateur de modération ne constitue pas une confirmation de l’adresse e-mail.
4. Répéter l’import sur une base isolée. Comparer les volumes et contrôler un échantillon de relations et de statuts. Vérifier aussi qu’une sauvegarde se restaure correctement.
