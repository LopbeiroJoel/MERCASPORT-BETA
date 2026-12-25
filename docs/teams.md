# Utiliser et maintenir les espaces d’équipe

## Essayer à plusieurs

Sur l’aperçu Vercel, ouvrir **Se connecter**, choisir un rôle fictif, puis **Mon espace équipe** dans le menu (les trois traits), ou « équipe » dans la recherche (la loupe). Les trois comptes de démonstration partagent le même club fictif. Le joueur et le club ont déjà une candidature acceptée. Une composition en 4-3-3 est visible dans le groupe.

L’aperçu est accessible aux détenteurs du lien. Sur deux appareils ou dans deux profils de navigateur distincts, choisir « Essayer comme joueur » pour le premier et « Essayer comme club » pour le second. Ouvrir **Messagerie privée** sur les deux appareils puis **Discuter** sur la même candidature. Pour le groupe, l’entraîneur et le joueur partagent déjà la même équipe. Les messages sont conservés dans le projet Neon de test. Chaque détenteur du lien peut reprendre ces rôles. Ne jamais utiliser de coordonnées ou de messages réels avec ces comptes.

Pour un essai local indépendant, utiliser `npm run demo`. Les identifiants fictifs s’affichent au démarrage. Le club multisport y a une équipe de basket, une de volley et une de handball, chacune avec un match et une composition déjà partagée. Cette base locale disparaît à l’arrêt du processus.

1. Comme club, ouvrir **Mon espace équipe** puis **Invitations**. L’adresse saisie désigne un compte existant. L’invitation apparaît dans l’application sans envoyer de courriel.
2. Comme entraîneur, ouvrir **Calendrier**, créer un match et le partager avec le groupe. Voir le [guide du calendrier et des résultats](calendar.md) pour l’import, les reports et les scores.
3. Comme joueur, ouvrir **Discussion de groupe**, suivre le lien vers le match et indiquer sa disponibilité.
4. Comme entraîneur, ouvrir **Convocations et compositions** (**Compositions** dans les autres sports) et choisir le deuxième match. Cocher les joueurs, donner l’heure et le lieu de rendez-vous, puis envoyer la convocation. En local, l’e-mail du joueur s’affiche dans le terminal. Comme joueur, ouvrir le même match et répondre.
5. Choisir les titulaires parmi les convoqués. Enregistrer un brouillon puis vérifier côté joueur que la dernière version publiée reste inchangée. Partager la nouvelle composition une fois les titulaires choisis.
6. Pour le recrutement, ouvrir **Messagerie privée** avec le joueur et le club. Répondre à un message et tester le blocage. Celui-ci concerne toutes les candidatures du même binôme. Il ne concerne pas les messages du groupe.

## Rôles

La première équipe est créée à la constitution du dossier du club. La validation du sport et le mandat du club conditionnent les accès. Le responsable peut créer une autre équipe dans un sport validé. Un joueur conserve la limite existante d’une équipe active par sport.

| Action | Responsable du club | Entraîneur | Joueur |
|---|---|---|---|
| Nommer ou retirer un entraîneur | Oui | Non | Non |
| Inviter, approuver ou retirer un joueur | Oui | Oui | Non |
| Écrire dans le groupe et consulter les publications | Oui | Oui | Oui |
| Répondre à un événement pour soi | Sans objet | Oui | Oui, sauf à un match où il n’est pas convoqué |
| Gérer les événements, les convocations, les compositions et les résultats | Oui | Oui | Non |

Une invitation par lien permet de faire une demande de joueur. La personne voit le club, l’équipe et le sport avant de confirmer. Une approbation par le staff est nécessaire. Le secret figure dans le fragment de l’adresse et la base conserve son empreinte. Les invitations expirent après sept jours. Quitter une équipe invalide les liens émis avec cet ancien rôle.

## La convocation d’un match de football

Le staff coche les joueurs, donne l’heure et le lieu de rendez-vous, et peut ajouter un message. Un brouillon reste au staff. L’envoi montre la liste à toute l’équipe et écrit un e-mail aux joueurs convoqués qui ont gardé leurs alertes.

| Ce que le staff envoie | Qui reçoit un e-mail |
|---|---|
| La première convocation | Tous les convoqués |
| Un rendez-vous, un message ou un horaire de match différent | Tous les convoqués |
| Un joueur en plus | Lui seul |
| Un joueur en moins, ou la même convocation | Personne |

