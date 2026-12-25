# MercaSport : ce qu'il reste à faire avant d'ouvrir le site

## Où en sont les branches

Depuis le 24 décembre, `main` contient la V2 de Joel avec les équipes. La branche `v2` contient tout cela, et les étapes de Thomas en plus. Fusionner `v2` dans `main` n'a donc rien à raccorder, tant que personne n'écrit dans `main` entre-temps.

- [ ] Fusionner `v2` dans `main`, à deux, puis repartir de là chacun.
- [ ] Mettre à jour la base de l'aperçu en ligne avant d'y publier cette version (voir « Prévisualisation Vercel » dans le [README](README.md)).
- [ ] Finaliser la publication d’annonces par les joueurs.
- [ ] Une fois Gmail autorisé par Joel, tester un envoi réel depuis la boîte MercaSport vers elle-même. Vérifier la réception et le passage au choix du mot de passe.

Pour mettre à niveau une base déjà créée, suivre les migrations du [README](README.md). Ne jamais réinitialiser une base existante avec le script de démo.

## Suivi initial de Thomas sur v2

MercaSport met en relation des joueurs et des clubs amateurs (football, basket, volley, handball).
C'est un projet personnel de Thomas et Joel. But : l'ouvrir à de vrais clubs.

La V2 fonctionne en local : comptes joueur et club, recherche, publication, candidatures, réponses.
Lire `README.md` avant de commencer : il explique les fichiers, les tables et l'API.

## Règles de travail

- **Une étape à la fois**, dans l'ordre. À la fin de chacune : résumer ce qui a changé, dire comment l'essayer, puis attendre l'accord de Thomas.
- Travailler sur la branche `v2`, un commit par étape. Ne pas toucher à `main`. Ne rien envoyer sur GitHub sans accord.
- **À chaque étape et à chaque changement, mettre à jour `README.md` dans le même commit** : une entrée en haut de « Journal des étapes » (ce qui change, comment l'essayer, où c'est dans le code), et les parties du README que le changement rend fausses. Une étape sans son entrée n'est pas terminée.
- Garder les mêmes outils : JavaScript simple, Express, PostgreSQL. Pas de framework. Demander avant d'ajouter une bibliothèque.
- Garder le design : couleurs et boutons de `frontend/css/base.css`, menu dans `frontend/js/layout.js`. Vérifier chaque page sur téléphone (375 px).
- Lire `docs/style.md` avant de toucher à une page : ce qu'on évite, et les transitions déjà en place.
- Écrire les textes et les commentaires en français simple, et expliquer chaque nouveau terme technique.
- Le site est en français et en anglais : tout nouveau texte a sa traduction dans `frontend/js/en.js`, et chaque e-mail existe dans les deux langues (`backend/mail-texts.js`).
- Une page publique lit toujours la vue `visible_clubs`, jamais la table `clubs`.
- Ajouter des tests dans `tests/api.test.js` pour chaque nouvelle règle. `npm test` et `npm run demo` doivent toujours marcher, sans compte ni clé externe.
- Ne jamais écrire de mot de passe ou de clé dans le code. Ne pas afficher le contenu de `.env`. Ajouter les nouveaux noms de variables, vides, dans `.env.example`.
- Si une information manque (nom, adresse, e-mail de contact), écrire `[À COMPLÉTER]` et le signaler. Ne rien inventer.

## Étape 1 : enlever les restes de l'école (faite)

- Bas de page (`frontend/js/layout.js`) : retirer « Projet étudiant EPITECH Strasbourg. Les annonces sont fictives. » En mode démo seulement, garder un message qui dit que les annonces sont fictives.
- Retirer les mentions du « sujet » dans `README.md`, `docs/conception-v2.md`, `database/schema.sql`, `database/queries.sql` et `tests/api.test.js`.
- `database/seed.sql` : remplacer les noms de clubs de football par des noms inventés, car ils peuvent correspondre à de vrais clubs. Adapter les tests, `scripts/demo.js` et le README.

**Terminé quand** plus aucun texte ne parle d'école, et que la démo n'utilise que des clubs inventés.

## Étape 2 : e-mails et gestion du compte (faite)

