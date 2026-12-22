# Base de données MercaSport 2.0

La V2 prend en charge le **football, le basket, le volley et le handball**. Un compte confirmé peut représenter plusieurs clubs, jouer et entraîner. Un club multisport garde une seule fiche. Les vérifications, les équipes, les annonces et les statistiques précisent le sport concerné.

| Environnement | Contenu et usage |
| --- | --- |
| Local | PostgreSQL 18 sur `127.0.0.1:55432`, base `mercasport_v2_load`. Développement, tests, restauration et charge fictive. |
| [Neon MercaSport-v2-dev](https://console.neon.tech/app/projects/falling-shadow-67804389) | Projet séparé à Francfort, branche `development`, base et schéma `mercasport_v2`. Migrations 001 à 005 installées le 22 décembre 2026. À l’installation, 4 sports, 21 postes, 5 motifs, aucun compte, club, dossier ou message. |
| Site historique | Aucun raccordement de la V2 à la production. La reprise des données fait l’objet d’une étape distincte. |

La base fournit les contrôles et les données du panel. Le serveur devra envoyer les e-mails, identifier le compte connecté et appliquer les droits d’accès. L’équipe MercaSport décidera de la validité des justificatifs.

## Organisation

| Fichier | Rôle |
| --- | --- |
| [001_schema.sql](001_schema.sql) | Comptes, profils, clubs, équipes, recrutement, messagerie et organisation. |
| [002_catalog.sql](002_catalog.sql) | Sports et postes initiaux. |
| [003_email.sql](003_email.sql) | Demandes temporaires, confirmation à usage unique et compteurs. |
| [004_clubs.sql](004_clubs.sql) | Justificatifs, décisions, historique, file de modération, échéances et annonces visibles. |
| [005_handball.sql](005_handball.sql) | Handball et sept postes. Cette migration de données peut être rejouée sans créer de doublons. |
| [compose.yaml](compose.yaml) | Conteneur local avec un volume persistant. |
| [test.sql](test.sql) · [test_email.sql](test_email.sql) · [test_clubs.sql](test_clubs.sql) | Scénarios métier et refus attendus. Chaque script annule sa transaction. Les séquences d’identifiants peuvent avancer. |
| [check_duplicates.sql](check_duplicates.sql) | Audit en lecture seule. Les résultats se limitent à des décomptes. |
| [seed.sql](seed.sql) · [fixture_verifications.sql](fixture_verifications.sql) · [fixture_handball.sql](fixture_handball.sql) | Jeu fictif local et simulation des décisions sur des clubs de démonstration. |
| [bench.cjs](bench.cjs) | Mesure locale du trafic, avec consultation du flux filtré `published_ads`. |

## Démarrer en local

Les commandes PowerShell partent de la racine du dépôt. Elles utilisent Docker Desktop en mode Linux. Node.js et les dépendances du dépôt sont nécessaires uniquement pour le simulateur. Pour Linux, adapter le contexte Docker au moteur local.

~~~powershell
$compose = @('--context', 'desktop-linux', 'compose', '-f', 'database/v2/compose.yaml')
$psql = @('exec', '-T', 'db', 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'mercasport_v2', '-d', 'mercasport_v2_load')
docker @compose up -d --wait
docker @compose @psql -c "SELECT to_regclass('mercasport_v2.pending_email_registrations'), to_regclass('mercasport_v2.club_verifications'), to_regclass('mercasport_v2.benchmark_fixture'), (SELECT count(*) FROM mercasport_v2.positions WHERE sport_code='HANDBALL') AS postes_handball"
~~~

**Volume neuf** — Docker installe les cinq migrations dans l’ordre. Les deux premières colonnes doivent contenir un nom de table et la dernière doit indiquer sept postes. Passer directement aux tests.

**Volume existant** — Docker conserve les tables lors d’un redémarrage. Si les deux premières colonnes sont déjà renseignées, les migrations 003 et 004 sont en place. Ne pas les rejouer sur ce volume. Vérifier séparément la migration 005 ci-dessous. Si le volume utilise encore les migrations 001 et 002, conserver une sauvegarde hors du conteneur puis appliquer uniquement les migrations manquantes.

~~~powershell
$backup = 'mercasport-v2-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.dump'
docker @compose exec -T db pg_dump -Fc -U mercasport_v2 -d mercasport_v2_load -f "/tmp/$backup"
if ($LASTEXITCODE -ne 0) { throw 'Échec de la sauvegarde' }
docker @compose cp "db:/tmp/$backup" (Join-Path $env:TEMP $backup)
if ($LASTEXITCODE -ne 0) { throw 'Échec de la copie de sauvegarde' }
~~~

Sur un volume en version 002, appliquer les deux fichiers après la sauvegarde. Sur un volume déjà en version 003, retirer le fichier 003 de la commande.

~~~powershell
docker @compose @psql -f /docker-entrypoint-initdb.d/003_email.sql -f /docker-entrypoint-initdb.d/004_clubs.sql
~~~

Chaque fichier de migration est transactionnel. En cas d’échec, contrôler les tables présentes avant de reprendre. Les anciennes adresses doivent être valides et déjà normalisées. Un conflit sur le nom et la ville d’un club ou sur le nom d’une équipe bloque la migration concernée pour examen. Aucune fusion automatique.

Si la troisième colonne indique `benchmark_fixture` sur un ancien jeu de démonstration et que la migration 004 vient d’être installée, exécuter **une seule fois** la commande suivante. Elle vérifie la base, le rôle, le marqueur et les comptes, clubs, équipes et mandats synthétiques attendus. Elle refuse de s’exécuter si des dossiers ou des vérificateurs existent déjà.

~~~powershell
docker @compose @psql -f /workload/fixture_verifications.sql
~~~

### Ajouter le handball à un volume existant

Si le contrôle affiche zéro poste de handball après la migration 004, appliquer la migration 005. Elle ajoute le sport et les sept postes sans modifier les profils existants.

~~~powershell
docker @compose @psql -f /docker-entrypoint-initdb.d/005_handball.sql
~~~

Sur un **ancien jeu de charge** avec le marqueur fictif et les validations des trois sports initiaux, ajouter les équipes et les profils de handball une seule fois. La commande refuse un volume contenant déjà des équipes, profils ou validations de handball. Pour un nouveau jeu, cette étape est incluse dans `seed.sql`.

~~~powershell
docker @compose @psql -f /workload/fixture_handball.sql
~~~

### Tester et contrôler les doublons

~~~powershell
docker @compose @psql -f /workload/test.sql -f /workload/test_email.sql -f /workload/test_clubs.sql
docker @compose @psql -f /workload/check_duplicates.sql
~~~

Sur une base locale **vide**, charger le jeu de charge si nécessaire. Cette commande inclut déjà les validations fictives et désactive le modérateur de démonstration à la fin.

~~~powershell
docker @compose @psql -v scale=1 -f /workload/seed.sql
docker @compose @psql -f /workload/check_duplicates.sql
~~~

L’audit doit indiquer zéro groupe pour chaque contrôle `doublon`. À l’échelle 1, il compte 100 000 comptes dont 99 000 joueurs distincts, 116 900 profils sportifs, 1 000 clubs et 4 000 validations club–sport. Un joueur présent en football et en basket compte une seule fois dans le total des personnes.

### Sauvegarder et vérifier une restauration

Utiliser la commande de sauvegarde ci-dessus avant une évolution. Pour tester une restauration, recopier l’archive dans le conteneur et créer une base temporaire au nom inédit. Vérifier les résultats et les volumes avant de décider d’une reprise.

~~~powershell
$target = 'ms_restore_' + (Get-Date -Format 'yyyyMMddHHmmss')
docker @compose cp (Join-Path $env:TEMP $backup) "db:/tmp/$backup"
if ($LASTEXITCODE -ne 0) { throw 'Archive indisponible' }
docker @compose exec -T db createdb -U mercasport_v2 $target
if ($LASTEXITCODE -ne 0) { throw 'La base de restauration doit être neuve' }
docker @compose exec -T db pg_restore --exit-on-error -U mercasport_v2 -d $target "/tmp/$backup"
if ($LASTEXITCODE -ne 0) { throw 'Restauration incomplète' }
docker @compose exec -T db psql -X -v ON_ERROR_STOP=1 -U mercasport_v2 -d $target -f /workload/test.sql -f /workload/test_email.sql -f /workload/test_clubs.sql -f /workload/check_duplicates.sql
~~~

Ces tests supposent une sauvegarde avec les cinq migrations. Pour une archive plus ancienne, appliquer les migrations manquantes dans la copie avant les tests. La simulation des validations est réservée à la base de charge. Pour arrêter le conteneur en conservant le volume, utiliser `docker @compose stop`.

## Vérifier un joueur

1. Le serveur génère un secret aléatoire de 32 octets et appelle `request_email_registration(email, empreinte)`. L’empreinte SHA-256 est fournie sous forme de 32 octets (`bytea`). La base conserve uniquement l’empreinte dans `pending_email_registrations`. Aucun compte ou profil n’est créé à cette étape.
2. Si la fonction renvoie `true`, le serveur attend la validation de la transaction puis envoie le lien. Il présente toujours la même réponse publique et limite la fréquence d’envoi. Un renvoi avec un nouveau secret remplace l’ancien lien. Un même secret ne prolonge pas le délai.
3. Quand le titulaire confirme, le serveur calcule l’empreinte du secret reçu et appelle `confirm_email_registration(empreinte)`. Un lien valide pendant **30 minutes** crée un seul compte, renseigne `email_verified_at` et retire la demande. La fonction renvoie son identifiant ou `NULL` si le lien est inconnu, remplacé, expiré ou déjà consommé.
4. Le joueur peut ensuite créer un profil par sport. Aucune licence joueur ni validation manuelle supplémentaire n’est requise.

Les fonctions utilisent l’isolation PostgreSQL par défaut `READ COMMITTED`. Les demandes concurrentes sur une même adresse sont traitées l’une après l’autre. Le serveur devra lancer périodiquement `purge_expired_email_registrations()`. Les demandes expirées cessent d’être utilisables et comptées dès leur échéance. `email_registration_counts()` sépare les demandes actives des comptes confirmés, tous rôles confondus. Compter les joueurs avec `count(DISTINCT account_id)` sur `player_profiles`.

## Vérifier un club et son représentant

**Un seul justificatif au choix pour le sport concerné.** Le club garde la même fiche lorsqu’il ajoute un sport.

| Type | Contrôle humain à réaliser |
| --- | --- |
| `AFFILIATION` | Le numéro d’affiliation fédérale appartient au club. |
| `PERSONAL_LICENSE` | La licence personnelle appartient au responsable qui fait la demande et le rattache à ce club. |

Le demandeur doit posséder un compte confirmé et une ligne de rattachement non révoquée dans `club_memberships`. Ce rattachement peut être en attente. L’équipe MercaSport vérifie la preuve. La lecture automatique d’un document, si elle est ajoutée au panel, reste une aide à la saisie.

- **Dépôt** — `submit_club_verification(club_id, sport_code, applicant_account_id, kind, federation_code, credential_number, season)` renvoie un identifiant. La saison est facultative, au format `2026` ou `2026-2027`. Une demande contient un seul type et un seul numéro.
- **Décision** — `review_club_verification(id, reviewer_id, status, reason, valid_until, reason_code)` réserve la décision aux comptes actifs de `verification_reviewers`. Le demandeur ne peut pas traiter son dossier. Une explication est obligatoire. L’échéance et le code du motif sont facultatifs. Fournir l’échéance réelle lorsqu’elle existe. Les motifs de départ figurent dans `verification_reasons`.
- **Suivi** — `club_verification_history` conserve le dépôt et chaque décision avec la date, l’auteur, le statut précédent, le motif et l’échéance. Le passage par `IN_REVIEW` ou `NEEDS_INFO` est facultatif. Pour corriger un numéro erroné, clôturer le dossier puis déposer la correction en gardant l’historique.
- **Mandat** — l’approbation du club ne modifie aucun droit de gestion. Une annonce de club exige une validation valable pour ce sport et un représentant approuvé, sans révocation. L’approbation du représentant reste une décision distincte. Aucune seconde pièce n’est requise pour valider le club.

| Besoin | Lecture côté serveur |
| --- | --- |
| File de modération | `club_verification_queue` affiche les dossiers `PENDING`, `IN_REVIEW` et `NEEDS_INFO`. Filtrer par sport. Elle signale les rapprochements, les titulaires incompatibles et les renouvellements. |
| Échéances | `club_verification_expirations` recense les validations expirées ou à échéance dans les 30 jours. L’envoi éventuel d’alertes relève du serveur. |
| Badge « Club vérifié » | `verified_club_sports` associe le club, le sport, la date de validation et la fin de validité. Pour le total global, compter les clubs distincts. |
| Annonces | Lire `published_ads` pour le flux public. La vue exclut les annonces suspendues, expirées ou émises par un représentant révoqué. Les annonces joueur restent indépendantes de la vérification des clubs. |

Un dossier `APPROVED` peut être suspendu ou clôturé comme `EXPIRED`. Une suspension bloque immédiatement le badge et les annonces du sport. La levée d’une suspension exige une nouvelle décision. L’échéance masque automatiquement la validation dès la lecture, même si le statut administratif est encore `APPROVED`. Pour renouveler, marquer l’ancien dossier `EXPIRED`, puis déposer le nouveau. Les dossiers `REJECTED` et `EXPIRED` restent dans l’historique.

## Éviter les doublons

| Objet | Garantie |
| --- | --- |
| Compte | Même adresse après retrait des espaces extérieurs et passage en minuscules. Une seule demande en attente par adresse, retirée à la confirmation. |
| Joueur | Un profil par compte et sport. Une seule équipe de joueur active par sport. Le rôle d’entraîneur est indépendant. |
| Club et équipe | Une fiche par nom et ville normalisés. Un même nom d’équipe ne peut apparaître qu’une fois par club et sport. La casse et les suites d’espaces sont neutralisées. |
| Justificatif | Une référence par fédération, type et numéro complet. Espaces et tirets sont retirés, les lettres passent en majuscules et les zéros initiaux sont conservés. Une affiliation est liée au club et une licence au titulaire lors de l’approbation. |
| Dossier | Un dossier ouvert par club et sport. Plusieurs clubs peuvent soumettre une référence litigieuse. Le premier dépôt ne réserve rien. Une seule attribution active du même justificatif est possible dans un sport. |
| Recrutement | Une candidature par annonce et compte, avec son propre historique. Un rattachement par club et compte. |

En cas de conflit, un modérateur vérifie les demandes avant d’en approuver une. Un échec d’unicité à l’approbation laisse l’autre dossier ouvert. La comparaison dans la file tient compte de la saison si elle est renseignée des deux côtés. Le lien du numéro avec son titulaire persiste entre les saisons. Une réattribution officielle demande donc un examen explicite.

Deux adresses différentes peuvent appartenir à la même personne. Deux noms proches peuvent aussi désigner le même club. Aucun de ces cas ne justifie une fusion automatique. Si deux clubs homonymes partagent une ville, contrôler leur dénomination officielle et préciser la localité avant la création. Utiliser un code fédéral stable fourni par le serveur et vérifier les formats autorisés avant d’ouvrir une nouvelle fédération.

## Droits et déploiement

Les fonctions de confirmation et de modération s’exécutent avec les droits du propriétaire et ne sont pas exécutables par `PUBLIC`. Les rôles applicatifs sont à configurer avant de raccorder le site. Les identifiants Docker sont réservés au conteneur local. Sur Neon, utiliser des secrets d’hébergement et limiter les droits de chaque rôle.

- Réserver le propriétaire aux migrations et aux opérations de maintenance. N’accorder aucune écriture directe du serveur sur les comptes, justificatifs, décisions ou habilitations.
- Donner aux services de confiance `USAGE` sur le schéma et `EXECUTE` uniquement sur les fonctions nécessaires. Séparer inscription, dépôt, modération et nettoyage. Réserver la lecture des numéros complets aux vérificateurs habilités. Les vues de liste et de badge n’exposent aucun numéro.
- Déduire les identifiants du demandeur et du modérateur de la session authentifiée. Ne jamais accepter ces identifiants du navigateur sans contrôle. Le propriétaire inscrit les comptes vérifiés de Joel ou Thomas dans `verification_reviewers` après vérification de leur identité. Aucun modérateur réel n’a été créé.
- Avant chaque évolution, vérifier projet, branche et base. Ajouter une migration numérotée, tester sur une copie et contrôler la restauration. Les fichiers de charge, les tests et les sauvegardes fictives restent en local. Ne jamais journaliser de lien secret ni de numéro de licence complet.

## Règles du modèle

- Une équipe appartient à un club et à un sport. Un compte peut avoir un profil par sport. Le poste préféré est facultatif et doit appartenir au même sport.
- Un compte peut jouer dans une seule équipe active par sport et entraîner une autre équipe. Une adhésion active est une adhésion sans date de fin. Lors d’un transfert, clôturer l’ancienne adhésion puis ouvrir la nouvelle dans la même transaction.
- Les annonces peuvent venir d’un club ou d’un joueur. Le poste recherché est facultatif. Une candidature reprend le sport de l’annonce et possède son historique de statut.
- Une conversation est accessible via ses participants. Un message doit venir d’un participant de cette conversation. Le serveur devra aussi vérifier les droits de lecture à chaque accès.
- Les événements d’équipe couvrent les matchs, les entraînements et les autres rendez-vous. Les présences et les sondages sont distincts. Les compositions sont rattachées aux matchs.

## Catalogue des sports

| Sport | Code | Postes |
| --- | --- | --- |
| Football | `FOOTBALL` | Gardien, défenseur, milieu, attaquant |
| Basket | `BASKET` | Meneur, arrière, ailier, ailier fort, pivot |
| Volley | `VOLLEY` | Passeur, réceptionneur-attaquant, pointu, central, libéro |
| Handball | `HANDBALL` | Gardien de but, ailier gauche, arrière gauche, demi-centre, arrière droit, ailier droit, pivot |

La validation du club pour le football ne suffit pas pour publier une annonce de handball. Un joueur peut conserver son équipe de football et rejoindre une équipe de handball avec le même compte.

## Ajouter un sport

Le code d’un sport est stable et le libellé est destiné à l’affichage. Les équipes, profils et annonces pointent vers le catalogue. Le même code de poste peut être utilisé dans deux sports, car la clé d’un poste combine le sport et le code.

~~~sql
BEGIN;
INSERT INTO mercasport_v2.sports (code, label)
VALUES ('FUTSAL', 'Futsal');

INSERT INTO mercasport_v2.positions (sport_code, code, label)
VALUES ('FUTSAL', 'GOALKEEPER', 'Gardien'),
       ('FUTSAL', 'PIVOT', 'Pivot');
COMMIT;
~~~

L’ajout de la discipline passe par une migration de données. Le catalogue des postes peut rester vide si le sport n’en utilise pas. Côté site, les sélecteurs devront lire le catalogue via le serveur pour afficher un nouveau sport.

## Mesurer la capacité

Exécuter le test après le chargement du jeu fictif. Le facteur scale permet de régénérer le jeu à une autre taille sur une base vierge. Le facteur 1 crée 100 000 comptes, 1 000 clubs, 4 000 équipes, 91 000 annonces, 31 000 candidatures, 30 000 conversations, 600 000 messages et 31 000 événements. Le complément handball réutilise 8 000 comptes et ajoute sept joueurs en équipe et un candidat libre par club.

~~~powershell
npm ci --ignore-scripts
node database/v2/bench.cjs --users 50,200,500,1000,2000,4000,8000 --seconds 12 --think-ms 500 --pool 24 --warmup-seconds 2 --json
~~~

Un utilisateur simulé exécute une opération à la fois, puis attend environ 500 ms. Le scénario mêle recherche d’annonces avec et sans poste, lecture des messages et de l’agenda, et envoi de messages. Le p95 est le délai sous lequel passent 95 % des opérations réussies. Le chronomètre couvre l’attente d’une connexion et l’aller-retour SQL. Le débit compte les opérations réussies par seconde. Le rapport donne aussi le taux d’erreur, les délais d’expiration, l’attente du pool et le p95 par opération.

Le simulateur est volontairement raccordé à l’adresse de boucle locale. Il exige le marqueur du jeu fictif. Le scénario lit les premières pages de filtres qui contiennent des résultats et un échantillon de conversations. L’agenda utilise la date de référence enregistrée lors du chargement. Comme chaque utilisateur attend sa réponse, une base en saturation ralentit automatiquement le rythme du scénario. Les résultats caractérisent le SQL et le pool utilisés sur la machine de test. L’étape de capacité du site complet devra inclure le serveur HTTP, la vérification des droits, la messagerie en direct et l’hébergement choisi.

### Contrôle après les migrations 003 et 004, avant l’ajout du handball

Le 22 décembre 2026, sur le jeu local complet, 50 utilisateurs simulés pendant 6 secondes ont réalisé 586 opérations réussies sans erreur, avec un p95 de 27 ms et 24 connexions. Ce contrôle court vérifie le changement de flux des annonces. Il ne mesure pas la capacité maximale. Deux validations concurrentes de la même affiliation ont donné une approbation et un dossier en attente. Après restauration, les trois suites SQL et l’audit des doublons sont passés.

## Mesures historiques du 22 décembre 2026 avant les migrations 003 et 004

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

À 1 000 utilisateurs et 24 connexions, les passages ont été variables. À 8 000, 29,1 % des opérations ont expiré. Sur les paliers difficiles, l’attente d’une connexion explique l’essentiel du délai mesuré. Le passage à 48 connexions a atteint un p95 de 123,1 ms à 750 utilisateurs et de 79,6 ms à 1 000 sur 12 secondes. Le pool de 24 reste la référence de ce rapport.

Les trois requêtes de référence ont utilisé leurs index lors du contrôle avec EXPLAIN ANALYZE. La restauration d’une sauvegarde du jeu complet a retrouvé les mêmes décomptes et la même empreinte sur les liens des 100 premières candidatures. Les scénarios SQL sont aussi passés sur cette copie restaurée.

Le résultat caractérise cette machine et ce scénario de laboratoire. Avant d’annoncer une capacité pour le site, mesurer le même mélange via l’API V2, avec les droits, la messagerie en direct et une durée au moins égale au pic attendu.

## Préparer la reprise de l’ancienne base

1. Relever les identifiants et les relations comptes → profils / clubs → équipes → annonces → candidatures dans une copie autorisée.
2. Associer les anciens postes au bon sport et fusionner les fiches club avec une correspondance d’identifiants vérifiable. Les valeurs ambiguës passent en revue manuelle.
3. Vérifier les comptes et les droits des représentants selon la politique retenue. Un ancien indicateur de modération ne constitue pas une confirmation de l’adresse e-mail.
4. Répéter l’import sur une base isolée. Comparer les volumes et contrôler un échantillon de relations et de statuts. Vérifier aussi qu’une sauvegarde se restaure correctement.
