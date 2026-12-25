const { HttpError, bigId } = require('./validate');

const TEAM = `SELECT team_id::text AS id, club_id::text, club_name, sport_code, name, role,
                    role IN ('MANAGER','COACH') AS staff, membership_id::text, started_at
             FROM mercasport_v2.active_team_members WHERE account_id=$1`;

async function teamAccess(db, user, teamId, { staff = false, lock = false } = {}) {
  const values = [user.id, bigId(teamId)];
  // Sérialiser une sortie et une écriture dans le groupe. Toujours relire les
  // droits après l'attente, pour éviter de réutiliser un ancien rattachement.
  if (lock) await db.query('SELECT id FROM mercasport_v2.teams WHERE id=$1 FOR UPDATE', [values[1]]);
  const { rows } = await db.query(TEAM + " AND team_id=$2 ORDER BY role LIMIT 1", values);
  if (!rows.length) throw new HttpError(404, 'Équipe indisponible.');
  if (staff && !rows[0].staff) throw new HttpError(403, 'Action réservée au staff.');
  return rows[0];
}

// Le match d'une équipe, pour sa convocation et sa composition. edit : pour le modifier, réservé au staff.
// Le verrou du match protège aussi la toute première création, avant qu'une ligne existe :
// l'annulation et les éditions passent l'une après l'autre.
async function matchAccess(db, req, edit) {
  const teamId = bigId(req.params.teamId);
  const eventId = bigId(req.params.eventId);
  const team = await teamAccess(db, req.user, teamId, { staff: edit, lock: edit });
  const { rows } = await db.query(`
    SELECT title, starts_at FROM mercasport_v2.team_events
    WHERE team_id=$1 AND id=$2 AND kind='MATCH' AND cancelled_at IS NULL
    FOR ${edit ? 'UPDATE' : 'SHARE'}`, [teamId, eventId]);
  if (!rows.length) throw new HttpError(404, 'Ce match est indisponible.');
  return { teamId, eventId, sport: team.sport_code, staff: team.staff, club: team.club_name, ...rows[0] };
}

async function groupThread(db, teamId, accountId) {
  await db.query(`INSERT INTO mercasport_v2.conversations (team_id,team_kind)
    VALUES ($1,'GROUP') ON CONFLICT DO NOTHING`, [teamId]);
  const { rows: [thread] } = await db.query(`SELECT id::text FROM mercasport_v2.conversations
    WHERE team_id=$1 AND team_kind='GROUP' FOR UPDATE`, [teamId]);
  await db.query(`INSERT INTO mercasport_v2.conversation_participants (conversation_id,account_id)
    VALUES ($1,$2) ON CONFLICT DO NOTHING`, [thread.id, accountId]);
  return thread.id;
}

// Le partage et la fiche métier sont validés dans la même transaction.
async function shareTeamMessage(db, teamId, accountId, { kind, eventId, body }) {
  await teamAccess(db, { id: accountId }, teamId, { staff: true });
  const conversation = await groupThread(db, teamId, accountId);
  const { rows } = await db.query(`INSERT INTO mercasport_v2.messages
    (conversation_id,team_id,sender_account_id,kind,event_id,body,created_at)
    VALUES ($1,$2,$3,$4,$5,$6,clock_timestamp()) RETURNING id::text`,
  [conversation, teamId, accountId, kind, eventId, body]);
  return rows[0];
}

module.exports = { TEAM, teamAccess, matchAccess, groupThread, shareTeamMessage };
