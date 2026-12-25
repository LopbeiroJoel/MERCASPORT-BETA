// La convocation d'un match de football. Les règles sont dans backend/convocations.js.
const express = require('express');
const { requireMember } = require('../auth');
const { HttpError } = require('../validate');
const { all } = require('../queries');
const { transaction } = require('../transaction');
const { matchAccess } = require('../team-access');
const { sendAlert } = require('../alerts');
const { readConvocation, convocationData, toAlert } = require('../convocations');

const PATH = '/teams/:teamId/events/:eventId/convocation';

async function footballMatch(db, req, edit) {
  const match = await matchAccess(db, req, edit);
  if (match.sport !== 'FOOTBALL') throw new HttpError(400, 'Les convocations sont réservées au football pour le moment.');
  return match;
}

// Remplace la version précédente. Un envoi efface aussi le brouillon ; un brouillon ne touche pas à ce que l'équipe voit.
async function save(db, { eventId, teamId }, { revision, send, meets_at, place, message, players }) {
  await db.query('DELETE FROM mercasport_v2.convocations WHERE event_id=$1 AND ($2 OR NOT sent)', [eventId, send]);
  await db.query(`
    INSERT INTO mercasport_v2.convocations (event_id, sent, team_id, revision, meets_at, place, message)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`, [eventId, send, teamId, revision + 1, meets_at, place, message]);
  const saved = await all(db, `
    INSERT INTO mercasport_v2.convocation_players (event_id, sent, team_id, membership_id)
    SELECT $1, $2, team_id, membership_id FROM mercasport_v2.active_team_members
    WHERE team_id=$3 AND role='PLAYER' AND membership_id=ANY($4::bigint[])
    RETURNING membership_id`, [eventId, send, teamId, players]);
  if (saved.length !== players.length) throw new HttpError(400, 'Choisis uniquement des joueurs actifs de cette équipe.');
}

// sendLink envoie un e-mail : voir backend/mail.js et backend/alerts.js. limits compte les essais : voir backend/limits.js.
module.exports = (pool, sendLink, limits) => {
  const router = express.Router();

  // Écrit aux joueurs concernés par un envoi, tous en même temps : le club attend devant la page.
  // sent_to : combien de joueurs viennent de recevoir la convocation. to_warn : ceux que le club doit prévenir lui-même.
  // Ils ne sont plus convoqués, ils ont déjà reçu trois e-mails en 24 heures pour ce match, ou l'envoi a échoué.
  async function alertPlayers(match, before, after) {
    const people = await all(pool, `
      SELECT membership_id::text AS player, account_id::text AS account FROM mercasport_v2.active_team_members
      WHERE membership_id=ANY($1::bigint[])`, [toAlert(before, after)]);
    const sent = await Promise.all(people.map(async ({ player, account }) => {
      if (await limits.tooMany('convocationAlert', account, match.eventId)) return false;
      const changed = Boolean(before?.players.includes(player));
      return sendAlert(pool, sendLink, account, 'convocation', { ...match, ...after, changed });
    }));
    const removed = before ? before.players.filter(player => !after.players.includes(player)) : [];
    const missed = people.filter((person, i) => !sent[i]).map(person => person.player);
    return { sent_to: people.length - missed.length, to_warn: [...removed, ...missed] };
  }

  router.get(PATH, requireMember, async (req, res) => {
    res.json(await transaction(pool, async db => {
      const { eventId, staff } = await footballMatch(db, req, false);
      return { convocation: await readConvocation(db, eventId, staff) };
    }));
  });

  // Enregistrer un brouillon, ou envoyer la convocation à l'équipe (« send: true »).
  router.put(PATH, requireMember, async (req, res) => {
    const { match, before, after } = await transaction(pool, async db => {
      const match = await footballMatch(db, req, true);
      const data = convocationData(req.body, match.starts_at);
      const latest = await readConvocation(db, match.eventId, true);
      if ((latest?.revision ?? 0) !== data.revision) {
        throw new HttpError(409, 'La convocation a changé. Recharge-la avant de la modifier.');
      }
      const before = await readConvocation(db, match.eventId, false);  // ce que l'équipe voyait jusqu'ici
      await save(db, match, data);
      return { match, before, after: await readConvocation(db, match.eventId, true) };
    });
    // Les e-mails partent une fois la convocation enregistrée. Un match commencé n'en envoie plus : ils n'aideraient personne.
    const alerts = after.sent && new Date(match.starts_at) > new Date();
    res.json({ convocation: after, sent_to: 0, to_warn: [], ...(alerts && await alertPlayers(match, before, after)) });
  });

  return router;
};
