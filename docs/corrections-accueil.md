# Pour Joel : tout ce qui a changé du 22 au 24 décembre 2026

MercaSport a été refait de zéro le 22 décembre : c'est la **V2**, sur la branche `v2`. Elle a une base de données neuve.
**La V1 est intacte** sur la branche `main` : rien n'y a été modifié ni effacé.

**Où on en est :** les étapes 1 à 6 de `A-FAIRE.md` sont faites. L'étape 7 (compléter le site) est commencée. L'étape 8 sera la mise en ligne.

Depuis le 24 décembre, chaque changement est noté dans `README.md`, partie « Journal des étapes ». Ce document garde le détail de ce qui a été fait avant.

## Dans l'ordre

| Ce qui a été fait | En bref | Commit |
|---|---|---|
| La V2 | un site plus petit, mêmes outils (HTML/CSS/JS, Express, PostgreSQL), nouveau design avec les chasubles sur le terrain | `81900ac` |
| Le multisport | football, basket, volley et handball : un accueil commun, puis une page et un terrain par sport | `26bf6b9` |
| Étape 1 | plus de mentions de l'école, des clubs inventés dans la démo | `98e262f` |
| Étape 2 | adresse e-mail à confirmer, mot de passe oublié, changer son e-mail ou son mot de passe | `18e3f97` |
| L'anglais | tout le site en deux langues, avec un bouton dans le menu | `0049f45` |
| Étape 3 | un admin valide les clubs, lit les signalements, retire une annonce, bloque un compte | `cf76bd6` |
| Étape 4 | pages Confidentialité et Mentions légales, comptes joueurs dès 18 ans, télécharger ses données, supprimer son compte | `6691cb4`, `fe05f5e` |
| Étape 5 | alertes par e-mail : au club pour une candidature, au joueur pour une réponse | `1bf5957` |
| Le logo | le M en points lumineux : menu, bas de page, onglet du navigateur, écran d'accueil d'un téléphone | `4b03fbd`, `b05b05b` |
| Les mentions légales | Thomas et Joel, directeurs de la publication | `9acaba3` |
| Les transitions et les favoris | 10 transitions, un cœur pour garder une annonce, une recherche dans le menu, et une liste de ce qu'on évite dans le design (`docs/style.md`) | `f5f570a` |
| L'accueil | 10 corrections après une relecture (détail plus bas) | `9d3d792` |
| Les formulaires | un e-mail ou un mot de passe ne passe plus jamais dans l'adresse de la page (détail plus bas) | `ea7005e` |
| Étape 6 | sécurité et volume (détail plus bas) | `4ac6c60` |
| Étape 7, premier point | **il faut un compte pour voir les annonces** : un visiteur ne voit que le nombre d'offres, et revient sur l'annonce après son inscription | « Étape 7 : il faut un compte pour voir les annonces » |
| **Ta branche d'intégration, reprise dans `v2`** | `codex/integration-mercasport-v2` (jusqu'à `398b640`) : inscription, CV par sport, menu, discussion, Gmail (détail plus bas) | « Fusion : la version de Joel devient la base commune » |
| Le design de l'inscription | une action en trois passes sur un terrain (`docs/style.md`) | « Inscription : une action en trois passes » |
| **Postuler avec son CV** | le joueur voit ce que le club recevra, et son message est déjà commencé (détail plus bas) | « Postuler plus vite » |

Pour voir le détail d'un commit : `git show 81900ac`. Pour comprendre comment le site est construit, lis `README.md` ;
pour savoir pourquoi on a fait ces choix, lis `docs/conception-v2.md`.

**Ce qui était dans la V1 et n'est pas dans la V2 :** les annonces de joueurs et la page À propos. Leur code est toujours sur `main`.

## Lancer le site chez toi

```bash
git fetch        # demande à GitHub les nouveautés
git switch v2    # va sur la branche v2
git pull         # récupère la dernière version
npm install      # télécharge les bibliothèques
npm run demo     # lance le site, avec des clubs et des annonces inventés
```

Ouvre http://localhost:3000. Les comptes de démo sont dans `README.md`, avec le mot de passe `mercasport`.
`npm test` lance les 93 tests.

