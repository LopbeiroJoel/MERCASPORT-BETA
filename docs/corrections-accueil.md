# Accueil : la critique et les corrections

Fait par Thomas le 22 décembre 2026, sur la branche `v2` : les corrections (commit `9d3d792`), puis la sécurité des formulaires (commit suivant).

## Ce qu'on a fait, en bref

1. On a fait relire la page d'accueil (`frontend/index.html`) comme le ferait un designer, sans rien modifier.
2. Thomas a choisi, dans cette relecture, ce qu'on corrige et ce qu'on laisse.
3. On a corrigé ces points sans changer le design : mêmes couleurs, mêmes terrains, mêmes boutons.

## La relecture

**Note : 26 sur 40** sur les 10 règles d'ergonomie de Nielsen, la grille habituelle pour juger si un site est facile à utiliser. C'est « correct, avec des améliorations nettes à faire ».

**Ce qui marche bien, à garder**
- Les terrains miniatures pour choisir son sport : on reconnaît son terrain sans avoir à lire.
- La ligne d'annonce façon feuille de match (division, chasuble, club, ville).
- Les bases techniques : tous les textes sont assez contrastés, et la console du navigateur n'affiche aucune erreur.

**Le plus gros problème** : sur une connexion lente, la page affichait « Impossible de charger les sports » pendant le chargement, avec un en-tête vide. Le site avait l'air cassé alors qu'il chargeait.

## Ce qui a été corrigé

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

## Ensuite : la sécurité des formulaires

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

## Ce qu'on a choisi de ne pas faire

- **Retirer les onglets des sports de l'accueil :** on les garde, c'est voulu.
- **Rendre cliquables les maillots des tuiles, ou montrer tous les postes sur les miniatures :** non. Les terrains restent comme ils sont.
- **Ajouter « Gratuit · Sans compte · Clubs vérifiés » sous les tuiles :** **à décider ensemble, Joel.** La relecture trouvait qu'un joueur ne sait pas si le site est gratuit, s'il faut un compte, ni que les clubs sont vérifiés (ils le sont, par un admin).
- **Bandeau « Pour toi » pour un joueur connecté, et alerte pour les nouvelles annonces :** ce seraient de nouvelles fonctions, donc plus tard.
- **Niveaux des titres de la page :** laissés comme ils sont.

## Pour essayer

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

Tout a été vérifié à 1280, 390, 375 et 320 pixels de large, en visiteur, joueur, club et admin. `npm test` passe (47 tests).

## Ce qui reste ouvert

- **Sans JavaScript du tout**, un formulaire envoyé mène à une page « Page ou donnée introuvable ». Les données restent protégées, mais la page n'aide pas la personne. C'est rare : il faudrait que le JavaScript ne se charge jamais.
- **Un tout petit saut de texte** (3 pixels) a lieu au tout début, quand la police Archivo arrive. Il existait avant et n'a rien à voir avec ces corrections.

## Les fichiers touchés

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