- Le site donne au staff les noms à prévenir lui-même : un joueur retiré de la liste, un joueur qui a déjà reçu trois e-mails en 24 heures pour ce match, ou un e-mail refusé par le service d’envoi.
- Aucun e-mail ne part une fois le match commencé, ni quand un match est déplacé ou annulé. Après un changement d’horaire, le staff voit un rappel et le joueur lit « À confirmer par le club » à la place de l’heure de rendez-vous, jusqu’au prochain envoi.
- Un joueur convoqué répond « Présent » ou « Absent ». Un joueur non convoqué voit la liste mais ne répond pas. Les entraîneurs répondent comme avant, dans le calendrier.
- Dans la composition, les titulaires sont choisis parmi les convoqués et les autres convoqués sont remplaçants. Le poste d’un titulaire retiré de la convocation devient libre. Un titulaire qui a répondu « Absent » est signalé au staff, qui peut quand même partager.

## La composition d’un match

Le staff choisit un joueur pour chaque poste. La liste montre qui est déjà titulaire ou remplaçant, car choisir un joueur échange sa place avec celui qu’il remplace.

| Le joueur choisi | Celui qu’il remplace |
|---|---|
| Titulaire à un autre poste | Prend ce poste |
| Remplaçant | Devient remplaçant |
| Hors de la feuille | Sort de la feuille |

Au football, les remplaçants sont tous les autres convoqués. Au basket, au volley et au handball, le staff les coche.

## Frontières et contrats

- `backend/team-access.js` vérifie les accès dans la vue `mercasport_v2.active_team_members`. Les changements de membres et les publications prennent le verrou de l’équipe avant de relire les droits. Les identifiants bigint transitent en chaînes décimales.
- `GET /my/teams` donne les équipes, les compteurs non lus et les invitations reçues. `GET /teams/:teamId` ajoute l’effectif et, pour le staff, les demandes à traiter et le poste principal de chaque joueur. Les coordonnées restent privées.
- `POST /teams/:teamId/invitations` accepte un rôle et une adresse, ou un lien joueur. `POST /team-invitations/:id/answer` traite l’invitation directe. La prévisualisation par `POST /team-invitations/preview` est indépendante de la demande volontaire par `POST /team-requests`. La réponse du staff passe par `POST /teams/:teamId/requests/:inviteId/:accountId`.
- `GET /my/conversations` donne les discussions privées autorisées, leur dernier message et les non-lus. Chaque accès revérifie la candidature acceptée et le binôme de comptes. Aucun droit de lecture des conversations privées n’est attribué à un administrateur ou à un entraîneur du seul fait de son rôle.
- Les chemins `/applications/:id/messages` et `/teams/:teamId/messages` acceptent GET avec un seul curseur `before` ou `after` et POST avec `body`, `reply_to` et `client_id`. Ces deux derniers champs sont facultatifs. L’UUID du navigateur évite de dupliquer un envoi lors d’une nouvelle tentative. Chaque page contient au plus 50 messages. Le client vérifie les nouveautés toutes les cinq secondes lorsque la discussion est visible.
- `POST …/messages/read` avance le dernier message lu, sans retour arrière. `PUT /applications/:id/messages/block` suspend les envois dans les deux sens. La lecture de l’historique reste soumise aux droits habituels. Les textes sont conservés dans PostgreSQL. Il n’y a ni pièce jointe ni chiffrement de bout en bout.
- `POST /teams/:teamId/share-calendar` envoie un accès à l’agenda. Les publications utilisent les références du match et de l’équipe. Le fil reste dépourvu de copie des feuilles nominatives. Les nouvelles adhésions ouvrent uniquement les messages postérieurs à leur date de début.
- `GET` et `PUT /teams/:teamId/events/:eventId/convocation` lisent et enregistrent la convocation d’un match de football. Le staff lit la dernière version, l’équipe la dernière version envoyée. Le corps contient `revision`, `players` (identifiants de rattachement), `meets_at`, `place`, `message` et `send` (`false` pour un brouillon). La réponse contient `convocation`, `sent_to` (le nombre de joueurs qui viennent de la recevoir) et `to_warn` (ceux que le staff doit prévenir). Si la révision change, le serveur renvoie 409.
- `GET` et `PUT /teams/:teamId/events/:eventId/lineup` séparent les brouillons de la dernière fiche publiée. Le serveur contrôle les places et l’appartenance à l’effectif. Si la révision change, il renvoie 409. Relire la fiche avant de la modifier. Au football, `bench` est ignoré : les remplaçants viennent de la convocation, qui doit être envoyée avant de partager la composition.
- Les limites anti-abus sont fixées dans `backend/limits.js` à 60 opérations d’invitation ou de demande par compte et par heure, et 90 envois de chat par compte et par minute. La taille d’un message est limitée à 2 000 caractères.

## Vérifier

`npm test` utilise PGlite. Pour tester plusieurs connexions PostgreSQL, `npm run test:postgres` lance puis arrête un conteneur temporaire avec l’image locale `postgres:18-alpine`. Aucun accès à la base du projet n’est nécessaire. Les déploiements de production et le schéma de la V1 restent séparés de l’aperçu.
