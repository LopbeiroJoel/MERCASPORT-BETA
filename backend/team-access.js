// Qui a le droit de voir ou de modifier une équipe, un match ou un groupe.
// Ces fonctions reçoivent « db » : le client de la transaction en cours, pour que leurs verrous tiennent jusqu'à la fin.
const { HttpError, bigId } = require('./validate');
const { one } = require('./queries');

// Les équipes d'un compte ($1), avec son rôle dans chacune.
const TEAM = `SELECT team_id::text AS id, club_id::text, club_name, sport_code, name, role,
                    role IN ('MANAGER','COACH') AS staff, membership_id::text, started_at
             FROM mercasport_v2.active_team_members WHERE account_id=$1`;

// staff : réservé au responsable et aux entraîneurs. lock : la demande va écrire dans l'équipe.
async function teamAccess(db, user, teamId, { staff = false, lock = false } = {}) {
  const values = [user.id, bigId(teamId)];
  // Sérialiser une sortie et une écriture dans le groupe. Toujours relire les
  // droits après l'attente, pour éviter de réutiliser un ancien rattachement.
  if (lock) await db.query('SELECT id FROM mercasport_v2.teams WHERE id=$1 FOR UPDATE', [values[1]]);
  const team = await one(db, TEAM + ' AND team_id=$2 ORDER BY role LIMIT 1', values);
  if (!team) throw new HttpError(404, 'Équipe indisponible.');
  if (staff && !team.staff) throw new HttpError(403, 'Action réservée au staff.');
  return team;
}

// Le match d'une équipe, pour sa convocation, sa composition et son score.
// edit : pour le modifier, réservé au staff. started : seulement un match déjà commencé.
// Le verrou du match protège aussi la toute première création, avant qu'une ligne existe :
// l'annulation et les éditions passent l'une après l'autre.
async function matchAccess(db, req, edit, { started = false } = {}) {
  const teamId = bigId(req.params.teamId);
  const eventId = bigId(req.params.eventId);
  const team = await teamAccess(db, req.user, teamId, { staff: edit, lock: edit });
  const match = await one(db, `
    SELECT title, starts_at FROM mercasport_v2.team_events
    WHERE team_id=$1 AND id=$2 AND kind='MATCH' AND cancelled_at IS NULL
      AND (NOT $3 OR starts_at<=clock_timestamp())
    FOR ${edit ? 'UPDATE' : 'SHARE'}`, [teamId, eventId, started]);
  if (!match) throw new HttpError(404, 'Ce match est indisponible.');
  return { teamId, eventId, sport: team.sport_code, staff: team.staff, club: team.club_name, ...match };
}

// La discussion de groupe d'une équipe, créée si elle n'existe pas encore. Renvoie son identifiant.
async function groupThread(db, teamId, accountId) {
  await db.query(`INSERT INTO mercasport_v2.conversations (team_id,team_kind)
    VALUES ($1,'GROUP') ON CONFLICT DO NOTHING`, [teamId]);
  const thread = await one(db, `SELECT id::text FROM mercasport_v2.conversations
    WHERE team_id=$1 AND team_kind='GROUP' FOR UPDATE`, [teamId]);
  await db.query(`INSERT INTO mercasport_v2.conversation_participants (conversation_id,account_id)
    VALUES ($1,$2) ON CONFLICT DO NOTHING`, [thread.id, accountId]);
  return thread.id;
}

// Écrit dans le groupe un message qui renvoie vers une fiche (un événement, une composition, le calendrier).
// Le partage et la fiche métier sont validés dans la même transaction.
async function shareTeamMessage(db, teamId, accountId, { kind, eventId, body }) {
  await teamAccess(db, { id: accountId }, teamId, { staff: true });
  const conversation = await groupThread(db, teamId, accountId);
  return one(db, `INSERT INTO mercasport_v2.messages
    (conversation_id,team_id,sender_account_id,kind,event_id,body,created_at)
    VALUES ($1,$2,$3,$4,$5,$6,clock_timestamp()) RETURNING id::text`,
  [conversation, teamId, accountId, kind, eventId, body]);
}

module.exports = { TEAM, teamAccess, matchAccess, groupThread, shareTeamMessage };