Si tu as déjà une base PostgreSQL, suis tes instructions dans `README.md` : `npm run db:setup -- --after-009` ou `--after-010`, selon la dernière migration installée.

## Créer un compte : où est l'e-mail de confirmation ?

On donne son adresse, puis on ouvre le lien reçu pour choisir son mot de passe. Cet e-mail existe,
mais **en démo, rien ne part vers une boîte mail : le message s'affiche dans le terminal**, là où tu as lancé `npm run demo`.

1. Sur le site, donne ton adresse e-mail.
2. Dans le terminal, trouve la ligne qui commence par `http://localhost:3000/verifier-email.html?inscription=1#`.
3. Ouvre ce lien dans les 30 minutes : `Cmd + clic` sur Mac, `Ctrl + clic` sur Windows. Choisis ton mot de passe, puis remplis ton profil.

Ne coupe pas la démo entre-temps : `Ctrl + C` efface tout ce que tu as créé, et le lien ne marche plus.
C'est pareil pour « mot de passe oublié » et pour les alertes : regarde le terminal.

**Pour envoyer de vrais e-mails**, il faudra deux choses, prévues à l'étape 8 :
- un compte Brevo (le service qui envoie les e-mails pour nous), avec sa clé et une adresse d'expédition validée. Les variables à remplir sont dans `.env.example` ;
- une vraie base PostgreSQL et `npm start`. La démo n'envoie jamais rien, même avec une clé.

Le code d'envoi est prêt, mais il n'a pas encore été essayé avec Brevo.

## Ta branche d'intégration dans `v2`

Le 22 décembre au soir, on a fait la même fusion chacun de notre côté. Pour n'en garder qu'une, `v2` **reprend la tienne** :
tes migrations 010 et 011, ton menu, la discussion après acceptation, l'envoi par Gmail et tes tests. Rien n'a été retiré.
Continue à partir de `v2`.

Ce que Thomas a ajouté par-dessus :

- **Le design de l'inscription.** Seules les pages changent (`inscription.html`, `verifier-email.html`, la fin de `mon-parcours.html`). Le lien de 30 minutes, les contrôles et l'API sont les tiens.
- **Postuler avec son CV.** Sur une annonce, le joueur voit « Ce que le club recevra ». Le message est commencé avec son prénom, sa ville, son poste et ses jours. Il peut l'envoyer tel quel ou le changer. L'API n'a pas changé.
- **Un seul affichage du CV.** `sportCV` est passée de `club.js` à `cv.js` : la page de l'annonce et l'espace club utilisent la même fonction. Si tu ajoutes un champ au CV, ajoute-le là, et les deux le montrent.
- **La page confidentialité** dit, dans les deux langues, que le message commencé reste dans le navigateur jusqu'à la fermeture de l'onglet.

## L'étape 6 : sécurité et volume

