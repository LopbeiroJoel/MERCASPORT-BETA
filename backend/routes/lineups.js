const express = require('express');
const { requireLogin, requireVerified } = require('../auth');
const { HttpError, bigId } = require('../validate');
const { transaction } = require('../transaction');
const { teamAccess, shareTeamMessage } = require('../team-access');
const { formations, validateLineup } = require('../lineups');

const PATH = '/teams/:teamId/events/:eventId/lineup';

// Le verrou du match protège aussi la toute première création, avant qu’une
// ligne existe dans lineups. L’annulation et les éditions sont sérialisées.
async function matchAccess(db, req, edit) {
  const teamId = bigId(req.params.teamId);
  const eventId = bigId(req.params.eventId);
  const team = await teamAccess(db, req.user, teamId, { staff: edit, lock: edit });
  const { rows } = await db.query(`
    SELECT id FROM mercasport_v2.team_events
    WHERE team_id=$1 AND id=$2 AND kind='MATCH' AND cancelled_at IS NULL
    FOR ${edit ? 'UPDATE' : 'SHARE'}`, [teamId, eventId]);
  if (!rows.length) throw new HttpError(404, 'Ce match est indisponible.');
  return { teamId, eventId, sport: team.sport_code, staff: team.staff };
}

async function readLineup(db, { eventId, staff, sport }) {
  const options = formations(sport);
  const { rows: [sheet] } = await db.query(`
    SELECT revision, formation, published_revision, published_formation
    FROM mercasport_v2.lineups WHERE event_id=$1`, [eventId]);
  if (!sheet || (!staff && !sheet.published_revision)) return { formations: options, lineup: null };
  const published = !staff || sheet.revision === sheet.published_revision;
  const revision = published ? sheet.published_revision : sheet.revision;
  const formation = (published ? sheet.published_formation : sheet.formation) || options[0].code;
  const layout = options.find(option => option.code === formation);
  const starters = Array(layout.slots.length).fill(null);
  const bench = [];
  const { rows } = await db.query(`
    SELECT e.slot, e.starter, m.membership_id::text AS membership
    FROM mercasport_v2.lineup_entries e
    JOIN mercasport_v2.active_team_members m ON m.membership_id=e.team_membership_id
    WHERE e.event_id=$1 AND e.published=$2
      AND m.started_at <= now()
    ORDER BY e.slot`, [eventId, published]);
  for (const entry of rows) {
    if (entry.starter && entry.slot <= starters.length) starters[entry.slot - 1] = entry.membership;
    else bench.push(entry.membership);
  }
  return { formations: options, lineup: { formation, revision, published, starters, bench } };
}

async function saveLineup(db, { eventId, teamId, sport }, body) {
  const { revision, formation, entries, publish } = validateLineup(sport, body);
  const { rows } = await db.query('SELECT revision FROM mercasport_v2.lineups WHERE event_id=$1', [eventId]);
  if ((rows[0]?.revision ?? 0) !== revision) {
    throw new HttpError(409, 'La composition a changé. Recharge-la avant de la modifier.');
  }
  await db.query(`
    INSERT INTO mercasport_v2.lineups AS l
      (event_id, team_id, sport_code, revision, formation, published_revision, published_formation)
    VALUES ($1, $2, $3, $4, $5, CASE WHEN $6 THEN $4::int END, CASE WHEN $6 THEN $5::text END)
    ON CONFLICT (event_id) DO UPDATE SET
      revision=excluded.revision, formation=excluded.formation,
      published_revision=coalesce(excluded.published_revision,l.published_revision),
      published_formation=coalesce(excluded.published_formation,l.published_formation)`,
  [eventId, teamId, sport, revision + 1, formation, publish]);
  // Enregistrer un brouillon ne remplace jamais la feuille visible du groupe.
  await db.query('DELETE FROM mercasport_v2.lineup_entries WHERE event_id=$1 AND ($2 OR NOT published)',
    [eventId, publish]);
  const inserted = await db.query(`
    INSERT INTO mercasport_v2.lineup_entries
      (event_id, team_id, sport_code, team_membership_id, account_id, slot, starter, position_code, published)
    SELECT $1, m.team_id, m.sport_code, m.id, m.account_id, e.slot, e.position IS NOT NULL, p.v2_code, $3
    FROM jsonb_to_recordset($4::jsonb) AS e(membership bigint, slot integer, position text)
    JOIN mercasport_v2.team_memberships m ON m.id=e.membership AND m.team_id=$2
    JOIN public.users a ON a.id=m.account_id AND NOT a.is_blocked AND a.email_verified_at IS NOT NULL
    JOIN public.players player ON player.user_id=m.account_id
    LEFT JOIN mercasport_v2.position_aliases p ON p.v2_sport=m.sport_code AND p.code=e.position
    WHERE m.role='PLAYER' AND m.ended_at IS NULL AND m.started_at <= now()
      AND (e.position IS NULL OR p.v2_code IS NOT NULL)
    ORDER BY m.id FOR SHARE OF m, a
    RETURNING slot`, [eventId, teamId, publish, JSON.stringify(entries)]);
  if (inserted.rows.length !== entries.length) {
    throw new HttpError(400, 'Choisis uniquement des joueurs actifs de cette équipe.');
  }
  return publish;
}

module.exports = pool => {
  const router = express.Router();
  router.get(PATH, requireLogin, requireVerified, async (req, res) => {
    res.json(await transaction(pool, async db => readLineup(db, await matchAccess(db, req, false))));
  });
  router.put(PATH, requireLogin, requireVerified, async (req, res) => {
    const data = await transaction(pool, async db => {
      const match = await matchAccess(db, req, true);
      const publish = await saveLineup(db, match, req.body);
      if (publish) {
        // Le groupe reçoit un lien, sans conserver de nom ni de copie de la feuille.
        await shareTeamMessage(db, match.teamId, req.user.id, {
          kind: 'LINEUP', eventId: match.eventId, body: 'Composition publiée.',
        });
      }
      return readLineup(db, match);
    });
    res.json(data);
  });
  return router;
};
