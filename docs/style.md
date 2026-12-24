# Style de MercaSport : ce qu'on évite, et ce qui bouge

À lire avant de toucher à une page. Les deux listes viennent de deux vidéos de Nelson Louis sur TikTok :
« 20 signes que ton site a été fait par l'IA » et « 10 transitions que l'IA ne te fera jamais si tu ne les demandes pas ».

## Les 20 signes d'un site fait par l'IA : à ne pas ajouter

1. Des flèches dans les liens et les boutons
2. Des petits points entre les mots
3. Des surtitres au-dessus des titres
4. Un fond crème
5. Un seul mot en italique dans un titre
6. Des étincelles, ou des emojis en décoration
7. Tout dans des cartes
8. Le mot « simple »
9. Des sections numérotées
10. Un rond vert qui clignote
11. Un halo flou
12. Une police à empattements à la mode
13. Une bordure colorée à gauche d'un bloc
14. Trois blocs identiques côte à côte
15. Des pastilles partout
16. Le mot « vrai »
17. Des chiffres inventés
18. Des phrases de deux mots
19. Des blocs qui apparaissent quand on fait défiler la page
20. L'effet pixel

Une exception, choisie par Thomas et Joel : le M du logo est en points lumineux, comme un tableau de score.
On garde les points pour le logo seulement.

## Les 10 transitions, et où elles sont

Le code est dans `frontend/js/motion.js` et `frontend/js/favoris.js`, les styles dans `frontend/css/motion.css`.

| Transition | Où | Fonction |
|---|---|---|
| L'interrupteur qui s'étire | profil, « Me prévenir par e-mail » | classe `switch` |
| Maintenir pour confirmer | profil, « Maintenir pour supprimer mon compte » | `holdToConfirm` |
| Le bouton magnétique | les grands boutons orange qui sont des liens | `startMagnets` |
| L'onglet glissant | les onglets des sports | `slideTab` |
| Le chargement qui passe le relais | les listes d'annonces, si la réponse tarde | `loadingList` |
| Le bouton qui devient une barre | tous les formulaires, si l'envoi tarde | `showSending` |
| Le menu qui sait d'où il vient | le menu du téléphone | `menuFrom` |
| La recherche qui s'ouvre | la loupe, au bout des onglets des sports | `unfoldSearch` |
| La bulle qui penche selon la vitesse | le terrain d'un sport, à la souris | `tiltBubble` |
| Le cœur liquide | garder une annonce en favori | `heartButton` |
| Le ballon qui fait la passe | l'inscription, d'une étape à l'autre | `drawPlay`, dans `frontend/js/passe.js` |

**Règles**
- Un mouvement répond à une action de la personne. Rien ne bouge tout seul.
- Tout marche aussi au clavier et au doigt.
- Si la personne a demandé moins d'animations dans son système (`prefers-reduced-motion`), rien ne bouge.
- `npm run demo:lent` ralentit les réponses, pour voir le chargement et le bouton qui devient une barre.

## L'inscription : une action en trois passes

Les pages d'inscription racontent une action de jeu, vue d'en haut comme les autres terrains du site :
la chasuble **@** (l'e-mail) passe à la chasuble **\*\*\*** (le mot de passe), qui passe à la chasuble **CV** (le profil). Le profil enregistré, c'est le but.

- Le ballon est sur l'étape en cours. Il part quand la personne envoie quelque chose, et revient à l'e-mail si le lien a expiré.
- Le terrain est celui du sport d'où l'on vient (l'annonce ou l'onglet regardé). Sinon, c'est le football.
- Sur ordinateur, le terrain est debout, à droite du formulaire. Sur téléphone, il est couché, au-dessus.
- C'est un dessin (`aria-hidden`) : les textes de la page doivent toujours suffire à comprendre où l'on en est.
- « Joueur » est une chasuble, « club » en est trois. Une chasuble s'allume aussi pour chaque règle du mot de passe respectée.

Le code est dans `frontend/js/passe.js`, les styles dans `frontend/css/inscription.css`.