**Les essais sont limités.** Par exemple : 10 mauvais mots de passe en 15 minutes, 50 demandes d'inscription depuis la même connexion,
20 candidatures et 10 signalements en 24 heures. Le comptage se fait dans la base, donc il est commun à tous les serveurs de Vercel (l'hébergeur prévu).
L'adresse IP (le numéro qui identifie une connexion à Internet) n'est jamais enregistrée en clair : on garde seulement une empreinte,
qui ne permet pas de la lire. La page confidentialité l'explique. La liste complète est dans `README.md`, partie « Sécurité ».

**Les en-têtes de sécurité.** Ce sont des consignes envoyées au navigateur avec chaque page. La principale : ne rien charger
qui ne vienne pas de MercaSport. Conséquence pour nous : pas de `<script>` écrit dans une page HTML, pas d'image ni de police
prise sur un autre site, sinon le navigateur les bloque.

**Les annonces ont une fin.** Une annonce se ferme après 60 jours. Le club la voit toujours dans « Mes annonces » et peut la rouvrir.
Un club a 20 annonces ouvertes au plus par sport.

**Les offres arrivent par pages de 20**, avec « Précédente » et « Suivante ». Les filtres restent d'une page à l'autre.
Attention si tu utilises l'API : `GET /ads` renvoie maintenant `{ total, page, pages, ads }`, et non plus une simple liste.

**Les e-mails.** Si Brevo ne répond pas, la page attend 3 secondes au lieu de 10. Un club qui change plusieurs fois d'avis
sur une candidature n'envoie que 2 e-mails par jour au joueur.

**Une panne de la liste des sports** s'explique maintenant aussi sur les offres, « Publier une annonce » et le profil, avec « Réessayer ».

**Ce qui a été vérifié :** toutes les pages dans Chrome, en français et en anglais, sur ordinateur et sur téléphone, et les limites
avec un vrai PostgreSQL et deux serveurs en même temps.
**Ce qui ne l'a pas été :** Safari, Vercel et l'envoi d'e-mails par Brevo.

**Pour essayer :**
- **Les pages :** connecte-toi, ouvre « Toutes les offres », descends en bas de la liste et clique sur « Suivante ».
- **Les essais limités :** sur la page de connexion, tape 11 fois un mauvais mot de passe. Un message demande d'attendre 15 minutes. Relancer la démo remet tout à zéro.
- **La date de fin :** connecte-toi avec `cerf-volant@mercasport.example` et ouvre « Mes annonces ».

## À décider ensemble

- **Ton nom est écrit dans les pages légales**, à côté de celui de Thomas : responsable du site et des données, et directeur de la publication. Relis `confidentialite.html` et `mentions-legales.html`, et dis si tu es d'accord. Il reste des `[À COMPLÉTER]` à remplir avant l'ouverture.
- Le **nom de domaine** du site.
- **Qui valide les clubs**, et comment on vérifie qu'un club est bien celui qu'il dit être (appel, e-mail officiel...).
- La phrase **« Gratuit · Clubs vérifiés »** sur l'accueil : « Gratuit » nous engage. (« Sans compte », proposé avant, n'est plus vrai.)
- **Les annonces réservées aux inscrits** : Thomas l'a demandé pour pousser à créer un compte. En échange, Google ne voit pas les annonces, et un lien partagé demande d'abord de s'inscrire. Es-tu d'accord ?
- Les chiffres de l'étape 6 : 60 jours par annonce et 20 annonces par club et par sport, est-ce que ça te va ?

Le reste de la liste est à la fin de `A-FAIRE.md`.

## Le détail : la page d'accueil et les formulaires

### Ce qu'on a fait, en bref

1. On a fait relire la page d'accueil (`frontend/index.html`) comme le ferait un designer, sans rien modifier.
2. Thomas a choisi, dans cette relecture, ce qu'on corrige et ce qu'on laisse.
3. On a corrigé ces points sans changer le design : mêmes couleurs, mêmes terrains, mêmes boutons.

### La relecture

**Note : 26 sur 40** sur les 10 règles d'ergonomie de Nielsen, la grille habituelle pour juger si un site est facile à utiliser. C'est « correct, avec des améliorations nettes à faire ».

**Ce qui marche bien, à garder**
- Les terrains miniatures pour choisir son sport : on reconnaît son terrain sans avoir à lire.
- La ligne d'annonce façon feuille de match (division, chasuble, club, ville).
- Les bases techniques : tous les textes sont assez contrastés, et la console du navigateur n'affiche aucune erreur.

**Le plus gros problème** : sur une connexion lente, la page affichait « Impossible de charger les sports » pendant le chargement, avec un en-tête vide. Le site avait l'air cassé alors qu'il chargeait.

### Ce qui a été corrigé

1. **Plus de fausse erreur au chargement.** Pendant l'attente, l'accueil montre 4 tuiles vides de la même taille que les vraies. Le message d'erreur n'apparaît que si le serveur ne répond vraiment pas. Il est alors annoncé aux lecteurs d'écran (les logiciels qui lisent la page à voix haute pour les personnes aveugles). Le code distingue maintenant une panne d'une liste vide.
2. **Le menu apparaît tout de suite.** Le logo, « Toutes les offres », la recherche et le bouton de langue s'affichent sans attendre le serveur. Les liens du compte et les onglets des sports arrivent ensuite, à des places déjà prévues : rien ne bouge. Une personne connectée ne voit jamais « Se connecter ».
   - **Changement visible :** pour que rien ne bouge, « English » est maintenant le dernier élément du menu.