- Créer `backend/mail.js`, un seul endroit qui envoie les e-mails, avec l'API de Brevo (`BREVO_API_KEY`, `MAIL_FROM`, `APP_URL`). En démo et dans les tests, ne rien envoyer : afficher le message dans le terminal.
- Vérifier l'e-mail à l'inscription avec un lien valable 24 h. Tant qu'il n'est pas vérifié, on peut naviguer, mais pas postuler ni publier. Prévoir un bouton pour renvoyer le lien.
- « Mot de passe oublié » : lien valable 1 h, utilisable une seule fois. Afficher la même réponse que l'e-mail existe ou non.
- Dans le profil : changer son mot de passe (en demandant l'ancien) et son e-mail (en vérifiant le nouveau).
- Changer de mot de passe ferme toutes les autres sessions.
- Dans la base, ne garder que l'empreinte des jetons, comme pour `sessions`.

**Terminé quand** on peut perdre son mot de passe et retrouver son compte, et qu'un lien expiré ou déjà utilisé est refusé.

## Étape 3 : vérification des clubs et espace admin (faite)

Aujourd'hui, n'importe qui peut créer un compte au nom d'un club qui n'est pas le sien. C'est le point le plus important avant l'ouverture.

- Un nouveau club est « en attente ». Il peut préparer ses annonces, mais elles restent invisibles jusqu'à sa validation. Le lui dire clairement dans son espace.
- Demander à l'inscription de quoi vérifier : nom et rôle de la personne dans le club, site ou page officielle du club.
- Ajouter le rôle `admin`, créé uniquement par une commande (`npm run admin:create`), jamais par le formulaire d'inscription.
- Page `admin.html`, réservée aux admins : valider ou refuser un club, clôturer une annonce, bloquer ou débloquer un compte, lire les signalements.
- Bouton « Signaler cette annonce » sur la page d'une offre, avec un motif.
- Un compte bloqué est déconnecté tout de suite et ses annonces disparaissent.

**Terminé quand** les tests prouvent qu'un club non validé n'apparaît nulle part, et qu'un joueur ou un club n'accède à aucune route admin.

## Étape 4 : données personnelles (faite)

- Page `confidentialite.html` : quelles données, pourquoi, qui les voit, combien de temps, quels droits, à qui écrire, quels prestataires (hébergeur, base, e-mails). Dire clairement que le club voit le profil, l'e-mail et le téléphone du joueur qui postule.
- Page `mentions-legales.html` : éditeur, contact, hébergeur, avec des `[À COMPLÉTER]`.
- Lien vers ces deux pages dans le bas de page. Phrase courte et lien vers la confidentialité dans le formulaire d'inscription.
- Âge : au lancement, réserver les comptes joueurs aux 18 ans et plus, avec une case à cocher. Toutes les divisions du site sont des divisions seniors.
- Dans le profil : « Télécharger mes données » et « Supprimer mon compte » (mot de passe demandé, suppression réelle dans la base).
- Conservation : supprimer les comptes inactifs depuis 2 ans, après un e-mail d'avertissement.
- Ne pas ajouter d'outil de mesure d'audience ni de traceur : le site n'utilise que son cookie de connexion.

**Terminé quand** un compte supprimé ne laisse aucune donnée personnelle dans la base, test à l'appui.

## Étape 5 : alertes par e-mail (faite)

- Au club, quand il reçoit une candidature. Au joueur, quand le club répond. Au club, quand son compte est validé ou refusé.
- L'e-mail contient un lien vers le site, pas les coordonnées de l'autre personne.
- Réglage dans le profil pour couper ces alertes. Les e-mails de sécurité (mot de passe, vérification) restent toujours actifs.
- Si l'envoi échoue, l'action du site réussit quand même et l'erreur est notée côté serveur.

**Terminé quand** chaque action envoie un seul e-mail, à la bonne personne.

## Étape 6 : sécurité et volume (faite)

- Limite des essais : elle est aujourd'hui dans la mémoire du serveur (`backend/routes/account.js`), donc inefficace sur Vercel, qui fait tourner plusieurs serveurs. La déplacer dans la base, et l'appliquer aussi à l'inscription, au mot de passe oublié, aux candidatures et aux signalements.
- Ajouter les en-têtes de sécurité HTTP, dont une Content-Security-Policy (la liste de ce que la page a le droit de charger). Attention : les terrains utilisent des attributs `style`, à autoriser dans `style-src`.
- Clôturer automatiquement une annonce après 60 jours, avec un bouton pour la rouvrir.
- Afficher les offres par pages de 20 et limiter le nombre d'annonces ouvertes par club (20).

**Terminé quand** les tests couvrent chaque limite et que la console du navigateur n'affiche aucune erreur.

## Étape 7 : compléter le site avant l'ouverture

Dans l'ordre conseillé. Un commit par point.

- [x] Site fermé aux visiteurs : une page d'entrée pour s'inscrire ou se connecter, et rien d'autre sans compte (voir « Le site est fermé aux visiteurs » dans `README.md`).
- [x] Un lien par sport dans le menu de gauche.
- [x] L'inscription de Joel (lien par e-mail, CV par sport, équipe et justificatif du club) et son design en trois passes.
- [x] Postuler plus vite : le joueur voit le CV que le club recevra, et son message est déjà commencé.
- [x] Équipe féminine, masculine ou mixte : à choisir en publiant, à montrer dans les listes et le détail, et à filtrer dans la recherche.
- [x] Modifier une annonce : un club corrige l'équipe, le poste, la division, le titre ou la description sans la clôturer.
- [x] Les équipes de Joel (effectif, calendrier, compositions, résultats, groupe), sa messagerie et sa recherche, dans le menu de `v2`.
- [x] Retirer sa candidature : un joueur annule, et le club ne la voit plus. S'il l'avait acceptée, il est prévenu.
- [x] Une page par club : sa présentation, ses sports et ses annonces ouvertes. Le nom du club y mène, et on peut signaler un club.
- [x] La convocation d'un match de football : le club coche les joueurs, donne le rendez-vous et envoie. Chaque convoqué répond, et la composition se fait parmi eux.
- [ ] Une page d'erreur pour une adresse inconnue : le serveur renvoie aujourd'hui du JSON.
- [ ] L'aperçu d'un lien partagé (titre, texte et image sur WhatsApp ou Instagram). Une annonce étant réservée aux inscrits, l'aperçu montre le site, pas l'annonce.
- [ ] L'interrupteur « Me prévenir par e-mail » (page « Profil ») reste gris quand il est allumé, au lieu de passer au vert : dans `frontend/css/motion.css`, la règle `.switch:checked` est moins forte que celle du dessus.

**Terminé quand** chaque point a ses tests, en français et en anglais, à 1280 px et 390 px.

## Étape 8 : mise en ligne

- Écrire `docs/mise-en-ligne.md`, un pas-à-pas pour Thomas : créer la base, régler les variables sur Vercel (dont `LIMIT_SECRET`, voir `.env.example`), lancer `npm run db:setup` **sans** `--demo`, créer le premier admin, relier le nom de domaine.
- Utiliser deux bases séparées : une pour les essais, une pour le vrai site.
- À partir de l'ouverture, ne plus modifier `schema.sql` pour une base existante : passer par des fichiers numérotés dans `database/migrations/`.
- Programmer `npm run accounts:cleanup` chaque jour : il s'occupe des comptes inactifs et efface les empreintes d'essais, comme promis dans `confidentialite.html`.
- Vérifier que les en-têtes de `vercel.json` arrivent bien sur le site en ligne (pages et API).
- Choisir un mot de passe demande au serveur de lire `frontend/js/password-rules.mjs`, mais `vercel.json` laisse tout `frontend/` hors du serveur (`excludeFiles`) : l'inscription risque d'échouer en ligne. Ajouter ce fichier à `includeFiles`, puis essayer une inscription complète.
- Vérifier les sauvegardes de la base, et essayer d'en restaurer une.
- Dérouler tous les parcours sur Chrome, sur Safari et sur un vrai téléphone.

**Terminé quand** un club et un joueur de confiance ont fait un parcours complet sur le vrai site.

## Ce que Thomas et Joel décident ou font eux-mêmes

- [x] Nom et contact à afficher dans les mentions légales : Thomas Coelho et Joel Lopes Ribeiro, mercasport.contact@gmail.com, sans adresse ni téléphone
- [ ] Adresse e-mail de contact et nom de domaine
- [ ] Comptes Brevo, Vercel et base PostgreSQL, et saisie des clés
- [ ] Qui est admin et comment vérifier un club (appel, e-mail officiel...)
- [x] Âge minimum : 18 ans (confirmé)
- [ ] Vérification des noms de divisions (`database/schema.sql`) avec quelqu'un du basket, du volley et du handball
- [ ] Relecture des pages légales avant l'ouverture

## Plus tard, pas maintenant

Messagerie, recherche par distance, alerte pour une nouvelle annonce à son poste, page « Comment ça marche », équipes jeunes et mineurs, annonces de joueurs, convocations au basket, au volley et au handball, autres sports, application mobile.
