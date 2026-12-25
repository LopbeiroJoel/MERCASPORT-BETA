# MercaSport V2

Le mercato du sport amateur : les joueurs cherchent un club, les clubs publient leurs annonces.
Quatre sports au lancement : football, basket, volley et handball.

## Lancer le site

Il faut **Node.js 22 ou plus** (le programme qui fait tourner du JavaScript hors du navigateur).

```bash
npm install     # télécharge les bibliothèques listées dans package.json
npm run demo    # lance le site avec une base temporaire et des données fictives
```

Ouvre http://localhost:3000. Pas besoin d'installer PostgreSQL.
Les clubs et les annonces de la démo sont inventés ; le bas de page le rappelle.
`Ctrl + C` arrête le site et efface ce que tu as créé.

En démo, aucun e-mail ne part : ils s'affichent dans le terminal. Pour confirmer un nouveau compte
ou tester « mot de passe oublié », copie le lien du terminal dans le navigateur.
Les comptes de démo ci-dessous ont déjà une adresse confirmée.

| Compte de démo | E-mail | Mot de passe |
|---|---|---|
| Joueur, dans une équipe | `thomas@mercasport.example` | `mercasport` |
| Entraîneur de cette équipe | `joel@mercasport.example` | `mercasport` |
| Club de cette équipe | `reveil@mercasport.example` | `mercasport` |
| Club de football | `cerf-volant@mercasport.example` | `mercasport` |
| Club multisport, avec une équipe de basket, de volley et de handball | `ill@mercasport.example` | `mercasport` |
| Club en attente | `trois-ponts@mercasport.example` | `mercasport` |
| Admin | `admin@mercasport.example` | `mercasport` |

## Journal des étapes

Chaque étape et chaque changement a son entrée ici, **la plus récente en haut** : ce qui change, comment l'essayer, où c'est dans le code.
Pour essayer, lance `npm run demo` et connecte-toi avec un compte de démo du tableau ci-dessus.
Ce qu'il reste à faire est dans `A-FAIRE.md`.

### 25 décembre 2026 : l'inscription ne bloque plus une fois en ligne

- **Ce qui change :** rien sur ton ordinateur, où tout marchait déjà. En ligne, choisir un mot de passe aurait répondu « Le serveur a rencontré un problème » : à la fin de l'inscription, après « Mot de passe oublié », et depuis « Profil ». Vercel, l'hébergeur, prépare le serveur sans le dossier `frontend/`, alors que les règles du mot de passe s'y trouvent.
- **Pour essayer :** lance `npm test`. En ligne, après le prochain envoi sur GitHub, fais une inscription complète : cette correction a été essayée sur un ordinateur, avec un serveur préparé de la même façon, mais pas encore chez Vercel.
- **Dans le code :** `frontend/js/password-rules.mjs` est ajouté à la liste `includeFiles` de `vercel.json`, les fichiers que le serveur garde en ligne. Un test de `tests/preview.test.js` échoue si le serveur lit un jour un autre fichier de `frontend/` sans qu'il soit dans cette liste.

### 25 décembre 2026 : l'interrupteur « Me prévenir par e-mail » passe au vert

- **Ce qui change :** sur la page « Profil », l'interrupteur est vert quand il est allumé et gris quand il est éteint. Avant, il restait gris dans les deux cas : seule la place du rond blanc changeait. Le réglage, lui, s'enregistrait déjà bien.
- **Pour essayer :** connecte-toi avec le compte joueur ou le compte club, ouvre « Profil », descends jusqu'à « Alertes par e-mail » et appuie sur l'interrupteur.
- **Dans le code :** `frontend/css/motion.css`. En CSS, la règle écrite avec le plus de précision gagne : celle du gris (`input[type="checkbox"].switch`) l'était plus que celle du vert (`.switch:checked`). Les deux sont maintenant écrites pareil, et un test le vérifie dans `tests/pages.test.js`.

### 25 décembre 2026 : les styles et les pages, plus faciles à lire

