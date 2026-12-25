// Le calendrier d'une équipe : ses événements, les réponses des joueurs, l'import de matchs et l'export vers un agenda.
// Les règles des champs et les fichiers sont dans backend/calendar.js.
const express = require('express');
const { requireMember } = require('../auth');
const { HttpError, bigId, choice } = require('../validate');
const { one, all } = require('../queries');
const { transaction } = require('../transaction');
const { teamAccess, shareTeamMessage } = require('../team-access');
const { eventData, kinds, fffURL, parseFixtures, iCalendar } = require('../calendar');

const BASE = '/teams/:teamId/events';
const ITEM = BASE + '/:eventId';
const FIELDS = 'id::text, kind, title, starts_at, ends_at, location, notes, cancelled_at, revision';

// Les événements de l'équipe, avec les réponses.
// Les réponses d'un ancien membre ne réapparaissent pas s'il revient dans l'équipe.
// called_up : les joueurs de la convocation envoyée (backend/convocations.js), ou null s'il n'y en a pas.
const readEvents = (db, teamId, { id = null, kind = null, active = false } = {}) => all(db, `
  SELECT ${FIELDS}, COALESCE((
    SELECT json_agg(json_build_object('account_id',a.account_id::text,'status',a.status) ORDER BY a.account_id)
    FROM mercasport_v2.event_attendance a
    JOIN mercasport_v2.active_team_members m ON m.membership_id=a.team_membership_id
    WHERE a.event_id=e.id AND (e.rescheduled_at IS NULL OR a.responded_at >= e.rescheduled_at)
  ),'[]') AS attendance, (
    SELECT COALESCE(json_agg(m.membership_id::text ORDER BY m.membership_id) FILTER (WHERE m.membership_id IS NOT NULL),'[]')
    FROM mercasport_v2.convocations c
    LEFT JOIN mercasport_v2.convocation_players p ON p.event_id=c.event_id AND p.sent
    LEFT JOIN mercasport_v2.active_team_members m ON m.membership_id=p.membership_id
    WHERE c.event_id=e.id AND c.sent GROUP BY c.event_id
  ) AS called_up
  FROM mercasport_v2.team_events e
  WHERE team_id=$1 AND ($2::bigint IS NULL OR e.id=$2) AND ($3::text IS NULL OR kind=$3)
    AND (NOT $4::boolean OR (cancelled_at IS NULL AND ends_at > now()))
  ORDER BY starts_at,e.id`, [teamId, id, kind, active]);

// Un seul événement. editable : refuse un événement annulé. revision : refuse si l'événement a changé depuis la lecture.
async function currentEvent(db, teamId, eventId, { editable = false, revision } = {}) {
  const [event] = await readEvents(db, teamId, { id: bigId(eventId) });
  if (!event) throw new HttpError(404, 'Événement introuvable.');
  if (editable && event.cancelled_at) throw new HttpError(409, 'Cet événement est annulé.');
  if (revision !== undefined && event.revision !== revision) throw new HttpError(409, 'Le calendrier a changé. Recharge la page.');
  return event;
}

const addEvents = (db, teamId, events) => all(db, `
  INSERT INTO mercasport_v2.team_events (team_id,kind,title,starts_at,ends_at,location,notes)
  SELECT $1,kind,title,starts_at,ends_at,location,notes
  FROM jsonb_to_recordset($2::jsonb)
    AS data(kind text,title text,starts_at timestamptz,ends_at timestamptz,location text,notes text)
  RETURNING ${FIELDS}`, [teamId, JSON.stringify(events)]);

// Importer un fichier de matchs, en deux temps : d'abord l'aperçu, puis la même demande avec « confirm ».
// Un match déjà au calendrier (même titre, même heure) est signalé et n'est pas ajouté.
// Le verrou d'équipe est repris à la confirmation : un autre import réalisé
// depuis l'aperçu ne crée pas de doublon et une annulation reste effective.
async function importMatches(db, teamId, { csv, confirm } = {}) {
  if (typeof confirm !== 'boolean') throw new HttpError(400, 'Vérifie la confirmation de l’import.');
  const events = parseFixtures(csv);
  const existing = await all(db, `
    SELECT title, starts_at FROM mercasport_v2.team_events
    WHERE team_id=$1 AND kind='MATCH' AND starts_at=ANY($2::timestamptz[])`,
  [teamId, events.map(event => event.starts_at)]);
  const key = event => new Date(event.starts_at).toISOString() + ' ' + event.title.normalize().trim().toLowerCase();
  const known = new Set(existing.map(key));
  for (const event of events) {
    event.duplicate = known.has(key(event));
    known.add(key(event));
  }
  const fresh = events.filter(event => !event.duplicate);
  if (confirm && fresh.length) await addEvents(db, teamId, fresh);
  return { events, created: confirm ? fresh.length : 0 };
}

