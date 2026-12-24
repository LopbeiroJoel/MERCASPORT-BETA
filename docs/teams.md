# Utiliser et maintenir les espaces d’équipe

## Essayer à plusieurs

Sur l’aperçu Vercel, ouvrir **Se connecter**, choisir un rôle fictif, puis **Mon espace équipe** dans le menu (les trois traits), ou « équipe » dans la recherche (la loupe). Les trois comptes de démonstration partagent le même club fictif. Le joueur et le club ont déjà une candidature acceptée. Une composition en 4-3-3 est visible dans le groupe.

L’aperçu est accessible aux détenteurs du lien. Sur deux appareils ou dans deux profils de navigateur distincts, choisir « Essayer comme joueur » pour le premier et « Essayer comme club » pour le second. Ouvrir **Messagerie privée** sur les deux appareils puis **Discuter** sur la même candidature. Pour le groupe, l’entraîneur et le joueur partagent déjà la même équipe. Les messages sont conservés dans le projet Neon de test. Chaque détenteur du lien peut reprendre ces rôles. Ne jamais utiliser de coordonnées ou de messages réels avec ces comptes.

Pour un essai local indépendant, utiliser `npm run demo`. Les identifiants fictifs s’affichent au démarrage. Cette base locale disparaît à l’arrêt du processus.

1. Comme club, ouvrir **Mon espace équipe** puis **Invitations**. L’adresse saisie désigne un compte existant. L’invitation apparaît dans l’application sans envoyer de courriel.
2. Comme entraîneur, ouvrir **Calendrier**, créer un match et le partager avec le groupe. Voir le [guide du calendrier et des résultats](calendar.md) pour l’import, les reports et les scores.
3. Comme joueur, ouvrir **Discussion de groupe**, suivre le lien vers le match et indiquer sa disponibilité.
4. Comme entraîneur, ouvrir **Compositions** et sélectionner le match. Enregistrer un brouillon puis vérifier côté joueur que la dernière version publiée reste inchangée. Partager la nouvelle composition une fois les titulaires choisis.
5. Pour le recrutement, ouvrir **Messagerie privée** avec le joueur et le club. Répondre à un message et tester le blocage. Celui-ci concerne toutes les candidatures du même binôme. Il ne concerne pas les messages du groupe.

## Rôles

La première équipe est créée à la constitution du dossier du club. La validation du sport et le mandat du club conditionnent les accès. Le responsable peut créer une autre équipe dans un sport validé. Un joueur conserve la limite existante d’une équipe active par sport.

| Action | Responsable du club | Entraîneur | Joueur |
|---|---|---|---|
| Nommer ou retirer un entraîneur | Oui | Non | Non |
| Inviter, approuver ou retirer un joueur | Oui | Oui | Non |
| Écrire dans le groupe et consulter les publications | Oui | Oui | Oui |
| Répondre à une convocation pour soi | Sans objet | Oui | Oui |
| Gérer les événements, les compositions et les résultats | Oui | Oui | Non |

Une invitation par lien permet de faire une demande de joueur. La personne voit le club, l’équipe et le sport avant de confirmer. Une approbation par le staff est nécessaire. Le secret figure dans le fragment de l’adresse et la base conserve son empreinte. Les invitations expirent après sept jours. Quitter une équipe invalide les liens émis avec cet ancien rôle.

## Frontières et contrats

- `backend/team-access.js` vérifie les accès dans la vue `mercasport_v2.active_team_members`. Les changements de membres et les publications prennent le verrou de l’équipe avant de relire les droits. Les identifiants bigint transitent en chaînes décimales.
- `GET /my/teams` donne les équipes, les compteurs non lus et les invitations reçues. `GET /teams/:teamId` ajoute l’effectif et, pour le staff, les demandes à traiter. Les coordonnées restent privées.
- `POST /teams/:teamId/invitations` accepte un rôle et une adresse, ou un lien joueur. `POST /team-invitations/:id/answer` traite l’invitation directe. La prévisualisation par `POST /team-invitations/preview` est indépendante de la demande volontaire par `POST /team-requests`. La réponse du staff passe par `POST /teams/:teamId/requests/:inviteId/:accountId`.
- `GET /my/conversations` donne les discussions privées autorisées, leur dernier message et les non-lus. Chaque accès revérifie la candidature acceptée et le binôme de comptes. Aucun droit de lecture des conversations privées n’est attribué à un administrateur ou à un entraîneur du seul fait de son rôle.
- Les chemins `/applications/:id/messages` et `/teams/:teamId/messages` acceptent GET avec un seul curseur `before` ou `after` et POST avec `body`, `reply_to` et `client_id`. Ces deux derniers champs sont facultatifs. L’UUID du navigateur évite de dupliquer un envoi lors d’une nouvelle tentative. Chaque page contient au plus 50 messages. Le client vérifie les nouveautés toutes les cinq secondes lorsque la discussion est visible.
- `POST …/messages/read` avance le dernier message lu, sans retour arrière. `PUT /applications/:id/messages/block` suspend les envois dans les deux sens. La lecture de l’historique reste soumise aux droits habituels. Les textes sont conservés dans PostgreSQL. Il n’y a ni pièce jointe ni chiffrement de bout en bout.
- `POST /teams/:teamId/share-calendar` envoie un accès à l’agenda. Les publications utilisent les références du match et de l’équipe. Le fil reste dépourvu de copie des feuilles nominatives. Les nouvelles adhésions ouvrent uniquement les messages postérieurs à leur date de début.
- `GET` et `PUT /teams/:teamId/events/:eventId/lineup` séparent les brouillons de la dernière fiche publiée. Le serveur contrôle les places et l’appartenance à l’effectif. Si la révision change, il renvoie 409. Relire la fiche avant de la modifier.
- Les limites anti-abus sont fixées dans `backend/limits.js` à 60 opérations d’invitation ou de demande par compte et par heure, et 90 envois de chat par compte et par minute. La taille d’un message est limitée à 2 000 caractères.

## Vérifier

`npm test` utilise PGlite. Pour tester plusieurs connexions PostgreSQL, `npm run test:postgres` lance puis arrête un conteneur temporaire avec l’image locale `postgres:18-alpine`. Aucun accès à la base du projet n’est nécessaire. Les déploiements de production et le schéma de la V1 restent séparés de l’aperçu.