- **Ce qui change :** rien à l'écran. C'est la dernière partie de la remise au propre, après le serveur et les scripts. Les fichiers de styles (couleurs, tailles, mise en page) sont rangés par parties, avec un titre pour chacune. Les règles qui tenaient sur une ligne interminable sont écrites sur plusieurs lignes. Celles qui ne servaient plus sont retirées, et celles écrites deux fois ne le sont plus qu'une. Les pages HTML sont alignées. Pour vérifier, un navigateur a de nouveau ouvert toutes les pages et refait tous les gestes : 1 681 écrans comparés, dont 1 268 aussi image par image.
- **Pour essayer :** recharge la page dans ton navigateur : tout est comme avant.
- **Dans le code :** chaque fichier de `frontend/css/` commence par dire ce qu'il contient. En haut de `base.css`, quatre nouvelles variables remplacent des couleurs recopiées : `--bord` (le bord d'un champ), `--chasuble-vide`, `--tonte` (la bande d'herbe foncée du football) et `--ombre`. En haut de `pages.css`, la première partie réunit ce que plusieurs pages partagent (`actions`, `prose`, `facts`, `field-row`).
- **Trouvé en relisant :** deux défauts plus anciens, sans rapport avec cette remise au propre. La couleur de l'interrupteur « Me prévenir par e-mail », et un fichier qui manquerait au serveur une fois en ligne. Ils sont corrigés dans les deux entrées au-dessus.

### 25 décembre 2026 : les scripts des pages, plus faciles à lire

- **Ce qui change :** rien à l'écran. Après le serveur, tous les scripts des pages ont été relus. Les outils recopiés d'une page à l'autre sont écrits une seule fois. Les deux plus longs scripts, le CV et l'espace équipe, sont découpés en fichiers plus courts. Pour vérifier, un navigateur a ouvert toutes les pages et refait les gestes des joueurs, des clubs et de l'admin, avec les anciens scripts et avec les nouveaux : 1 681 écrans comparés, en français et en anglais, sur ordinateur et sur téléphone.
- **Pour essayer :** recharge la page dans ton navigateur : tout marche comme avant.
- **Dans le code :** douze nouveaux fichiers dans `frontend/js/`.
  - Pour toutes les pages : `dom.js` (fabriquer un élément, un bouton, un champ), `forms.js` (envoyer un formulaire, signaler, retirer), `session.js` (la page à ouvrir après la connexion), `storage.js` (ce que le site note dans le navigateur). `ui.js` rassemble les trois premiers : une page y prend tous ses outils.
  - Pour quelques pages : `draft.js` (le message commencé pour une annonce), `secret-link.js` (les liens privés), `sport-tile.js` (la tuile d'un sport), `preview.js` (le bandeau de la prévisualisation Vercel).
  - Sortis de `mon-parcours.js` : `cv-form.js` (le formulaire du CV) et `cv-summary.js` (son aperçu).
  - Sortis de `teams.js` : `team-invitations.js` (l'onglet « Invitations ») et `team-tools.js` (ce que les onglets ont en commun).

### 25 décembre 2026 : le code du serveur, plus facile à lire

- **Ce qui change :** rien à l'écran. Tout le code du serveur a été relu. Ce qui était écrit à plusieurs endroits ne l'est plus qu'à un seul, les longues fonctions sont découpées en petites étapes qui ont un nom, et chaque fichier commence par dire à quoi il sert. Pour vérifier, 1 691 demandes ont été envoyées à l'ancien serveur et au nouveau : réponses et e-mails sont les mêmes.
- **Pour essayer :** lance `npm test`, puis `npm run demo` : tout marche comme avant.
- **Dans le code :** cinq nouveaux fichiers dans `backend/`. `queries.js` : interroger la base (`one`, `all`) et changer ses refus en messages clairs (`explain`). `tokens.js` : les jetons secrets des connexions, des liens et des invitations. `mail-texts.js` : le texte des e-mails, séparé de leur envoi. `onboarding.js` : lire et enregistrer un CV ou un club, séparé des adresses de l'API. `preview-branch.js` : reconnaître la prévisualisation Vercel. La règle « qui voit une annonce » est maintenant écrite une seule fois, dans `open-ads.js` (`VISIBLE_CLUB`).

### 25 décembre 2026 : la page « Mes favoris » porte son nom

- **Ce qui change :** la page ouverte par « Mes favoris » s'appelle maintenant « Mes favoris », aussi dans l'onglet du navigateur. Avant, son titre était « Les offres ». Une recherche lancée depuis cette page porte toujours sur toutes les offres : le titre redevient alors « Les offres », et le lien souligné en haut de page suit.
- **Pour essayer :** connecte-toi avec `thomas@mercasport.example`, appuie sur le cœur d'une annonce, puis clique sur « Mes favoris » en haut de page.
- **Dans le code :** les deux titres sont dans `frontend/offres.html`. `frontend/js/lang.js` choisit le bon avant l'affichage, et `showTitle`, dans `frontend/js/offres.js`, le change quand on passe des favoris aux offres.

### 25 décembre 2026 : les pages du joueur en haut de page

- **Ce qui change :** quand un joueur est connecté, « Mon CV sportif », « Mon espace équipe », « Messagerie privée » et « Mes favoris » sont en haut de chaque page, au même endroit que les pages du club. Un entraîneur a les mêmes liens, car son compte est un compte joueur. Sur téléphone, et sur une tablette tenue debout, ils restent dans les trois traits. Dans une petite fenêtre d'ordinateur, trois liens seulement tiennent sur la ligne : « Mes favoris » reste alors dans les trois traits.
- **Pour essayer :** connecte-toi avec `thomas@mercasport.example`, puis clique sur les quatre liens. Pour remplir « Mes favoris », appuie d'abord sur le cœur d'une annonce.
- **Dans le code :** les liens marqués `bar` dans `siteLinks` (`frontend/js/search.js`), et les styles `header-pages` dans `frontend/css/base.css`.

### 25 décembre 2026 : les pages du club en haut de page

- **Ce qui change :** quand un club est connecté, « Mes annonces », « Mon espace équipe » et « Messagerie privée » sont en haut de chaque page, à droite des onglets des sports. La page ouverte est soulignée en orange. Avant, il fallait passer par les trois traits. Quand on ouvre la recherche, son champ prend la place de ces liens, et la rend quand on le referme. Sur téléphone, et sur une tablette tenue debout, la place manque : ils restent seulement dans les trois traits. Les joueurs ont leurs liens à l'étape d'après, juste au-dessus.
- **Pour essayer :** connecte-toi avec `reveil@mercasport.example`, puis clique sur les trois liens.
- **Dans le code :** dans `siteLinks` (`frontend/js/search.js`), un lien marqué `bar` s'affiche en haut de page, en plus du menu. `drawAccountLinks` le dessine (`frontend/js/layout.js`), et les styles sont dans `frontend/css/base.css` (`header-pages`).

### 25 décembre 2026 : une équipe de basket, de volley et de handball dans la démo

- **Ce qui change :** la démo n'avait qu'une équipe de football. L'Omnisports de l'Ill a maintenant une équipe dans chacun des trois autres sports, avec ses joueurs, un match et une composition déjà partagée. Tous les noms sont inventés. Comme tout club qui a des équipes, il publie seulement dans ses sports : le football ne lui est plus proposé.
- **Pour essayer :** relance `npm run demo` et connecte-toi avec `ill@mercasport.example`. Ouvre « Mon espace équipe », puis « Compositions », et choisis Adam Vertbois comme pivot : Oscar Montclar prend sa place de meneur. Le choix « Équipe » mène au volley et au handball. Pour voir le côté du joueur, connecte-toi avec `basket1@mercasport.example`, `volley1@mercasport.example` ou `handball1@mercasport.example`, et le même mot de passe.
- **Dans le code :** les équipes sont dans `database/demo-teams.sql`, et `tests/preview.test.js` vérifie qu'elles sont prêtes à essayer. Ce fichier remplit une base temporaire : aucune base existante ne change.

### 25 décembre 2026 : échanger deux joueurs au basket, au volley et au handball

- **Ce qui change :** l'échange du football marche aussi dans les trois autres sports. À chaque poste, le club ou l'entraîneur peut choisir n'importe quel joueur de l'équipe, même déjà placé. Un titulaire échange son poste avec celui qu'il remplace. Un remplaçant coché entre, et le joueur qui sort prend sa place parmi les remplaçants. Un joueur qui n'était pas sur la feuille entre aussi, et celui qu'il remplace en sort. Chaque liste montre d'abord les joueurs libres, puis les titulaires et les remplaçants.
- **Pour essayer :** avec les équipes ajoutées à la démo à l'étape d'après, juste au-dessus.
- **Dans le code :** une seule règle pour les quatre sports, dans `frontend/js/placement.js`. Les listes sont dans `frontend/js/lineups.js`. Le détail est dans le [guide des équipes](docs/teams.md).

### 25 décembre 2026 : échanger deux joueurs dans la composition

- **Ce qui change :** au football, le club ou l'entraîneur peut choisir n'importe quel convoqué à chaque poste, même s'il est déjà placé. Les deux joueurs échangent alors leur place : si le milieu passe buteur, le buteur devient milieu. Avant, un joueur déjà placé était grisé. Chaque liste sépare les titulaires et les remplaçants, pour savoir d'avance si le choix fait un échange. Le basket, le volley et le handball ne changent pas.
- **Pour essayer :** connecte-toi avec `reveil@mercasport.example`, ouvre « Mon espace équipe », puis « Convocations et compositions ». Sur le premier match, choisis Eliott Desforges comme buteur : Thomas Lapin prend sa place au milieu.
- **Dans le code :** l'échange est dans `frontend/js/placement.js`, les listes sont dans `frontend/js/lineups.js`.

### 25 décembre 2026 : la réponse du joueur en vert ou en rouge

- **Ce qui change :** quand un joueur convoqué répond, le rectangle de sa réponse se remplit : vert pour « Présent », rouge pour « Absent ». Avant, seules l'écriture et la bordure changeaient, en vert dans les deux cas.
- **Pour essayer :** connecte-toi avec `thomas@mercasport.example`, ouvre « Mon espace équipe », puis « Convocations et compositions », et réponds à la convocation.
- **Dans le code :** `.convocation-answer`, dans `frontend/css/lineups.css`.

### 25 décembre 2026 : la convocation d'un match de football

- **Ce qui change :** au football, l'onglet « Compositions » devient « Convocations et compositions ». Le club ou l'entraîneur coche les joueurs, donne l'heure et le lieu de rendez-vous, ajoute un message s'il veut, puis envoie. Chaque joueur convoqué reçoit un e-mail, sauf s'il a coupé ses alertes, et répond « Présent » ou « Absent ». Le club voit les réponses à côté des noms. Il choisit ensuite les titulaires parmi les convoqués : les autres sont remplaçants. Le basket, le volley et le handball gardent l'écran d'avant.
- **Bon à savoir :** changer le rendez-vous ou le message prévient tous les convoqués, ajouter un joueur ne prévient que lui. Un joueur retiré ne reçoit pas d'e-mail : le site rappelle son nom au club, qui doit le prévenir.
- **Pour essayer :** connecte-toi avec `reveil@mercasport.example`, ouvre « Mon espace équipe », puis « Convocations et compositions ». Choisis le deuxième match, coche des joueurs dont Thomas Lapin, donne une heure et un lieu, puis envoie : l'e-mail s'affiche dans le terminal. Connecte-toi ensuite avec `thomas@mercasport.example` pour répondre. Le premier match a déjà sa convocation et sa composition, avec un titulaire absent.
- **Dans le code :** les règles sont dans `backend/convocations.js`, les adresses dans `backend/routes/convocations.js`, les deux écrans dans `frontend/js/convocations.js`, et la composition dans `frontend/js/lineups.js`. L'e-mail est dans `backend/mail.js`. Le détail est dans le [guide des équipes](docs/teams.md).
- **Si tu as déjà une base de données :** il lui manque la migration 020, voir « Avec une vraie base PostgreSQL », plus bas. Sans elle, le calendrier et les compositions des équipes ne marchent plus.

### 25 décembre 2026 : « Se déconnecter » à côté de « Profil »

- **Ce qui change :** une fois connecté, on peut se déconnecter en haut de page, à côté de « Profil ». Le lien reste aussi dans les trois traits. Sur téléphone, il est seulement là : les deux boutons ne tiennent pas côte à côte.
- **Pour essayer :** connecte-toi, puis clique sur « Se déconnecter » en haut à droite : tu reviens à la page d'entrée.
- **Dans le code :** `logoutButton` dans `drawAccountLinks`, dans `frontend/js/layout.js`.

### 25 décembre 2026 : un drapeau pour changer de langue

- **Ce qui change :** en haut de page, un drapeau remplace « English » et « Français ». Il montre la langue proposée : le drapeau britannique quand le site est en français, le drapeau français quand il est en anglais.
- **Pour essayer :** clique sur le drapeau, puis clique encore pour revenir. Le nom de la langue s'affiche au survol.
- **Dans le code :** `languageButton` dans `frontend/js/layout.js`, et deux dessins, `drapeau-fr.svg` et `drapeau-en.svg`, dans `frontend/img`. Ce ne sont pas des emojis : `docs/style.md` les évite, et Windows n'affiche pas les emojis de drapeaux.

### 25 décembre 2026 : « Accueil » en premier dans le menu

- **Ce qui change :** dans les trois traits, « Accueil » est le premier lien sous les sports, avec ou sans compte. Avant, il venait après « Inscription », ou après les liens du compte.
- **Pour essayer :** ouvre les trois traits, connecté ou non.
- **Dans le code :** l'ordre des lignes de `siteLinks`, dans `frontend/js/search.js`, est l'ordre du menu.

### 25 décembre 2026 : le menu s'affiche aussi sans être connecté

- **Ce qui change :** sans compte, on voit maintenant tout le haut de page : les trois traits, les onglets des sports, la recherche, « Poster une offre », « Voir les offres », « Inscription » et « Connexion ». Avant, il ne restait que le logo et le choix de langue. « Inscription » est aussi dans les trois traits : sur téléphone, les deux boutons ne tiennent pas côte à côte.
- **Ce qui ne change pas :** les pages restent fermées sans compte. Un clic sur « Basket » mène à la page d'entrée, qui l'explique, puis au basket une fois connecté.
- **Pour essayer :** déconnecte-toi, ouvre les trois traits et choisis « Basket ».
- **Dans le code :** `drawHeader`, `drawTabs` et `drawAccountLinks` dans `frontend/js/layout.js`. Le serveur ne donne pas la liste des sports sans compte : le menu d'un visiteur utilise `FIXED_SPORTS`, dans `frontend/js/search.js`. Le dessin de la chasuble (`.bib`) est passé dans `frontend/css/base.css`, car il manquait dans le menu de « Qui sommes-nous ? ». La base ne change pas.

### 25 décembre 2026 : une raison obligatoire avant chaque retrait

- **Ce qui change :** pour retirer une annonce ou effacer la présentation d'un club, l'admin écrit pourquoi (500 caractères au plus). Le club lit cette raison dans l'e-mail. Ce champ remplace la fenêtre de confirmation. Rétablir une annonce ne demande rien.
- **Pour essayer :** compte admin, « Administration ». Déplie « Retirer l'annonce » et confirme sans rien écrire : le site refuse. Écris une raison, puis confirme : elle est dans l'e-mail, affiché dans le terminal.
- **Dans le code :** `reasonTool` et `removalTool` dans `frontend/js/forms.js`, partagés par le panel, la page d'une annonce et « Refuser le club » ; `readReason` dans `backend/routes/admin.js`. La base ne change pas.

### 25 décembre 2026 : le club est prévenu, et l'admin lit l'ancien texte

- **Ce qui change :** quand un admin retire une annonce ou efface la présentation d'un club, le club reçoit un e-mail, même s'il a coupé ses alertes. Dans « Administration », chaque signalement montre le texte tel qu'il était quand on l'a signalé, même si le club l'a changé depuis.
- **Pour essayer :** compte admin, « Administration ». L'annonce de l'Olympique des Moulins a changé depuis son signalement : l'ancien texte est affiché dessous, et le titre mène au nouveau. Retire ensuite l'annonce : l'e-mail s'affiche dans le terminal.
- **Dans le code :** le texte signalé est copié par `saveReport` (`backend/reports.js`) dans `reports.reported_title` et `reports.reported_text` ; les e-mails `adRemoved` et `descriptionErased` sont dans `backend/mail-texts.js`, et l'option `always` dans `backend/alerts.js`.
- **Si tu as déjà une base de données :** il lui manque la migration 019, voir « Avec une vraie base PostgreSQL », plus bas. Sans elle, signaler ne marche plus.

### 25 décembre 2026 : une page par club, et « Signaler ce club »

- **Ce qui change :** chaque club validé a sa page : son nom, sa ville, sa présentation, ses sports et ses annonces ouvertes. La présentation était déjà dans le profil, mais personne ne la voyait. On ouvre cette page depuis le nom du club, sur une annonce ou dans « Mes candidatures ». Un club voit la sienne avec « Voir ma page », dans « Mes annonces ». En bas de la page, « Signaler ce club » prévient l'admin, qui peut effacer la présentation, bloquer le compte ou classer le signalement.
- **Pour essayer :** compte joueur, « Voir les offres », cherche « Ill », ouvre une annonce, puis le nom du club. Ensuite, compte admin, « Administration » : le FC Coquelicot est signalé. Et compte « Club de football », « Mes annonces », « Voir ma page ».
- **Dans le code :** `frontend/fiche-club.html` et `frontend/js/fiche-club.js` ; `GET /clubs/:id` et `POST /clubs/:id/reports` dans `backend/routes/clubs.js` ; ce que les signalements d'annonces et de clubs ont en commun dans `backend/reports.js` et `reportTool` (`frontend/js/forms.js`). Les règles sont dans « La page d'un club ».
- **Si tu as déjà une base de données :** il lui manque la migration 018, voir « Avec une vraie base PostgreSQL », plus bas. Sans elle, signaler une annonce ne marche plus.

### 24 décembre 2026 : « CV sportif » n'est plus collé à « Accepter »

- **Ce qui change :** dans l'espace club, le lien « CV sportif » d'un joueur est séparé des boutons « Accepter » et « Refuser », et plus haut sur téléphone. On risquait d'appuyer sur le mauvais.
- **Pour essayer :** compte « Club de football », « Mes annonces », « Voir la candidature », sur un téléphone ou une fenêtre étroite.
- **Dans le code :** `.applicants` dans `frontend/css/pages.css`.

### 24 décembre 2026 : les équipes de Joel rejoignent `v2`

- **Ce qui change :** chaque équipe a son espace : l'effectif, les invitations, un calendrier, les compositions, les résultats et une discussion de groupe. S'ajoutent une messagerie privée, une recherche sur tout le site et la page « Qui sommes-nous ? ». Le menu reste celui de `v2`, avec ces pages dedans. La recherche est une loupe au bout des onglets des sports sur ordinateur, et un champ en haut du menu sur téléphone.
- **Toujours fermé sans compte :** toutes ces pages demandent d'être connecté, sauf « Qui sommes-nous ? ». Un lien d'invitation ouvert sans compte mène à l'inscription, puis à l'onglet « Invitations ».
- **Pour essayer :** compte « Entraîneur », les trois traits, « Mon espace équipe ». Puis compte joueur, « Messagerie privée ». Et la loupe : tape « compo ».
- **Dans le code :** le [guide des équipes](docs/teams.md), le [guide du calendrier](docs/calendar.md) et le [vocabulaire](GLOSSARY.md). Le bouton orange, le menu et la recherche lisent la même liste de liens, dans `frontend/js/search.js`.
- **Si tu as déjà une base de données :** Joel et Thomas avaient chacun une migration 012 et une 013. Celles de Joel gardent leur numéro (012 à 015). Celles de Thomas s'appellent maintenant 016 et 017. Suis « Avec une vraie base PostgreSQL », plus bas. La base de l'aperçu en ligne est à mettre à jour aussi : voir « Prévisualisation Vercel ».

### 24 décembre 2026 : retirer sa candidature

- **Ce qui change :** un joueur retire une candidature depuis « Mes candidatures ». Le club ne la voit plus : elle est effacée, avec la discussion s'il y en avait une. Si le club l'avait acceptée, il reçoit un e-mail. Après un refus, on ne peut plus la retirer. Le joueur peut postuler de nouveau tant que l'annonce est ouverte, et son message l'attend dans le formulaire.
- **Pour essayer :** compte joueur, « Mes candidatures », puis « Retirer ma candidature » sous « On cherche un buteur en D4 ». Compte « Club de football », « Mes annonces » : la candidature n'y est plus. Retire ensuite la candidature acceptée, et lis dans le terminal l'e-mail que le club aurait reçu.
- **Dans le code :** `DELETE /applications/:id` dans `backend/routes/applications.js` ; le lien et sa confirmation dans `frontend/js/candidatures.js` ; l'e-mail `applicationWithdrawn` dans `backend/mail-texts.js`. Les règles sont dans « Retirer sa candidature ».
- **Si tu as déjà une base de données :** rien à faire, elle ne change pas.

### 24 décembre 2026 : les sports dans le menu de gauche

- **Ce qui change :** le menu déroulant (les trois traits, en haut à gauche) commence par un lien par sport, avec la couleur de son terrain et sa chasuble. Les onglets sous le menu restent.
- **Pour essayer :** connecte-toi, ouvre les trois traits et choisis « Basket ».
- **Dans le code :** `drawTabs`, dans `frontend/js/layout.js`, remplit les onglets et le menu avec la même liste ; les styles sont dans `frontend/css/base.css` (`menu-sports`, `sport-mark`).

### 24 décembre 2026 : une page d'entrée, et le site fermé sans compte

- **Ce qui change :** en arrivant sur le site, on voit une page d'entrée avec deux boutons, « Créer un compte » et « Se connecter ». Tout le reste demande d'être connecté : les offres, les terrains, le menu. Avant, un visiteur voyait encore les terrains et le nombre d'offres. Un lien vers une annonce mène à la page d'entrée, puis à l'annonce une fois connecté.
- **Pour essayer :** déconnecte-toi, ou ouvre une fenêtre privée. Essaie d'ouvrir http://localhost:3000/offres.html, puis connecte-toi : tu arrives sur les offres.
- **Dans le code :** la page d'entrée est la première partie de `frontend/index.html` ; `closePage` dans `frontend/js/layout.js` ferme les autres pages ; `GET /sports` demande maintenant un compte. `frontend/js/wall.js` (le bloc « Crée ton compte ») n'existe plus. Les règles sont dans « Le site est fermé aux visiteurs ».
- **Pour les tests :** `npm test` lance tous les fichiers du dossier `tests`, sans liste à tenir à jour.

### 24 décembre 2026 : modifier une annonce

- **Ce qui change :** un club corrige une annonce déjà publiée (équipe, poste, division, pied fort, titre, description) sans la fermer. L'annonce affiche alors « Modifiée ». Les joueurs qui avaient déjà postulé le voient dans « Mes candidatures », et un admin le voit sur un signalement. Sur téléphone, les liens sous chaque annonce du club sont plus grands. Dans le formulaire, le nom des divisions n'est plus coupé.
- **Pour essayer :** compte « Club de football », « Mes annonces » dans le menu, puis « Modifier l'annonce » sous « On cherche un buteur en D4 ». Ensuite, compte joueur, « Mes candidatures ».
- **Dans le code :** le même formulaire sert à publier et à modifier (`frontend/publier.html`, `frontend/js/publier.js`) ; `PUT /ads/:id` dans `backend/routes/ads.js` ; la date dans `ads.edited_at` (`database/v2/017_ad_edits.sql`). Les règles sont dans « Modifier une annonce ».
- **Si tu as déjà une base de données :** il lui manque la migration 017, voir « Avec une vraie base PostgreSQL », plus bas.

### 24 décembre 2026 : équipe féminine, masculine ou mixte

- **Ce qui change :** un club dit pour quelle équipe il recrute quand il publie, c'est obligatoire. Les listes, le détail d'une annonce et la bulle du terrain l'affichent, et la page des offres a un filtre « Équipe ». Les filtres sont maintenant sur deux lignes sur ordinateur.
- **Pour essayer :** compte joueur, « Voir les offres », filtre « Équipe » sur « Féminine ». Puis compte « Club de football », « Poster une offre ».
- **Dans le code :** la colonne `ads.team_kind` (`database/v2/016_team_kind.sql`), qui vaut `women`, `men` ou `mixed` ; la règle et le filtre `team` dans `backend/routes/ads.js` ; les mots affichés dans `frontend/js/ui.js` (`TEAMS` et `teamLevel`).
- **Si tu as déjà une base de données :** il lui manque la migration 016, voir « Avec une vraie base PostgreSQL », plus bas. Les annonces déjà publiées restent sans réponse : le site n'affiche rien, et elles n'apparaissent dans aucun des trois filtres, jusqu'à ce que le club les modifie.

### 24 décembre 2026 : postuler avec son CV

- **Ce qui change :** sur une annonce, le joueur voit « Ce que le club recevra », et son message est déjà commencé avec son prénom, sa ville, son poste et ses jours. Il peut l'envoyer tel quel. « Modifier mon CV » le ramène ensuite sur l'annonce, sans perdre son message.
- **Pour essayer :** compte joueur, « Voir les offres », cherche « piston » et ouvre l'annonce de l'US Cerf-Volant. Puis compte « Club de football », « Mes annonces » dans le menu, pour lire la candidature.
- **Dans le code :** `frontend/js/offre.js` (le formulaire), `frontend/js/cv.js` (le CV, affiché pareil au joueur et au club). Plus de détails dans « Postuler avec son CV ».

### 24 décembre 2026 : le travail de Joel rejoint `v2`

- **Ce qui change :** un nouveau menu, un chat entre le joueur et le club après une candidature acceptée, et l'envoi du lien d'inscription par Gmail (prêt, pas activé). Le club ne reçoit plus l'e-mail ni le téléphone du joueur. La limite de 20 annonces ouvertes compte maintenant pour chaque sport d'un club.
- **Pour essayer :** compte joueur, « Mes candidatures », bouton « Discuter » sur la candidature acceptée.
- **Dans le code :** `frontend/js/messages.js`, `backend/routes/messages.js`, `backend/gmail.js`, et les fichiers SQL `010_messages.sql` et `011_ads_limits.sql` de `database/v2/`.
- **Si tu as déjà une base de données :** suis « Avec une vraie base PostgreSQL », plus bas.

### 22 décembre 2026 : l'inscription en trois passes

- **Ce qui change :** on donne son e-mail, on ouvre le lien reçu (valable 30 minutes), on choisit son mot de passe, puis on remplit son CV ou la fiche du club. Un ballon avance sur un terrain à chaque étape. Joel a fait le parcours et les CV par sport, puis Thomas a demandé le nouveau design.
- **Pour essayer :** sans être connecté, « Créer un compte ». Le lien s'affiche dans le terminal.
- **Dans le code :** `frontend/inscription.html`, `frontend/verifier-email.html`, `frontend/mon-parcours.html`, `frontend/js/passe.js` (le terrain et le ballon).

### 22 décembre 2026 : de la V2 à l'étape 7

| Étape | Ce qui a changé | Pour essayer |
|---|---|---|
| Étape 7, premier point | il faut un compte pour voir les annonces | depuis le 24 décembre, tout le site demande un compte (voir plus haut) |
| Étape 6 : sécurité et volume | essais limités, annonces fermées après 60 jours, offres par pages de 20 | tape 11 fois un mauvais mot de passe |
| Formulaires | un e-mail ou un mot de passe ne passe plus jamais dans l'adresse de la page | connecte-toi et regarde l'adresse |
| Accueil | 10 corrections après une relecture : chargement, pannes, clavier, recherche par ville | `npm run demo:lent` : le même site, avec un serveur ralenti |
| Transitions et favoris | 10 transitions, un cœur pour garder une annonce | le cœur d'une annonce, puis « Mes favoris » dans le menu |
| Logo | le M en points lumineux | l'onglet du navigateur |
| Étape 5 : alertes | un e-mail au club pour une candidature, au joueur pour une réponse | réponds à une candidature, puis regarde le terminal |
| Étape 4 : données personnelles | pages légales, télécharger ses données, supprimer son compte, joueurs dès 18 ans | « Profil », en bas de la page |
| Étape 3 : vérifier les clubs | un admin valide les clubs, lit les signalements, retire une annonce, bloque un compte | compte admin, « Administration » |
| Anglais | tout le site en deux langues | le drapeau, en haut de page |
| Étape 2 : e-mails et compte | confirmer son adresse, mot de passe oublié, changer d'e-mail ou de mot de passe | « Mot de passe oublié » : le lien est dans le terminal |
| Étape 1 | plus de mentions de l'école, des clubs inventés dans la démo | le bas de page |
| Multisport | football, basket, volley, handball, avec un terrain par sport | les onglets du haut |
| V2 | le site repris de zéro, avec les chasubles sur le terrain | l'onglet « Football » |

Le détail de cette journée, écrit pour Joel, est dans `docs/corrections-accueil.md`.

## Le trajet d'une demande

1. Tu es connecté et tu ouvres `offres.html`. Le navigateur lit `frontend/js/offres.js`.
2. Ce script appelle `api("GET", "/ads")` : c'est un `fetch()`, une demande envoyée au serveur.
3. `backend/app.js` reçoit la demande et la confie à `backend/routes/ads.js`.
4. Cette route interroge la base avec du SQL et reçoit des lignes.
5. Elle les renvoie en **JSON** (du texte qui décrit des données).
6. `offres.js` crée une ligne à l'écran pour chaque annonce.

## Où se trouve quoi

| Je cherche | Fichier |
|---|---|
| Les comptes, clubs, CV et espaces d’équipe | `database/v2/001_schema.sql` à `020_convocations.sql` |
| Les rôles, les invitations et les discussions | [Guide des équipes](docs/teams.md) |
| L'espace équipe, onglet par onglet | `frontend/js/teams.js` (la page et l'effectif), `team-invitations.js`, `calendar.js`, `lineups.js`, `messages.js` ; ce qu'ils ont en commun est dans `team-tools.js` |
| Les rencontres, les réponses, les imports et les résultats | [Guide du calendrier](docs/calendar.md) |
| La convocation d'un match de football | `backend/convocations.js`, `backend/routes/convocations.js`, `frontend/js/convocations.js`, règles dans le [guide des équipes](docs/teams.md) |
| La composition d'un match | `backend/lineups.js`, `backend/routes/lineups.js`, `frontend/js/lineups.js`, `frontend/js/placement.js` (l'échange de deux joueurs) |
| Le vocabulaire du site (mandat, staff, composition...) | [GLOSSARY.md](GLOSSARY.md) |
| Le catalogue affiché, les sessions et les annonces du site | `database/schema.sql` |
| L'inscription et le CV | `backend/routes/registration.js`, `backend/routes/onboarding.js`, `backend/onboarding.js` (l'enregistrement), `backend/onboarding-validation.js` (les règles des champs), `frontend/mon-parcours.html`, `frontend/js/cv-form.js` (le formulaire), `frontend/js/cv-summary.js` (l'aperçu) |
| Ce que le club voit d'un joueur (montré aussi au joueur avant d'envoyer) | `applicantLine` et `sportCV` dans `frontend/js/cv.js` |
| Le terrain et le ballon des pages d'inscription | `frontend/js/passe.js`, `frontend/css/inscription.css`, règles dans `docs/style.md` |
| Les données fictives, 3 requêtes d'exemple | `database/seed.sql`, `database/demo-teams.sql` (les équipes), `database/queries.sql` |
| L'assemblage du serveur | `backend/app.js` |
| Les aides pour interroger la base et expliquer ses refus | `backend/queries.js` |
| Les mots de passe, la connexion et les liens envoyés par e-mail | `backend/auth.js`, `backend/tokens.js` (les jetons secrets) |
| Le texte des e-mails | `backend/mail-texts.js` |
| L'envoi des e-mails | `backend/mail.js` |
| Les limites (essais de connexion, inscriptions, candidatures...) | `backend/limits.js` |
| Les en-têtes de sécurité | `backend/headers.js`, et la même liste dans `vercel.json` |
| Publier ou modifier une annonce (un seul formulaire) | `frontend/publier.html`, `frontend/js/publier.js`, `backend/routes/ads.js` |
| Équipe féminine, masculine ou mixte | `ads.team_kind` dans `database/v2/016_team_kind.sql`, affichée par `teamLevel` dans `frontend/js/ui.js` |
| La page d'un club | `frontend/fiche-club.html`, `frontend/js/fiche-club.js`, `backend/routes/clubs.js` (à ne pas confondre avec `club.html`, « Mes annonces ») |
| Les signalements d'annonces et de clubs | `backend/reports.js`, `reportTool` dans `frontend/js/forms.js`, `database/v2/018_club_reports.sql` et `019_reported_text.sql` |
| La durée d'une annonce (60 jours), et qui la voit | `backend/open-ads.js`, et `ads.open_until` dans `database/v2/011_ads_limits.sql` |
| Télécharger ses données, supprimer un compte, les comptes inactifs | `backend/privacy.js` |
| L'adresse de contact (écrite à un seul endroit) | `backend/mail.js` |
| Les transitions, et les favoris gardés dans le navigateur | `frontend/js/motion.js`, `frontend/js/favoris.js`, `frontend/css/motion.css`, règles dans `docs/style.md` |
| Le logo (menu et bas de page, onglet du navigateur, écran d'accueil d'un téléphone) | `frontend/img/logo.svg`, `favicon.svg`, `icone-telephone.png` |
| Les pages légales | `frontend/confidentialite.html`, `frontend/mentions-legales.html` |
| La vérification des champs | `backend/validate.js` |
| Les adresses de l'API | `backend/routes/` |
| La prévisualisation Vercel, avec ses données fictives | `backend/preview.js`, `backend/preview-branch.js`, `frontend/js/preview.js` (son bandeau) |
| L'espace admin | `frontend/admin.html`, `frontend/js/admin.js`, `backend/routes/admin.js` |
| Le menu et le pied de page | `frontend/js/layout.js` |
| Les outils des pages (un bouton, un champ, un formulaire, une ligne d'annonce) | `frontend/js/ui.js`, qui rassemble aussi `dom.js`, `forms.js` et `session.js` |
| Ce que le site note dans le navigateur | `frontend/js/storage.js` ; le message commencé pour une annonce est dans `frontend/js/draft.js` |
| Les liens privés : adresse e-mail, mot de passe, invitation dans une équipe | `frontend/js/secret-link.js` |
| Les liens du haut de page et du menu, et la recherche sur tout le site | `frontend/js/search.js` (la liste), `frontend/js/search-box.js` (le champ) |
| La traduction en anglais | `frontend/js/en.js` (les textes), `frontend/js/i18n.js` (le mécanisme) |
| Le dessin des terrains et la place des postes | `frontend/js/courts.js`, et `frontend/js/sport-tile.js` pour les tuiles des sports |
| Les couleurs du site et de chaque sport, la police, les boutons, les champs, le haut et le bas de page | `frontend/css/base.css` |
| Les styles d'une page | `frontend/css/pages.css` (l'accueil, les terrains, les listes et la plupart des pages). Quelques-unes ont leur fichier : `inscription.css`, `parcours.css` (le CV), `teams.css` et `lineups.css` (l'espace équipe), `messages.css`, `a-propos.css` |
| La page d'entrée, pour une personne sans compte | la première partie de `frontend/index.html`, `frontend/js/accueil.js` |
| La fermeture du site aux visiteurs | `closePage` dans `frontend/js/layout.js`, `requireLogin` dans `backend/auth.js` |
| Une page | `frontend/<page>.html` et `frontend/js/<page>.js` (`accueil.js` pour `index.html`) |

## Prévisualisation Vercel

Vercel publie les pages de `public/` et transmet les requêtes de l’API à `api/mercasport.js`. Le serveur y est préparé sans le dossier `frontend/` (`excludeFiles`, dans `vercel.json`). S'il a besoin d'un fichier de ce dossier, comme `password-rules.mjs` pour les mots de passe, il faut le nommer dans `includeFiles` : `npm test` le vérifie. Le lien de partage de la branche `codex/integration-mercasport-v2` suit ses déploiements réussis. Garder le lien complet hors du dépôt. Toute personne qui le possède peut ouvrir l’aperçu.

Sur cette branche et dans l’environnement Preview uniquement, le serveur lit le secret `MERCASPORT_PREVIEW_DATABASE_URL`. Celui-ci vise la base Neon isolée `mercasport_chat_test` du projet `MercaSport-v2-chat-test`. Deux instances Vercel retrouvent les mêmes messages. Les données persistent après un déploiement, qui demande de se reconnecter. Les comptes sont partagés. Utiliser uniquement des données fictives. Les e-mails, la création de comptes, les modifications de profil et l’export personnel sont désactivés sur cette démo partagée.

Le compte de service `mercasport_chat_app` reçoit les droits de [preview-access.sql](database/preview-access.sql) après installation du schéma et des deux jeux de données fictives. Ce script est réservé au projet de test et n’est jamais lancé par le serveur. La connexion passe par le pool Neon avec vérification du certificat TLS. Le serveur refuse une cible différente ou la présence du secret en dehors de cette prévisualisation. En l’absence du secret, le mode de démonstration local en mémoire reste disponible. Le champ `previewPersistent` de `GET /site` permet de distinguer les deux modes.

**Avant d'y publier cette version, la base `mercasport_chat_test` est à mettre à jour.** Elle s'arrête à la migration 015 : sans la suite, la page des offres répond par une erreur. Deux étapes, avec le propriétaire de la base :

1. `npm run db:setup -- --after-015`, avec l'adresse de cette base dans `DATABASE_URL_V2` le temps de la commande ;
2. relancer [preview-access.sql](database/preview-access.sql), qui ajoute les droits pour modifier une annonce, retirer une candidature, signaler un club et convoquer les joueurs d'un match.

Le navigateur conserve le rôle choisi entre les instances du même déploiement pendant huit heures au maximum. Chaque compilation de l’aperçu renouvelle la clé de signature côté serveur. Les déploiements de production et les autres branches utilisent toujours PostgreSQL et les sessions habituelles.

## Les tables

```
users ─── sessions
  ├────── tokens   (les liens envoyés par e-mail)
  ├────── players ─── applications ─── ads
  └────── clubs ────────────────────────┴── reports   (les signalements d'annonces et de clubs)

sports ──┬── positions   (utilisés par players et ads)
         └── divisions   (utilisées par ads)

applications ─── mercasport_v2.conversations ─── mercasport_v2.messages

mercasport_v2.teams ─── team_events ──┬── event_attendance   (les réponses « Présent » ou « Absent »)
                                      ├── convocations ─── convocation_players
                                      └── lineups ─── lineup_entries   (les compositions)

mercasport_v2.registration_limits (compteurs d’essais temporaires)
```

Les vues modifiables `public.users` et `public.clubs` utilisent les identifiants de
`mercasport_v2.accounts` et `mercasport_v2.clubs`. Les fiches, sessions, annonces et candidatures
du site utilisent ces mêmes identifiants. Le site conserve ses tables d'annonces et de candidatures
dans `public`. Il ne recopie pas les annonces de test du schéma V2.

### De l'adresse e-mail au CV

1. L'adresse et l'empreinte du jeton restent en attente **30 minutes**. Chaque nouvel envoi remplace le précédent.
2. Ouvrir le lien valide l'adresse sans consommer le jeton. L'enregistrement du mot de passe et du rôle
   crée le compte et sa session dans une transaction. En cas d'échec, le lien reste utilisable jusqu'à l'échéance.
   Les nouveaux mots de passe comptent de 10 à 200 caractères, dont au moins une majuscule, une minuscule,
   un chiffre et un signe de ponctuation ou un symbole. Les espaces sont autorisés. Les anciens mots de passe
   restent utilisables. Le site et l’API partagent la règle de `frontend/js/password-rules.mjs`.
3. La personne peut reprendre son profil à la connexion. Le joueur choisit un poste principal par sport.
   Ce poste détermine les statistiques proposées. Il peut aussi cocher tous les autres postes du sport.
   Le CV, l’export et les candidatures conservent les postes supplémentaires dans l’ordre choisi.
   Son identité est commune à ses CV. Sa présentation, ses disponibilités et ses saisons sont propres à chaque sport.
   Il peut préciser les jours de la semaine où il est disponible, sélectionner plusieurs motivations et ajouter
   des distinctions à son palmarès, même sans saison. Pour chaque distinction, l’année et le club sont facultatifs.
   Il peut ajouter jusqu'à quinze passages en club par sport. Une statistique inconnue reste distincte d'un zéro.
4. Le club qui reçoit une candidature consulte le CV à jour du sport de l'offre. Aucun fichier PDF n'est nécessaire.

Le changement d'adresse (24 h) et la récupération du mot de passe (1 h) gardent leurs propres liens dans `tokens`.
Les sessions sont communes à tous les parcours. La commande `npm run accounts:cleanup` purge aussi les demandes
expirées et les compteurs d'envoi.

Trois « vues » (des requêtes enregistrées, qu'on lit comme des tables) protègent les pages :
`visible_clubs` ne contient que les clubs validés et non bloqués, et `visible_applications` que les candidatures
de joueurs non bloqués. Pour afficher une annonce, utiliser `visible_club_sports` avec l’identifiant du club et le sport de l’annonce.

## Le site est fermé aux visiteurs

**Il faut un compte pour tout.** Sans être connecté, on ouvre seulement la page d'entrée (`index.html`), l'inscription, la connexion,
le mot de passe oublié, « Qui sommes-nous ? » et les pages légales. Le menu et les onglets des sports s'affichent quand même :
leurs liens vers une page fermée mènent à la page d'entrée.

- **Une page est fermée d'office.** Pour l'ouvrir à tous, il faut écrire `<html lang="fr" class="open">` dans son HTML. `tests/pages.test.js` garde la liste des pages ouvertes : en ajouter une par erreur fait échouer `npm test`.
- **Ouvrir une page fermée** mène à la page d'entrée, ou directement à la connexion si on s'est déjà connecté dans ce navigateur. Ensuite, on arrive sur la page qu'on voulait, avec les mêmes filtres (`?retour=` dans l'adresse) et le même onglet de l'espace équipe. C'est `closePage`, dans `frontend/js/layout.js`.
- **Un lien d'invitation dans une équipe** contient un secret après le `#`. `frontend/js/secret-link.js` le garde dans l'onglet, 15 minutes au plus, le temps de se connecter. Il n'est jamais recopié dans l'adresse de retour.
- **Le serveur refuse aussi** (`requireLogin` et `requireRole`, dans `backend/auth.js`) : cacher une page ne suffirait pas, car on peut interroger l'API sans passer par le site. Un test essaie toutes les adresses de l'API sans compte.
- **Pas de page qui clignote.** Le navigateur note qu'on est connecté (`compte`, dans son stockage local). `js/lang.js` le lit avant l'affichage, pour montrer tout de suite la bonne version de l'accueil. Ce n'est qu'un pari : la réponse du serveur décide. Ce fichier choisit aussi le titre de `offres.html` : « Les offres », ou « Mes favoris » avec `?favoris=1`.

À savoir : les moteurs de recherche ne voient que la page d'entrée, et un lien partagé mène d'abord à elle.

## La page d'un club

`fiche-club.html?id=12` montre un club aux personnes connectées. Sans numéro, un club voit sa propre page.

| Qui regarde | Ce qu'il voit |
|---|---|
| un joueur, un autre club | la page, si le club est validé et pas bloqué ; sinon, « Ce club n'existe pas » |
| le club lui-même | sa page, même avant d'être validé, avec un lien pour écrire sa présentation |
| un admin | toutes les pages, avec une phrase si elle est invisible pour les autres |

- **Les sports** sont ceux où le club a une équipe inscrite ou une annonce ouverte, et seulement les sports validés.
- **Jamais sur cette page :** le nom et le rôle du responsable, et le site du club. Le profil promet qu'ils ne sont pas publiés, et un test vérifie la liste exacte de ce que le serveur envoie.
- **Changer sa présentation** ne redemande pas de vérification, contrairement au nom et au site. C'est pour cela qu'on peut signaler un club.

**Signaler un club.** Les motifs et la limite sont les mêmes que pour une annonce (10 par 24 heures, les deux ensemble).
Une personne signale un club une seule fois tant que l'admin n'a pas répondu, puis elle peut recommencer : un club reste des années sur le site.
Dans son espace, l'admin lit la présentation signalée, celle d'aujourd'hui si elle a changé, et choisit :

- **Effacer la présentation** : le club reste en ligne, il reçoit un e-mail avec la raison écrite par l'admin, et le signalement reste à traiter. Si le club a changé son texte entre-temps, le serveur refuse : l'admin n'efface que ce qu'il a lu.
- **Bloquer le compte** : la page et les annonces disparaissent.
- **Classer** : il n'y avait rien à signaler, ou c'est réglé.

## Postuler avec son CV

Sur la page d'une annonce, un joueur voit « Ce que le club recevra » : c'est son CV dans ce sport, affiché par les mêmes fonctions que
l'espace club (`frontend/js/cv.js`). Le message est déjà commencé avec son prénom, sa ville, son poste et ses jours disponibles.
Il peut l'envoyer tel quel ou le changer. « Modifier mon CV » le ramène ensuite sur l'annonce, avec le message qu'il avait commencé :
ce message reste dans son navigateur (`sessionStorage`) jusqu'à la fermeture de l'onglet.

## Retirer sa candidature

Dans « Mes candidatures », un joueur retire une candidature. Elle est effacée de la base, et la discussion avec elle :
le club ne garde ni le message, ni le CV, ni les échanges.

| La candidature est | Ce qui se passe |
|---|---|
| en attente | elle disparaît, et aucun e-mail ne part |
| acceptée | elle disparaît, la discussion aussi, et le club est prévenu par e-mail s'il a gardé ses alertes |
| refusée | elle reste : sinon, il suffirait de la retirer et de postuler de nouveau pour insister |

- **Postuler de nouveau** est possible tant que l'annonce est ouverte. Le message retiré revient dans le formulaire, jusqu'à la fermeture de l'onglet. Cette nouvelle candidature compte dans les 20 par 24 heures.
- **La boîte du club ne se remplit pas** : sur une même annonce, un même joueur ne déclenche que deux e-mails « nouvelle candidature » en 24 heures.
- **Un club qui répond trop tard**, sur une page restée ouverte, lit que le joueur a peut-être retiré sa candidature, et sa liste se met à jour.

## Discuter après acceptation

Depuis « Mes candidatures » côté joueur et « Mes annonces » côté club, le bouton de discussion ouvre un fil privé lié à la candidature acceptée. L’adresse e-mail de l’autre personne reste confidentielle. Une clôture ou une expiration ordinaire conserve le fil. L’accès est suspendu si la réponse change, si l’annonce est retirée par la modération, si un compte est bloqué ou si le club perd ses droits sur ce sport. Le fil est effacé si le joueur retire sa candidature, ou si l’un des deux comptes est supprimé.

La lecture renvoie jusqu’à 50 messages par page, par ordre chronologique. Les paramètres `before` et `after` utilisent l’identifiant d’un message et s’excluent mutuellement. Un envoi contient un champ `body` de 1 à 2 000 caractères.

## La durée et le nombre des annonces

- **60 jours** : une annonce a une date de fin, `ads.open_until`. Passé cette date, elle disparaît des offres et n'accepte
  plus de candidature. Il n'y a pas de tâche programmée : chaque requête compare la date (`backend/open-ads.js`).
  Le club la voit toujours dans « Mes annonces », et la rouvrir la remet en ligne pour 60 jours.
- **20 annonces ouvertes par club et par sport** : la règle est dans la base (déclencheur `limit_open_ads`), pour que publier, rouvrir
  ou rétablir une annonce ne puisse pas l'oublier.
- **20 offres par page** : `GET /ads` renvoie `{ total, page, pages, ads }`.

## Modifier une annonce

Un club modifie ses annonces depuis « Mes annonces », ouvertes ou non (`publier.html?id=12`, puis `PUT /ads/:id`).
Le serveur vérifie la même chose que pour publier. Trois choses ne changent jamais :

- **le sport** : les candidatures reçues montrent le CV du joueur dans ce sport. Pour un autre sport, il faut publier une nouvelle annonce ;
- **la date de publication** : corriger un mot ne fait pas remonter l'annonce en haut de la liste ;
- **la date de fin** : pour repartir pour 60 jours, il faut rouvrir l'annonce.

`ads.edited_at` garde la date de la dernière modification. Elle reste vide si l'annonce n'a jamais changé, ou si le club a enregistré
sans rien changer. Elle sert à trois endroits : « Modifiée » sur l'annonce, une phrase pour les joueurs qui avaient déjà postulé,
et une phrase pour l'admin qui lit un signalement. Il lit dessous l'ancien titre et l'ancien texte, copiés au moment du signalement.

## Sécurité

**Les limites** (`backend/limits.js`). Au-delà, le serveur répond `429` et la page dit combien de temps attendre.

| Quoi | Limite | Comptée par |
|---|---|---|
| Mauvais mot de passe | 10 en 15 minutes | adresse IP et e-mail |
| Mauvais mot de passe, tous e-mails confondus | 50 en 15 minutes | adresse IP |
| « Mot de passe actuel », dans le profil | 10 en 15 minutes | compte |
| Inscriptions | 50 par réseau, 5 par e-mail et 5 finalisations par lien en 15 minutes | réseau, e-mail ou lien |
| Mot de passe oublié | 3 par heure, et 10 par heure | e-mail, et adresse IP |
| Changement d’adresse e-mail | 5 par heure | compte |
| Candidatures | 20 en 24 heures | compte |
| Signalements | 10 en 24 heures | compte |
| E-mails « le club a répondu » | 2 en 24 heures | candidature |
| E-mails « nouvelle candidature » | 2 en 24 heures | joueur et annonce |
| E-mails « tu es convoqué » | 3 en 24 heures | joueur et match |
| Messages, privés ou de groupe | 90 par minute | compte |
| Invitations et demandes pour rejoindre une équipe | 60 par heure | compte |

Le compteur est dans la base (table `mercasport_v2.registration_limits`) : il est donc commun à tous les serveurs de Vercel. L'adresse IP n'y est jamais
écrite : on garde son **empreinte**, calculée avec la clé secrète `LIMIT_SECRET`. Les empreintes qui ne servent plus sont
effacées à chaque nouvel essai, et chaque jour par `npm run accounts:cleanup`.

**Les en-têtes de sécurité** (`backend/headers.js`) sont des consignes envoyées au navigateur. La principale,
« Content-Security-Policy », est la liste de ce que la page a le droit de charger : ici, seulement les fichiers du site.
Conséquence : pas de `<script>` écrit dans une page, pas d'image ni de police venue d'un autre site. Sur Vercel, les pages
ne passent pas par Express : la même liste est donc dans `vercel.json`. `npm test` vérifie qu'elles sont identiques.

## Vérifier les clubs

1. L'inscription rattache un responsable à une première équipe et dépose une demande de vérification V2.
   Le formulaire propose chaque sport du club une seule fois, selon les droits renvoyés dans `profile.ad_sports` par `GET /auth/me`. Le club peut préparer ses annonces en attente de validation. Seules celles d’un sport approuvé deviennent visibles.
2. Dans `admin.html`, un administrateur habilité vérifie le contact, le site et le justificatif fédéral.
   Sa décision et son motif sont enregistrés dans l'historique V2. Une approbation valide également le mandat.
3. Un club refusé corrige sa fiche dans son profil : cela renvoie une demande.

Un club validé qui change de nom ou de site repasse en attente. Sans cette règle, il pourrait se faire valider
puis prendre le nom d'un autre club.

Dans le même espace, un admin lit les signalements, retire une annonce (le club ne peut pas la rouvrir), efface la présentation d'un club
et bloque un compte (déconnecté tout de suite, annonces et candidatures masquées).

Créer un admin, sur une vraie base :

```bash
npm run admin:create -- ton@adresse.fr
```

La commande affiche un lien, valable 1 heure, pour choisir le mot de passe sur le site. On ne tape jamais
de mot de passe dans le terminal. La relancer avec la même adresse donne un nouveau lien.
L'adresse ne doit pas déjà servir à un compte joueur ou club.

## Données personnelles

La page `confidentialite.html` explique aux visiteurs ce que le site garde, pourquoi, qui le voit et combien de temps.
**Si une règle ci-dessous change, il faut changer cette page aussi**, dans ses deux langues.

- **Âge** : un joueur coche « J'ai 18 ans ou plus », et le serveur refuse l'inscription sinon. Aucune date de naissance n'est gardée.
- **Télécharger mes données** (profil) : `GET /my/data` donne un fichier JSON avec les seules données de la personne connectée.
  Un club n'y trouve pas les candidatures reçues : ce sont les données des joueurs.
- **Retirer ma candidature** (« Mes candidatures ») : la candidature et sa discussion sont effacées tout de suite.
- **Supprimer mon compte** (profil) : mot de passe demandé, puis suppression réelle. La base efface en cascade la fiche,
  les annonces, les candidatures (envoyées ou reçues), leurs discussions, les sessions et les liens e-mail. Un signalement envoyé
  par ce compte reste pour les admins (motif, date, annonce ou club, texte signalé), sans lien avec la personne et sans son commentaire,
  qui pouvait contenir un nom ou un téléphone : un déclencheur (« trigger ») de `schema.sql` le vide à chaque
  suppression de compte, quelle qu'en soit la raison. Le dernier admin ne peut pas être supprimé.
- **Comptes inactifs** : chaque connexion note la date dans `users.last_seen_at`. La commande ci-dessous prévient par e-mail
  les comptes sans connexion depuis 2 ans moins 30 jours, puis supprime ceux qui ne sont pas revenus 2 ans après leur
  dernière connexion. Les admins ne sont jamais concernés ; un compte bloqué est supprimé sans e-mail.

```bash
npm run accounts:cleanup   # à lancer chaque jour ; on la programmera à la mise en ligne (étape 8)
```

- **Aucun traceur** : le seul cookie est celui de la connexion, et rien n'est chargé depuis un autre site. Un test le vérifie.
- **Adresse de contact** : écrite une seule fois, dans `backend/mail.js`. Les pages la reçoivent par `GET /site`
  et l'affichent dans les liens marqués `data-contact`.

Les pages légales ont une version complète par langue (`<article lang="fr">` et `<article lang="en">`) au lieu de passer par `en.js` :
un texte juridique se relit mieux d'un seul tenant. Modifier les deux versions ensemble ; `npm test` vérifie qu'elles ont les mêmes parties.

## Ajouter un sport

1. `database/schema.sql` : une ligne dans `sports`, puis ses postes et ses divisions.
2. `frontend/js/courts.js` : le dessin de son terrain et la place de chaque poste.
3. `frontend/css/base.css` : ses couleurs, dans un bloc `[data-sport="..."]`.
4. `frontend/index.html` : sa tuile dans la page d'entrée (`entry-sports`), écrite à la main pour s'afficher sans attendre le serveur.
5. `frontend/js/search.js` : son nom dans `FIXED_SPORTS`, la liste du menu quand on n'est pas connecté.

Une fois connecté, l'onglet, le menu, l'accueil, les filtres et les formulaires se mettent à jour tout seuls.
`npm test` échoue si la tuile ou `FIXED_SPORTS` est oubliée.

## Français et anglais

Le site s'affiche dans la langue du navigateur. Le drapeau en haut de page permet de changer : c'est celui de la langue proposée.
Le français est écrit dans les pages et dans le code ; l'anglais est dans `frontend/js/en.js`.

Pour ajouter un texte :

1. Dans une page HTML, l'écrire normalement en français. Dans un script, l'écrire avec `t("...")`.
2. Ajouter sa traduction dans `frontend/js/en.js`.
3. Lancer `npm test` : il liste les textes sans traduction.

Une nouvelle page doit charger `js/lang.js` dans son `<head>`, comme les autres, et un script qui importe `layout.js`.
Elle est alors fermée aux visiteurs, sauf si on écrit `class="open"` sur `<html>`.
Les titres et descriptions écrits par les clubs ne sont pas traduits : ils restent dans la langue du club.

## L'API

| Méthode et adresse | Pour qui | Rôle |
|---|---|---|
| `GET /site` | tous | l'adresse de contact, et `demo: true` en démo (le bas de page affiche alors « annonces fictives ») |
| `GET /sports` | connecté | les sports, leurs postes, leurs divisions et le nombre d'offres |
| `GET /ads?sport=&position=&division=&team=&city=&q=&page=` | connecté | chercher des annonces ouvertes, 20 par page : `{ total, page, pages, ads }`. `team` vaut `women`, `men` ou `mixed` |
| `GET /ads?ids=3,8,21` | connecté | seulement ces annonces : la page « Mes favoris » |
| `GET /ads/by-position?sport=` | connecté | les 3 dernières annonces de chaque poste, pour la bulle du terrain |
| `GET /ads/:id` | connecté | lire une annonce |
| `GET /clubs/:id` | connecté | la page d'un club : nom, ville, présentation, sports ; `is_visible` dit si les autres la voient |
| `GET /clubs/:id/ads` | connecté | les annonces ouvertes d'un club |
| `POST /auth/register` | tous | demander ou renvoyer le lien avec `email` et éventuellement `retour` |
| `POST /auth/registration/check` | détenteur du lien | vérifier le jeton sans le consommer |
| `POST /auth/registration/finish` | détenteur du lien | transmettre `token`, `password` et `role` (`player` ou `club`) |
| `POST /auth/login`, `/auth/logout` | tous | ouvrir ou fermer la session |
| `GET /onboarding?sport=football`, `PUT /onboarding` | joueur ou club | lire ou enregistrer un CV, inscrire le club et sa première équipe |
| `GET /applications/:id/messages`, `POST /applications/:id/messages` | joueur et club concernés | discuter après acceptation de la candidature |
| `GET /my/conversations` | joueur ou club | ses discussions privées, avec les messages non lus |
| `GET /my/teams`, `/teams/...` | membres de l'équipe | l'effectif, les invitations, le calendrier, les convocations, les compositions, les résultats et le groupe : voir le [guide des équipes](docs/teams.md) et le [guide du calendrier](docs/calendar.md) |
| `GET /auth/me` | tous | qui est connecté (`null` sinon), et si son e-mail est confirmé (`verified`) |
| `POST /auth/verify-email` | détenteur du lien | confirmer un changement d'adresse |
| `POST /auth/forgot-password` | tous | recevoir un lien ; même réponse que le compte existe ou non |
| `POST /auth/reset-password` | tous | choisir un nouveau mot de passe avec le jeton du lien |
| `PATCH /auth/password` | connecté | changer de mot de passe (l'ancien est demandé) |
| `PATCH /auth/email` | connecté | changer d'e-mail (mot de passe demandé, nouvelle adresse à confirmer) |
| `PATCH /profile` | connecté | modifier sa fiche |
| `PATCH /auth/alerts` | joueur ou club | garder ou couper les alertes par e-mail (`{ email_alerts: true }`) |
| `GET /my/data` | connecté | télécharger ses données (fichier JSON) |
| `DELETE /account` | connecté | supprimer son compte (mot de passe demandé) |
| `POST /ads/:id/applications` | joueur, e-mail confirmé | postuler |
| `GET /my/applications` | joueur | ses candidatures ; `edited_since` dit si l'annonce a changé depuis |
| `DELETE /applications/:id` | joueur | retirer sa candidature, sauf après un refus |
| `POST /ads` | club, e-mail confirmé | publier (`team_kind` est obligatoire : `women`, `men` ou `mixed`) |
| `PUT /ads/:id` | club, e-mail confirmé | modifier son annonce : les mêmes champs que pour publier, sauf le sport |
| `PATCH /ads/:id` | club | clôturer, ou rouvrir pour 60 jours |
| `GET /my/ads`, `GET /ads/:id/applications` | club | ses annonces, les candidatures reçues |
| `PATCH /applications/:id` | club | accepter ou refuser |
| `POST /ads/:id/reports`, `POST /clubs/:id/reports` | joueur ou club, e-mail confirmé | signaler une annonce ou un club |
| `GET /admin/clubs?status=`, `PATCH /admin/clubs/:id` | admin | lister, valider ou refuser les clubs |
| `DELETE /admin/clubs/:id/description` | admin | effacer la présentation d'un club (`{ description, reason }` : le texte que l'admin a lu, et la raison, obligatoire) |
| `GET /admin/reports`, `PATCH /admin/reports/:id` | admin | lire et classer les signalements : `ad_id` pour une annonce, `club_id` pour un club ; `edited_since` dit si l'annonce a changé depuis |
| `PATCH /admin/ads/:id` | admin | retirer (`{ is_open: false, reason }`, raison obligatoire) ou rétablir (`{ is_open: true }`) une annonce |
| `GET /admin/accounts?q=`, `PATCH /admin/accounts/:id` | admin | chercher, bloquer ou débloquer un compte |

Codes de réponse : `200` réussi, `201` créé, `400` champ invalide, `401` pas connecté,
`403` mauvais type de compte ou e-mail pas encore confirmé, `404` introuvable, `409` déjà fait, déjà refusé ou limite d'annonces atteinte, `429` trop d'essais.

## Tests

`npm test` crée une base temporaire et vérifie l'API, y compris qu'un club ne peut pas lire
les candidatures d'un autre. Aucun e-mail ne part : les tests lisent les liens dans une liste.
Il vérifie aussi que chaque texte existe en anglais, et que chaque adresse de l'API refuse un visiteur.

`npm run test:postgres` lance quelques demandes en même temps sur un vrai PostgreSQL. Il faut Docker, un programme
qui fait tourner une base jetable sur ton ordinateur.

## Avec une vraie base PostgreSQL

La connexion utilise `DATABASE_URL_V2`. Vérifie la cible et sauvegarde toute base existante avant migration.
Une **migration** est un fichier SQL numéroté qui ajoute une nouveauté à une base sans effacer ce qu'elle contient.
Une seule commande suffit : elle installe toutes les migrations qui suivent celle que tu indiques.

1. Copie `.env.example` sous le nom `.env` (ou ajoute les lignes à ton `.env` actuel) et remplis `DATABASE_URL_V2`.
2. Choisis la commande qui correspond à ta base :

   | Ta base | Commande |
   |---|---|
   | vide | `npm run db:setup` |
   | déjà installée ; la dernière migration est par exemple la 011 | `npm run db:setup -- --after-011` (de `007` à `019`) |
   | une V2 qui a seulement les migrations 001 à 005, avec un schéma public disponible | `npm run db:setup -- --existing-v2` |

   Tout s'installe en une seule **transaction** : si une étape échoue, rien n'est modifié. Fais une sauvegarde
   avant de toucher à une base partagée.
3. `npm start`.

Pour tester avec des données fictives, utilise `npm run demo` sur ton ordinateur. Aucun accès à ta base distante n'est nécessaire.

| Migration | Ce qu'elle ajoute |
|---|---|
| 007 | un CV par sport |
| 008 | tous les postes d'un joueur ; le poste secondaire déjà choisi est repris |
| 009 | les jours disponibles, les motivations et le palmarès, vides au départ |
| 010 | la discussion après une candidature acceptée |
| 011 | la durée des annonces, et la limite par sport |
| 012 | les équipes : invitations, discussion de groupe, réponses et blocages |
| 013 | le calendrier |
| 014 | les compositions |
| 015 | les résultats |
| 016 | l'équipe d'une annonce : féminine, masculine ou mixte |
| 017 | la date de modification d'une annonce |
| 018 | les signalements de clubs |
| 019 | le texte tel qu'il était au moment du signalement ; pour un signalement déjà reçu, il est repris si l'annonce n'a pas changé depuis |
| 020 | la convocation d'un match de football ; les compositions déjà enregistrées restent visibles |

Pour les trois champs de la migration 009 (`available_days`, `motivations` et `honours`), une liste vide efface les valeurs
du sport concerné. Omettre le champ conserve les réponses déjà enregistrées.
Les comptes préexistants sans identifiants de connexion ne reçoivent aucun mot de passe automatique.

Sur Vercel, ajoute `DATABASE_URL_V2` et `LIMIT_SECRET` dans les variables du projet. Sans elles, la V2 ne démarre pas.
`LIMIT_SECRET` est une clé à créer toi-même : la commande est dans `.env.example`. Sur ton ordinateur, elle est facultative.

## Les e-mails

`backend/mail.js` construit le lien de confirmation et envoie les e-mails. Leur texte, en français et en anglais,
est dans `backend/mail-texts.js`. Le lien reste valable 30 minutes. Le joueur ou le club confirme son adresse,
choisit son mot de passe puis complète son profil. Un renvoi invalide le lien précédent.
`npm run demo` garde les e-mails en local, même si les services d’envoi sont configurés.
`npm test` utilise des données fictives et simule les services distants.

### Expéditeur Gmail de l’inscription

Pour afficher **MercaSport <mercasport.contact@gmail.com>**, utiliser l’API Gmail.
[Brevo peut remplacer une adresse Gmail](https://help.brevo.com/hc/fr/articles/16045394674066)
car le domaine gmail.com ne peut pas être authentifié par MercaSport.

1. Activer l’API Gmail dans le projet Google Cloud de MercaSport et créer un client OAuth pour application Web.
   Le titulaire de `mercasport.contact@gmail.com` doit autoriser uniquement
   [l’envoi de messages](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/send)
   avec la permission `https://www.googleapis.com/auth/gmail.send`.
2. Obtenir un [jeton de renouvellement hors ligne](https://developers.google.com/identity/protocols/oauth2/web-server#offline).
   Une possibilité est le [Playground OAuth de Google](https://developers.google.com/oauthplayground/).
   Déclarer temporairement `https://developers.google.com/oauthplayground` comme URI de redirection du client,
   sélectionner « Use your own OAuth credentials » et « Offline », puis autoriser le compte expéditeur
   et échanger le code. Retirer cette URI après configuration. Pour une application externe au statut
   « Testing », [le jeton expire après sept jours](https://developers.google.com/identity/protocols/oauth2#expiration).
3. Renseigner `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` et `GMAIL_REFRESH_TOKEN` dans les secrets du serveur.
   En local, utiliser le fichier `.env` ignoré par Git. Ne jamais copier le mot de passe Gmail,
   les jetons ou le secret dans le code, les captures ou le chat.
4. Définir `GMAIL_FROM=mercasport.contact@gmail.com` et `APP_URL` avec l’origine HTTPS publique du site,
   sans chemin, identifiants, paramètres ni fragment. Après validation de l’expéditeur, activer
   `REGISTRATION_MAIL_PROVIDER=gmail` et redémarrer le serveur. Cette activation concerne uniquement
   les inscriptions. Le serveur ne renvoie pas le message par Brevo en cas d’échec.
5. Pour le premier essai réel, attendre l’autorisation Google, puis envoyer le lien à la boîte MercaSport elle-même.
   Vérifier l’expéditeur reçu, le lien et le passage au mot de passe. En cas d’échec, le site propose
   un nouvel essai sans créer de compte. Les journaux du serveur ne contiennent ni le lien ni la réponse de Google.

### Brevo et autres messages

Le changement d’adresse, la récupération du compte et les alertes gardent le transport habituel.
Pour ces envois en ligne, configurer `BREVO_API_KEY`, `MAIL_FROM` sur un
[domaine authentifié](https://help.brevo.com/hc/fr/articles/12163873383186) et `APP_URL`.
Si `REGISTRATION_MAIL_PROVIDER` reste vide, les inscriptions utilisent aussi ce transport.
La valeur `brevo` exige une clé pour les inscriptions, même en local.
Sans clé pour le transport habituel, les messages restent dans le terminal en développement.
Sur Vercel ou en production, cet envoi échoue sans imprimer le contenu du message.
Brevo dispose de trois secondes pour répondre. Une alerte facultative qui échoue ne bloque pas la candidature.

### Les alertes

`backend/alerts.js` envoie une alerte, une seule par action et par personne :

| Quand | À qui | Lien |
|---|---|---|
| Un joueur postule (2 fois par jour au plus, pour un même joueur sur une même annonce) | le club | `club.html` |
| Un joueur retire une candidature que le club avait acceptée | le club | `club.html` |
| Le club accepte ou refuse (seulement si la réponse change, et 2 fois par jour au plus ; « remettre en attente » n'envoie rien) | le joueur | `candidatures.html` |
| Un admin valide ou refuse un club (seulement si le statut change) | le club | `club.html` ou `profil.html` |
| Un club envoie une convocation, ou la change (3 fois par jour au plus, pour un même joueur et un même match) | les joueurs concernés | `equipes.html`, sur ce match |
| Un admin retire une annonce (pas si elle l'était déjà) | le club, même sans alertes | `club.html` |
| Un admin efface la présentation d'un club | le club, même sans alertes | `profil.html` |

Une alerte ne contient jamais le nom, l'e-mail ou le téléphone de l'autre personne : seulement le titre de l'annonce,
le nom du club et un lien vers le site. Pour une convocation : le match, le rendez-vous et le message du club. Elle part dans la langue de la dernière visite de la personne qui la reçoit,
et seulement si elle a gardé les alertes (profil, colonne `users.email_alerts`), si son adresse est confirmée et si son
compte n'est pas bloqué. Les e-mails de sécurité (confirmer l'adresse, mot de passe oublié, avertissement avant
suppression) partent toujours. Les deux dernières lignes du tableau aussi : le club doit savoir que son texte n'est plus en ligne.
Ces deux e-mails donnent la raison écrite par l'admin et l'adresse de l'équipe, mais ne disent pas qu'il y a eu un signalement. Le réglage figure dans « Télécharger mes données ».

## Limites connues

- Un signalement garde le titre et le texte d'une annonce, pas sa division ni son poste. L'admin ne le voit plus une fois le signalement classé.
- La raison d'un retrait est seulement dans l'e-mail : le site ne la garde pas. Si l'e-mail n'arrive pas, le club voit que son annonce est retirée, sans savoir pourquoi. Elle n'est pas traduite.
- Il n'y a pas d'e-mail quand un admin rétablit une annonce.
- Un club qui accepte, annule, accepte, annule, puis refuse n'envoie que deux e-mails : le joueur lit la dernière réponse sur le site.
- Un club qui a coupé ses alertes n'est pas prévenu quand un joueur accepté se retire : il voit seulement que la candidature n'est plus là.
- L'e-mail « un joueur a retiré sa candidature » ne dit pas lequel, car nos e-mails ne donnent jamais de nom. Un club qui avait accepté plusieurs joueurs doit regarder qui reste dans sa liste.
- « Mot de passe oublié » répond un peu plus lentement quand le compte existe, le temps d'envoyer l'e-mail.
- Les noms de divisions varient selon les ligues : ceux de `schema.sql` sont à vérifier avec des clubs de basket, volley et handball.
- Une personne invitée dans une équipe par un lien, et qui crée son compte, doit rouvrir ce lien après son inscription : le secret du lien ne quitte pas l'onglet où elle l'a ouvert.
- La messagerie privée s'ouvre seulement après une candidature acceptée.
- La convocation existe seulement pour le football, et le rendez-vous est toujours le jour du match.
- Un joueur retiré d'une convocation ne reçoit pas d'e-mail : le club voit son nom et le prévient lui-même. Déplacer ou annuler un match n'envoie pas d'e-mail non plus : après un changement d'horaire, le club doit renvoyer la convocation.
