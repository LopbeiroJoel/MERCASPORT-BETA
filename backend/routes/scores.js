// Le score d'un match commencé, avec les buteurs et les passeurs au football.
const express = require('express');
const { requireMember } = require('../auth');
const { HttpError, bigId, isRevision } = require('../validate');
const { one, all } = require('../queries');
const { transaction } = require('../transaction');
const { matchAccess } = require('../team-access');

const PATH = '/teams/:teamId/events/:eventId/score';
const invalid = () => new HttpError(400, 'Indique deux scores entiers positifs ou nuls.');
const invalidGoal = () => new HttpError(400, 'Vérifie le nombre de buts, les buteurs et les passeurs.');
const isScore = n => Number.isInteger(n) && n >= 0 && n <= 32767;

// Vérifie le score envoyé par le staff. null efface le score. « players » : les joueurs actifs, seuls buteurs possibles.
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
  return {
    team,
    opponent,
    goals: goals.map(goal => {
      const scorer = player(goal?.scorer);
      const assist = player(goal?.assist);
      if (scorer === assist) throw invalidGoal(); // comprend deux champs vides
      return { scorer, assist };
    }),
  };
}

// Le match, son score actuel s'il en a un, et les joueurs de l'équipe quand il peut y avoir des buteurs.
async function load(db, req, edit) {
  const { teamId, eventId, sport } = await matchAccess(db, req, edit, { started: true });
  const result = await one(db, `
    SELECT revision, team_score, opponent_score FROM mercasport_v2.match_scores WHERE event_id=$1`, [eventId]);
  const members = sport === 'FOOTBALL' && (edit || result?.team_score) ? await all(db, `
    SELECT membership_id::text AS id FROM mercasport_v2.active_team_members
    WHERE team_id=$1 AND role='PLAYER' AND started_at<=now()`, [teamId]) : [];
  const players = new Set(members.map(member => member.id));
  return { teamId, eventId, sport, players, result, revision: result?.revision ?? 0 };
}

async function readScore(db, req) {
  const { result, revision, eventId, players } = await load(db, req, false);
  if (result?.team_score == null) return { revision, score: null };
  const goals = [];
  if (players.size) {
    const saved = await all(db, `
      SELECT scorer_id::text AS scorer, assist_id::text AS assist
      FROM mercasport_v2.match_goals WHERE event_id=$1 ORDER BY goal_index`, [eventId]);
    // Les anciens membres ne figurent plus sur les fiches du groupe.
    const stillHere = id => (players.has(id) ? id : null);
    for (const goal of saved) {
      const scorer = stillHere(goal.scorer);
      const assist = stillHere(goal.assist);
      if (scorer || assist) goals.push({ scorer, assist });
    }
  }
  return { revision, score: { team: result.team_score, opponent: result.opponent_score, goals } };
}

async function saveScore(db, req) {
  const { eventId, teamId, sport, players, revision } = await load(db, req, true);
  if (!isRevision(req.body?.revision)) throw new HttpError(400, 'JSON invalide.');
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

  router.get(PATH, requireMember, async (req, res) => {
    res.json(await transaction(pool, db => readScore(db, req)));
  });

  router.put(PATH, requireMember, async (req, res) => {
    res.json(await transaction(pool, db => saveScore(db, req)));
  });

  return router;
};
