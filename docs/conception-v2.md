# MercaSport V2 : ce qu'on construit et pourquoi

Document initial validé par Thomas le 22 décembre 2026.

> La branche d’intégration ajoute le CV par sport et la discussion privée après acceptation. Elle utilise les comptes et les vérifications de Joel. Les compteurs sont dans `mercasport_v2.registration_limits`. Le [README](../README.md) décrit le schéma intégré et les migrations.

**But.** Repartir sur un site plus petit, que chaque membre de l'équipe sait expliquer ligne par ligne.

**Ce que fait le site**
- Accueil général avec un terrain par sport, puis une page par sport (football, basket, volley, handball).
- Visiteur : la page d'entrée, l'inscription, la connexion et les pages légales. Tout le reste demande un compte (demandé par Thomas le 24 décembre 2026).
- Joueur : inscription, recherche d'offres avec filtres, détail d'une offre, profil, candidature, suivi et retrait de ses candidatures.
- Club : publication et modification d'une annonce, lecture des candidatures, accepter ou refuser, clôturer une annonce.

**Évolution du périmètre**. La branche d’intégration inclut désormais le CV sportif, la page Qui sommes-nous, les discussions et les [outils d’équipe](teams.md). La publication d’offres par les joueurs reste à finaliser.
La modération et l'administration étaient aussi écartées au départ ; l'étape 3 les a ajoutées.

**Approches envisagées**
1. Garder le serveur et changer seulement le design : rapide, mais le code reste trop gros à expliquer.
2. Repartir de zéro avec les mêmes outils (HTML/CSS/JS, Node/Express, PostgreSQL) : **choix retenu**.
3. Repartir avec un framework comme React : plus d'outils à apprendre, sans besoin réel ici.

**Règles**
- Une seule base : les comptes, les clubs, les équipes et les CV sont dans le schéma `mercasport_v2`, préparé par Joel ; les annonces, les candidatures et les limites sont dans `public`.
- Les adresses principales de l'API ne changent pas : `GET /clubs/:id/ads`, `GET /ads/:id`, `POST /ads`, `POST /ads/:id/applications`.
- Le menu et le pied de page sont écrits une seule fois (`frontend/js/layout.js`).
- La V2 utilise une base neuve : elle ne modifie jamais la base de la V1.

**Direction visuelle.** Le terrain vu d'en haut et les chasubles orange de l'entraînement.
Chaque sport a son terrain, ses couleurs et sa chasuble. Le terrain n'est pas décoratif :
on clique sur son poste pour voir les offres.
Tout le reste est sobre : fond clair, listes lisibles comme une feuille de match.
