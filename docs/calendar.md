# Calendrier et résultats de l’équipe

Le responsable du club et les entraîneurs peuvent ajouter, modifier, annuler ou partager un événement dans le groupe. Les joueurs et les entraîneurs indiquent leur propre disponibilité. Les réponses et l’agenda sont réservés aux membres actifs. Au football, le staff peut aussi convoquer les joueurs d’un match : voir le [guide des équipes](teams.md). Les contrôles utilisent le mandat du club, sa validation dans le sport et l’appartenance à l’équipe.

## Ajouter les matchs d’une saison

Dans **Calendrier**, ouvrir **Importer des matchs**, télécharger le modèle, remplacer les exemples puis ouvrir le fichier ou coller son contenu. Vérifier les lignes avant de confirmer l’import.

```csv
date;debut;fin;titre;lieu
2027-09-11;18:00;20:00;Colmar - Mulhouse;Stade A
2027-09-18;14:00;16:00;Strasbourg - Colmar;"Stade B; terrain 2"
```

- Utiliser du CSV UTF-8 séparé par des points-virgules. Garder l’en-tête et les cinq colonnes, même si le lieu reste vide.
- Prévoir une rencontre par ligne, de 1 à 100 matchs par envoi. Le serveur limite le corps JSON à 20 Kio. Découper les gros fichiers en plusieurs lots.
- Saisir les heures de Paris sur une même date, au format 24 heures. Les horaires ambigus ou inexistants pendant les changements d’heure bloquent tout le lot. Pour une rencontre à cheval sur deux dates, utiliser **Créer un événement**. La saisie manuelle et l’affichage suivent le fuseau de l’appareil.
- L’import ignore un match dont l’équipe, l’heure de début et le titre correspondent déjà, même après annulation. Il revérifie les doublons à la confirmation. Pour un report, modifier la fiche existante afin de garder sa composition et les liens déjà partagés.

### Football et FFF

Le staff peut enregistrer le lien HTTPS d’une page de la FFF, de sa ligue ou de son district sur `fff.fr` ou ses sous-domaines. Pour le retirer, effacer l’adresse et enregistrer. L’application ouvre le lien dans le navigateur. Elle ne contacte aucun serveur fédéral en arrière-plan.

La FFF présente ses propres calendriers dans [myFFF](https://www.fff.fr/680-application-myfff.html) et [MyCoach by FFF](https://www.fff.fr/410-mycoach-by-fff.html). Ces présentations ne documentent pas d’accès automatique pour une application tierce. Le modèle CSV est propre à MercaSport. Toute synchronisation future nécessitera une source autorisée et des identifiants de rencontre stables pour reconnaître les reports.

### Agenda personnel

**Exporter l’agenda (.ics)** télécharge un instantané privé au format [iCalendar, RFC 5545](https://www.rfc-editor.org/rfc/rfc5545). Le fichier contient les dates, titres, consignes, lieux et annulations. Il exclut les réponses, les compositions et les résultats. Après un changement, télécharger à nouveau l’agenda. Le traitement des mises à jour dépend de l’application qui importe le fichier. Un ancien membre ne peut plus télécharger l’agenda, mais il garde les fichiers déjà téléchargés.

## Résultats

La rubrique **Score du match** apparaît après le début du match, sauf annulation. Les membres voient le résultat enregistré. Le staff peut le saisir, le corriger ou le retirer. Le volley se compte en sets, le basket en points, le football et le handball en buts.

Au football, les attributions sont facultatives. Pour chaque but de l’équipe, on peut renseigner son auteur, son passeur, ou les deux. Ces deux joueurs doivent être distincts et actifs dans cette équipe. Un départ masque les attributions du membre concerné. Le résultat ne modifie aucun CV et ne déclenche aucun message.

## Contrats HTTP

Toutes les routes exigent une session vérifiée. Le préfixe commun est `/teams/:teamId`. Les identifiants d’événement et de rattachement à une équipe sont transmis en chaînes décimales.

| Méthode et chemin | Fonction |
| --- | --- |
| `GET /events` | Liste chronologique et `fff_url`. Les paramètres `kind=MATCH` et `active=1` limitent les résultats par type et aux événements non annulés en cours ou à venir. |
| `GET /events/:eventId` | Détail et réponses des membres actifs. `called_up` donne les joueurs de la convocation envoyée, ou `null`. |
| `POST /events` | Création avec `kind`, `title`, `starts_at` et `ends_at`. `location` et `notes` sont facultatifs. Les dates ISO comportent un fuseau explicite. |
| `PATCH /events/:eventId` | Modification partielle. Le type reste fixe. Un changement d’horaire exige de nouvelles réponses de présence. Retirer un éventuel résultat avant de reporter à une date future. |
| `POST /events/:eventId/cancel` | Annulation définitive conservée dans le calendrier. |
| `PUT /events/:eventId/attendance` | Statut personnel `COMING`, `NOT_COMING` ou `MAYBE` jusqu’à la fin de l’événement. Une fois la convocation envoyée, un joueur non convoqué reçoit `403`, et `MAYBE` est refusé aux joueurs convoqués. |
| `POST /events/:eventId/share` | Lien vers l’événement dans la discussion de l’équipe. |
| `POST /events/import` | Corps `{csv, confirm}`. Utiliser `false` pour l’aperçu puis `true` pour l’écriture transactionnelle. |
| `PUT /calendar/fff` | Champ `url` pour enregistrer le lien ou chaîne vide pour le retirer. |
| `GET /events.ics` | Téléchargement privé du calendrier. |
| `GET /events/:eventId/score` | Fiche `{revision, score}`. La valeur `null` signifie que le score est absent. |
| `PUT /events/:eventId/score` | Révision du résultat obligatoire. `score` contient `team`, `opponent` et éventuellement `goals`, ou vaut `null` pour un retrait. Chaque élément de `goals` utilise les identifiants de rattachement `scorer` et `assist`. |

Les types d’événements sont `MATCH`, `TRAINING` et `OTHER`. L’interface envoie la `revision` de la fiche consultée lors des modifications, réponses, annulations et partages. Les événements et leurs résultats ont des révisions indépendantes. En cas de conflit, le serveur répond `409` et il faut relire la fiche. Le retrait d’un score conserve sa révision.

Les tests `node --test tests/calendar.test.js tests/scores.test.js` utilisent les migrations de l’application et une base PGlite temporaire.