module.exports = pool => {
  const router = express.Router();

  // Toutes ces routes commencent pareil : une transaction, puis les droits du compte sur l'équipe.
  // « work » fait le reste et renvoie la réponse. staff : réservé au responsable et aux entraîneurs.
  const withTeam = (req, staff, work) => transaction(pool, async db => {
    const team = await teamAccess(db, req.user, req.params.teamId, { staff, lock: req.method !== 'GET' });
    return work(db, team, req);
  });
  const route = (staff, work, status = 200) => [requireMember, async (req, res) => {
    res.status(status).json(await withTeam(req, staff, work));
  }];
  const forMembers = work => route(false, work);
  const forStaff = (work, status) => route(true, work, status);

  // L'événement de l'adresse, pour le modifier. La page renvoie la version (« revision ») qu'elle affichait.
  const eventToEdit = (db, team, req) =>
    currentEvent(db, team.id, req.params.eventId, { editable: true, revision: req.body?.revision });

  // ----- Le calendrier -----

  router.get(BASE, forMembers(async (db, team, req) => {
    const kind = choice(req.query, 'kind', 'Type d’événement', kinds, { optional: true });
    const info = await one(db, 'SELECT fff_url FROM mercasport_v2.teams WHERE id=$1', [team.id]);
    return { ...info, events: await readEvents(db, team.id, { kind, active: req.query.active === '1' }) };
  }));

  // Le même calendrier, dans un fichier pour l'agenda du téléphone.
  router.get(BASE + '.ics', requireMember, async (req, res) => {
    const file = await withTeam(req, false, async (db, team) => iCalendar(await all(db, `
      SELECT ${FIELDS}, calendar_uid, updated_at FROM mercasport_v2.team_events
      WHERE team_id=$1 ORDER BY starts_at,team_events.id`, [team.id])));
    res.attachment('mercasport.ics').type('text/calendar').send(file);
  });

  // Le lien vers la page de l'équipe sur le site de la fédération.
  router.put('/teams/:teamId/calendar/fff', forStaff(async (db, team, req) => {
    if (team.sport_code !== 'FOOTBALL') throw new HttpError(400, 'Le lien FFF est réservé au football.');
    const url = fffURL(req.body?.url);
    await db.query('UPDATE mercasport_v2.teams SET fff_url=$2 WHERE id=$1', [team.id, url]);
    return { fff_url: url };
  }));

  router.post(BASE + '/import', forStaff((db, team, req) => importMatches(db, team.id, req.body)));

  // ----- Un événement -----

  router.get(ITEM, forMembers(async (db, team, req) => ({
    event: await currentEvent(db, team.id, req.params.eventId),
  })));

  router.post(BASE, forStaff(async (db, team, req) => {
    const [event] = await addEvents(db, team.id, [eventData(req.body)]);
    return { event };
  }, 201));

  router.patch(ITEM, forStaff(async (db, team, req) => {
    const current = await eventToEdit(db, team, req);
    const data = eventData(req.body, {
      ...current,
      starts_at: new Date(current.starts_at).toISOString(),
      ends_at: new Date(current.ends_at).toISOString(),
    });
    // Après un changement d'horaire, les réponses déjà données ne comptent plus (rescheduled_at, lu par readEvents).
    const event = await one(db, `
      UPDATE mercasport_v2.team_events SET title=$3, starts_at=$4, ends_at=$5, location=$6, notes=$7,
        rescheduled_at=CASE WHEN starts_at<>$4 OR ends_at<>$5 THEN clock_timestamp() ELSE rescheduled_at END,
        updated_at=clock_timestamp(), revision=revision+1
      WHERE team_id=$1 AND id=$2 AND ($4 <= clock_timestamp() OR NOT EXISTS (
        SELECT 1 FROM mercasport_v2.match_scores WHERE event_id=$2 AND team_score IS NOT NULL
      )) RETURNING ${FIELDS}`,
    [team.id, current.id, data.title, data.starts_at, data.ends_at, data.location, data.notes]);
    if (!event) throw new HttpError(409, 'Retire le score avant de reporter ce match.');
    return { event };
  }));

  // Un événement annulé n'est pas effacé : il reste au calendrier, marqué comme annulé.
  router.post(ITEM + '/cancel', forStaff(async (db, team, req) => {
    const current = await eventToEdit(db, team, req);
    return {
      event: await one(db, `
        UPDATE mercasport_v2.team_events
        SET cancelled_at=clock_timestamp(), updated_at=clock_timestamp(), revision=revision+1
        WHERE team_id=$1 AND id=$2 RETURNING ${FIELDS}`, [team.id, current.id]),
    };
  }));

  // Répondre présent, absent ou peut-être.
  router.put(ITEM + '/attendance', forMembers(async (db, team, req) => {
    if (!team.membership_id) throw new HttpError(403, 'Seuls les joueurs et les entraîneurs peuvent répondre.');
    const event = await eventToEdit(db, team, req);
    if (Date.parse(event.ends_at) <= Date.now()) throw new HttpError(409, 'Cet événement est terminé.');
    const status = choice(req.body, 'status', 'Présence', ['COMING', 'NOT_COMING', 'MAYBE']);
    // Un match avec une convocation envoyée : seuls les joueurs convoqués répondent, par oui ou par non.
    if (event.called_up && team.role === 'PLAYER') {
      if (!event.called_up.includes(team.membership_id)) throw new HttpError(403, 'Tu n’es pas convoqué pour ce match.');
      if (status === 'MAYBE') throw new HttpError(400, 'Réponds « Présent » ou « Absent » à une convocation.', 'status');
    }
    await db.query(`
      INSERT INTO mercasport_v2.event_attendance (team_id,event_id,team_membership_id,account_id,status,responded_at)
      VALUES ($1,$2,$3,$4,$5,clock_timestamp())
      ON CONFLICT (event_id,account_id) DO UPDATE SET status=EXCLUDED.status,
        team_membership_id=EXCLUDED.team_membership_id, responded_at=clock_timestamp()`,
    [team.id, event.id, team.membership_id, req.user.id, status]);
    return { status };
  }));

  // Poster l'événement dans le groupe de l'équipe.
  router.post(ITEM + '/share', forStaff(async (db, team, req) => {
    const event = await currentEvent(db, team.id, req.params.eventId, { revision: req.body?.revision });
    return shareTeamMessage(db, team.id, req.user.id, { kind: 'EVENT', eventId: event.id, body: event.title });
  }, 201));

  return router;
};