3. **« Il te manque un joueur dimanche ? »** ne s'affiche plus qu'aux visiteurs non connectés, sur l'accueil et sur la page d'un sport. Un club connecté a déjà « Publier une annonce » dans le menu.
4. **Pannes.** Quand une liste ne charge pas, le message a le style des erreurs, avec un bouton « Réessayer » qui redemande la liste au serveur. C'est fait partout : accueil, page d'un sport, offres, candidatures, espace club et admin.
5. **Inscription d'un club.** Un visiteur qui clique sur « Publier une annonce » doit d'abord se connecter. S'il clique ensuite sur « Créer un compte », « un club » est déjà coché.
6. **Contour au clavier.** C'est le cadre qui montre où l'on est quand on navigue avec la touche Tab. Il était orange, donc trop pâle sur fond blanc.
   - **Les nouvelles couleurs :** encre sur les fonds clairs, orange dans le bas de page foncé, et couleur du texte sur les terrains.
   - **Pourquoi :** il doit trancher au moins 3 fois sur son fond, le minimum demandé pour l'accessibilité. Il le fait partout maintenant.
7. **Sigles.** Les listes d'annonces écrivent la division en entier : « Pré-nationale, Basket Club du Ried, Sélestat ». Le sigle (PN) reste à gauche. Le poste en entier (« Meneur ») est lu par les lecteurs d'écran, qui ne voient pas la chasuble. Le serveur renvoie aussi ces noms pour « Mes annonces » et « Mes candidatures », et un test le vérifie.
8. **Recherche par ville.** Un champ « Ville » sous la phrase d'accueil mène aux offres de cette ville. Laisser le champ vide mène à toutes les offres.
9. **Menu du téléphone.** Toucher à côté du menu le ferme, sans ouvrir ce qui se trouve dessous.
10. **Petits détails.**
    - « English » et « Se déconnecter » ont le même style que les autres liens du menu.
    - Sur téléphone, « Voir toutes les offres » et les liens du bas de page sont plus faciles à toucher : 44 pixels de haut, la taille conseillée pour un doigt.

Aucune animation n'a été ajoutée. On réutilise seulement celles qui existaient (voir `docs/style.md`).

### Ensuite : la sécurité des formulaires

En corrigeant l'accueil, on a trouvé un vrai problème de sécurité. Sur une connexion lente, un formulaire envoyé avant la fin du chargement partait sans passer par notre code. Le navigateur l'envoyait alors lui-même, en mettant l'e-mail et le mot de passe dans l'adresse de la page. Ils pouvaient donc finir dans l'historique du navigateur et dans les journaux du serveur.

**Ce qui a été corrigé**
- **`method="post"` sur tous les formulaires qui envoient des données.** Avec cet attribut, le navigateur envoie les données à part, jamais dans l'adresse, même si notre JavaScript n'est pas chargé.
  - **Les 14 formulaires :** connexion, inscription, mot de passe oublié, nouveau mot de passe, les 6 du profil, publier, et les 3 créés par les scripts (postuler, signaler une annonce, refuser un club).
  - **Pas les formulaires de recherche :** les mots cherchés restent dans l'adresse, c'est voulu, pour pouvoir partager une recherche.
- **Connexion et mot de passe oublié branchés tout de suite.** Le formulaire est prêt avant que la page attende le serveur, comme l'inscription. Une personne qui valide dès que la page s'affiche est donc connectée normalement.
- **Un nouveau test** (`tests/api.test.js`) échoue si un formulaire qui envoie des données n'a pas `method="post"`. Un oubli ne peut donc pas revenir sans qu'on le voie.

**Deux petits détails en plus**
- La bulle qui suit la souris sur le terrain d'un sport écrit la division en entier, comme les listes : « Départemental 4, Étoile du Houblon, Hégenheim ».
- À 320 pixels de large, les pages candidatures et admin dépassaient de l'écran à cause des adresses e-mail longues. Elles passent maintenant à la ligne.

