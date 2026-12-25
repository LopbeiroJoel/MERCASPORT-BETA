// La composition d'un match : la formation, les titulaires et les remplaçants. Les règles sont dans backend/lineups.js.
// Le staff prépare un brouillon. L'équipe ne voit que la dernière composition partagée (« published »).
const express = require('express');
const { requireMember } = require('../auth');
const { HttpError } = require('../validate');
const { one, all } = require('../queries');
const { transaction } = require('../transaction');
const { matchAccess, shareTeamMessage } = require('../team-access');
const { formations, validateLineup } = require('../lineups');
const { readConvocation } = require('../convocations');

const PATH = '/teams/:teamId/events/:eventId/lineup';

// La feuille du match : la dernière version pour le staff, la dernière partagée pour les joueurs. null s'il n'y en a pas.
async function readLineup(db, { eventId, staff, sport }) {
  const options = formations(sport);
  const sheet = await one(db, `
    SELECT revision, formation, published_revision, published_formation
    FROM mercasport_v2.lineups WHERE event_id=$1`, [eventId]);
  if (!sheet || (!staff && !sheet.published_revision)) return { formations: options, lineup: null };
  const published = !staff || sheet.revision === sheet.published_revision;
  const revision = published ? sheet.published_revision : sheet.revision;
  const formation = (published ? sheet.published_formation : sheet.formation) || options[0].code;
  const layout = options.find(option => option.code === formation);
  const entries = await all(db, `
    SELECT e.slot, e.starter, m.membership_id::text AS membership
    FROM mercasport_v2.lineup_entries e
    JOIN mercasport_v2.active_team_members m ON m.membership_id=e.team_membership_id
    WHERE e.event_id=$1 AND e.published=$2
      AND m.started_at <= now()
    ORDER BY e.slot`, [eventId, published]);
  // Au football, la composition suit la convocation : un joueur retiré de la liste laisse son poste libre,
  // et les autres convoqués sont remplaçants. Une composition plus ancienne, sans convocation, se lit comme avant.
  const convocation = sport === 'FOOTBALL' ? await readConvocation(db, eventId, staff) : null;
  const called = convocation?.players;
  const starters = Array(layout.slots.length).fill(null);
  const bench = [];
  for (const { slot, starter, membership } of entries) {
    if (called && !called.includes(membership)) continue;
    if (starter && slot <= starters.length) starters[slot - 1] = membership;
    else if (!called) bench.push(membership);
  }
  if (called) bench.push(...called.filter(player => !starters.includes(player)));
  return { formations: options, lineup: { formation, revision, published, starters, bench } };
}

// Au football, on choisit les titulaires parmi les convoqués, et l'équipe reçoit la convocation avant la composition.
async function checkConvocation(db, eventId, entries, publish) {
  const convocation = await readConvocation(db, eventId, true);
  if (!convocation) throw new HttpError(400, 'Enregistre d’abord la convocation de ce match.');
  if (publish && !convocation.sent) {
    throw new HttpError(400, 'Envoie d’abord la convocation : la composition montre les joueurs convoqués.');
  }
  if (entries.some(entry => !convocation.players.includes(entry.membership))) {
    throw new HttpError(409, 'Un titulaire n’est plus convoqué. Recharge ce match.');
  }
}

// Enregistre la feuille. Renvoie true si elle est partagée avec l'équipe.
async function saveLineup(db, { eventId, teamId, sport }, body) {
  const { revision, formation, entries, publish } = validateLineup(sport, body);
  const latest = await one(db, 'SELECT revision FROM mercasport_v2.lineups WHERE event_id=$1', [eventId]);
  if ((latest?.revision ?? 0) !== revision) {
    throw new HttpError(409, 'La composition a changé. Recharge-la avant de la modifier.');
  }
  if (sport === 'FOOTBALL') await checkConvocation(db, eventId, entries, publish);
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
  const saved = await all(db, `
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
  if (saved.length !== entries.length) {
    throw new HttpError(400, 'Choisis uniquement des joueurs actifs de cette équipe.');
  }
  return publish;
}

module.exports = pool => {
  const router = express.Router();

  router.get(PATH, requireMember, async (req, res) => {
    res.json(await transaction(pool, async db => readLineup(db, await matchAccess(db, req, false))));
  });

  // Enregistrer un brouillon, ou partager la composition avec l'équipe (« publish: true »).
  router.put(PATH, requireMember, async (req, res) => {
    res.json(await transaction(pool, async db => {
      const match = await matchAccess(db, req, true);
      const shared = await saveLineup(db, match, req.body);
      if (shared) {
        // Le groupe reçoit un lien, sans conserver de nom ni de copie de la feuille.
        await shareTeamMessage(db, match.teamId, req.user.id, {
          kind: 'LINEUP', eventId: match.eventId, body: 'Composition publiée.',
        });
      }
      return readLineup(db, match);
    }));
  });

  return router;
};
