const express = require('express');
const { requireLogin, requireVerified } = require('../auth');
const { HttpError, bigId } = require('../validate');
const { teamAccess } = require('../team-access');
const { transaction } = require('../transaction');

const PATH = '/teams/:teamId/events/:eventId/score';
const invalid = () => new HttpError(400, 'Indique deux scores entiers positifs ou nuls.');
const invalidGoal = () => new HttpError(400, 'Vérifie le nombre de buts, les buteurs et les passeurs.');
const isScore = n => Number.isInteger(n) && n >= 0 && n <= 32767;

function validateScore(score, sport, players) {
  if (score === null) return null;
  if (!isScore(score?.team) || !isScore(score?.opponent)) throw invalid();
  const { team, opponent, goals = [] } = score;
  if (!Array.isArray(goals) || goals.length > team || (goals.length && sport !== 'FOOTBALL')) throw invalidGoal();
  const player = id => {
    if (id == null) return null;
    const membership = bigId(id);
    if (!players.has(membership)) throw invalidGoal();
    return membership;
  };
  return { team, opponent, goals: goals.map(goal => {
    const scorer = player(goal?.scorer);
    const assist = player(goal?.assist);
    if (scorer === assist) throw invalidGoal(); // comprend deux champs vides
    return { scorer, assist };
  }) };
}

async function load(db, req, write) {
  const teamId = bigId(req.params.teamId);
  const eventId = bigId(req.params.eventId);
  const team = await teamAccess(db, req.user, teamId, { staff: write, lock: write });
  const { rows } = await db.query(`
    SELECT id FROM mercasport_v2.team_events
    WHERE id=$1 AND team_id=$2 AND kind='MATCH' AND cancelled_at IS NULL AND starts_at<=clock_timestamp()
    FOR ${write ? 'UPDATE' : 'SHARE'}`, [eventId, teamId]);
  if (!rows.length) throw new HttpError(404, 'Ce match est indisponible.');
  const { rows: [result] } = await db.query(`
    SELECT revision, team_score, opponent_score FROM mercasport_v2.match_scores WHERE event_id=$1`, [eventId]);
  const players = new Set();
  if (team.sport_code === 'FOOTBALL' && (write || result?.team_score)) {
    const members = await db.query(`
      SELECT membership_id::text FROM mercasport_v2.active_team_members
      WHERE team_id=$1 AND role='PLAYER' AND started_at<=now()`, [teamId]);
    for (const row of members.rows) players.add(row.membership_id);
  }
  return { teamId, eventId, sport: team.sport_code, players, result, revision: result?.revision ?? 0 };
}

async function readScore(db, req) {
  const { result, revision, eventId, players } = await load(db, req, false);
  if (result?.team_score == null) return { revision, score: null };
  const goals = [];
  if (players.size) {
    const { rows } = await db.query(`
      SELECT scorer_id::text AS scorer, assist_id::text AS assist
      FROM mercasport_v2.match_goals WHERE event_id=$1 ORDER BY goal_index`, [eventId]);
    // Les anciens membres ne figurent plus sur les fiches du groupe.
    for (const row of rows) {
      const scorer = players.has(row.scorer) ? row.scorer : null;
      const assist = players.has(row.assist) ? row.assist : null;
      if (scorer || assist) goals.push({ scorer, assist });
    }
  }
  return { revision, score: { team: result.team_score, opponent: result.opponent_score, goals } };
}

async function saveScore(db, req) {
  const { eventId, teamId, sport, players, revision } = await load(db, req, true);
  if (!Number.isSafeInteger(req.body?.revision) || req.body.revision < 0) throw new HttpError(400, 'JSON invalide.');
  if (revision !== req.body.revision) throw new HttpError(409, 'Le score a changé. Recharge la page.');
  const score = validateScore(req.body.score, sport, players);
  await db.query(`
    INSERT INTO mercasport_v2.match_scores (event_id,team_id,sport_code,team_score,opponent_score,revision)
    VALUES ($1,$2,$3,$4,$5,$6)
    ON CONFLICT (event_id) DO UPDATE SET team_score=EXCLUDED.team_score,
      opponent_score=EXCLUDED.opponent_score, revision=EXCLUDED.revision`,
  [eventId, teamId, sport, score?.team ?? null, score?.opponent ?? null, revision + 1]);
  await db.query('DELETE FROM mercasport_v2.match_goals WHERE event_id=$1', [eventId]);
  if (score?.goals.length) {
    await db.query(`
      INSERT INTO mercasport_v2.match_goals (event_id,team_id,goal_index,scorer_id,assist_id)
      SELECT $1,$2,n,(goal->>'scorer')::bigint,(goal->>'assist')::bigint
      FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY AS g(goal,n)`, [eventId, teamId, JSON.stringify(score.goals)]);
  }
  return { revision: revision + 1, score };
}

module.exports = pool => {
  const router = express.Router();
  router.get(PATH, requireLogin, requireVerified, async (req, res) => {
    res.json(await transaction(pool, db => readScore(db, req)));
  });
  router.put(PATH, requireLogin, requireVerified, async (req, res) => {
    res.json(await transaction(pool, db => saveScore(db, req)));
  });
  return router;
};