### Ce qu'on a choisi de ne pas faire

- **Retirer les onglets des sports de l'accueil :** on les garde, c'est voulu.
- **Rendre cliquables les maillots des tuiles, ou montrer tous les postes sur les miniatures :** non. Les terrains restent comme ils sont.
- **Ajouter « Gratuit · Sans compte · Clubs vérifiés » sous les tuiles :** à décider ensemble (voir plus haut). La relecture trouvait qu'un joueur ne sait pas si le site est gratuit, ni que les clubs sont vérifiés (ils le sont, par un admin).
- **Bandeau « Pour toi » pour un joueur connecté, et alerte pour les nouvelles annonces :** ce seraient de nouvelles fonctions, donc plus tard.
- **Niveaux des titres de la page :** laissés comme ils sont.

### Pour essayer

```bash
npm run demo:lent    # le site, avec des réponses du serveur ralenties pour voir les chargements
```

Ouvre http://localhost:3000. Les comptes de démo ont tous le mot de passe `mercasport` : `thomas@mercasport.example` (joueur), `cerf-volant@mercasport.example` (club), `admin@mercasport.example` (admin).

- **Le chargement :** au début, des tuiles vides et le menu tout de suite, puis les terrains, sans aucun message d'erreur.
- **La panne :** coupe le serveur (`Ctrl + C`) pendant le chargement. Les messages d'erreur apparaissent, avec « Réessayer ». Relance le serveur, puis clique sur « Réessayer ».
- **L'inscription d'un club :** en visiteur, clique sur « Publier une annonce », puis sur « Créer un compte » : « un club » est déjà coché.
- **Le menu du téléphone :** dans les outils du navigateur, mets la largeur d'un téléphone (390 px), ouvre « Menu », puis touche une tuile. Le menu se ferme, et la tuile ne s'ouvre pas.
- **Le clavier :** parcours la page avec la touche Tab, le contour est visible partout.
- **Les formulaires :** sur la page de connexion, remplis et valide dès que la page s'affiche. Tu es connecté, et l'adresse ne contient ni e-mail ni mot de passe.

Tout a été vérifié à 1280, 390, 375 et 320 pixels de large, en visiteur, joueur, club et admin.

### Ce qui reste ouvert

- **Sans JavaScript du tout**, un formulaire envoyé mène à une page « Page ou donnée introuvable ». Les données restent protégées, mais la page n'aide pas la personne. C'est rare : il faudrait que le JavaScript ne se charge jamais.
- **Un tout petit saut de texte** (3 pixels) a lieu au tout début, quand la police Archivo arrive. Il existait avant et n'a rien à voir avec ces corrections.

### Les fichiers touchés

- **Pages :** `frontend/index.html`, `frontend/sport.html`.
- **Styles :** `frontend/css/base.css` (contour, menu, zones de toucher), `frontend/css/pages.css` (champ ville, tuiles vides).
- **Menu et chargement :** `frontend/js/layout.js`.
- **Outils partagés :** `frontend/js/ui.js` (bouton « Réessayer », noms complets dans les listes), `frontend/js/motion.js` (menu du téléphone).
- **Scripts des pages :** `frontend/js/accueil.js`, `sport.js`, `offres.js`, `inscription.js`, `candidatures.js`, `club.js`, `admin.js`.
- **Traductions anglaises :** `frontend/js/en.js`.
- **Serveur :** `backend/routes/ads.js` et `backend/routes/applications.js` (noms complets des divisions et des postes).
- **Tests :** `tests/api.test.js`.

Pour la sécurité des formulaires :
- **Pages :** `connexion.html`, `inscription.html`, `mot-de-passe-oublie.html`, `nouveau-mot-de-passe.html`, `profil.html`, `publier.html`.
- **Scripts :** `connexion.js`, `mot-de-passe-oublie.js`, `offre.js`, `admin.js`, et `sport.js` pour la bulle.
- **Styles :** `frontend/css/pages.css` (adresses e-mail longues).
- **Tests :** `tests/api.test.js` (le test des formulaires).
