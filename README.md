# MercaSport V2

Le mercato du football amateur : les joueurs cherchent un club, les clubs publient leurs annonces.

## Lancer le site

Il faut **Node.js 22 ou plus** (le programme qui fait tourner du JavaScript hors du navigateur).

```bash
npm install     # télécharge les bibliothèques listées dans package.json
npm run demo    # lance le site avec une base temporaire et des données fictives
```

Ouvre http://localhost:3000. Pas besoin d'installer PostgreSQL.
`Ctrl + C` arrête le site et efface ce que tu as créé.

| Compte de démo | E-mail | Mot de passe |
|---|---|---|
| Joueur | `thomas@mercasport.example` | `mercasport` |
| Club | `ittenheim@mercasport.example` | `mercasport` |

## Le trajet d'une demande

1. Tu ouvres `offres.html`. Le navigateur lit `frontend/js/offres.js`.
2. Ce script appelle `api("GET", "/ads")` : c'est un `fetch()`, une demande envoyée au serveur.
3. `backend/app.js` reçoit la demande et la confie à `backend/routes/ads.js`.
4. Cette route interroge la base avec du SQL et reçoit des lignes.
5. Elle les renvoie en **JSON** (du texte qui décrit des données).
6. `offres.js` crée une ligne à l'écran pour chaque annonce.

## Où se trouve quoi

| Je cherche | Fichier |
|---|---|
| Les 7 tables | `database/schema.sql` |
| Les données fictives, les 3 requêtes du sujet | `database/seed.sql`, `database/queries.sql` |
| L'assemblage du serveur | `backend/app.js` |
| Les mots de passe et la connexion | `backend/auth.js` |
| La vérification des champs | `backend/validate.js` |
| Les adresses de l'API | `backend/routes/` |
| Le menu et le pied de page | `frontend/js/layout.js` |
| Les couleurs, la police, les boutons | `frontend/css/base.css` |
| Le terrain, les listes | `frontend/css/pages.css` |
| Une page | `frontend/<page>.html` et `frontend/js/<page>.js` (`accueil.js` pour `index.html`) |

## Les tables

```
users ──┬── players ── applications ── ads ── clubs ──┐
        ├── sessions                    │              │
        └──────────────────────── positions    (users)─┘
```

Un compte (`users`) a une fiche joueur **ou** une fiche club. Un club publie des annonces (`ads`),
chacune pour un poste (`positions`). Une candidature (`applications`) relie un joueur à une annonce.

## L'API

| Méthode et adresse | Pour qui | Rôle |
|---|---|---|
| `GET /ads?position=&division=&city=&q=` | tous | chercher des annonces ouvertes |
| `GET /ads/:id` | tous | lire une annonce |
| `GET /clubs/:id/ads` | tous | les annonces ouvertes d'un club |
| `GET /positions` | tous | les postes et leur nombre d'offres |
| `POST /auth/register`, `/auth/login`, `/auth/logout` | tous | compte |
| `GET /auth/me` | tous | qui est connecté (`null` sinon) |
| `PATCH /profile` | connecté | modifier sa fiche |
| `POST /ads/:id/applications` | joueur | postuler |
| `GET /my/applications` | joueur | ses candidatures |
| `POST /ads` | club | publier |
| `PATCH /ads/:id` | club | clôturer ou rouvrir |
| `GET /my/ads`, `GET /ads/:id/applications` | club | ses annonces, les candidatures reçues |
| `PATCH /applications/:id` | club | accepter ou refuser |

Codes de réponse : `200` réussi, `201` créé, `400` champ invalide, `401` pas connecté,
`403` mauvais type de compte, `404` introuvable, `409` déjà fait, `429` trop d'essais.

## Tests

`npm test` crée une base temporaire et vérifie l'API, y compris qu'un club ne peut pas lire
les candidatures d'un autre.

## Avec une vraie base PostgreSQL

La V2 a besoin d'une base **neuve**. Sa variable s'appelle `DATABASE_URL_V2`, exprès :
elle ne peut pas se brancher par erreur sur la base de la V1.

1. Copie `.env.example` sous le nom `.env` (ou ajoute la ligne à ton `.env` actuel) et remplis `DATABASE_URL_V2`.
2. `npm run db:setup` crée les tables. Ajoute `-- --demo` pour les données fictives, **jamais sur le site en ligne** : leur mot de passe est public.
3. `npm start`.

Sur Vercel, ajoute `DATABASE_URL_V2` dans les variables du projet. Sans elle, la V2 ne démarre pas.

## Limites connues

- Le compteur d'essais de connexion vit dans la mémoire du serveur : il repart de zéro à chaque redémarrage.
- Pas de « mot de passe oublié », ni de suppression de compte depuis le site.
- Pas encore de messagerie, de modération ni d'administration.
