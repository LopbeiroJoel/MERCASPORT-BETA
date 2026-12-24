// Une discussion privée par candidature acceptée. Son premier message est
// indépendant du texte de motivation envoyé au moment de postuler.
const express = require('express');
const { requireLogin, requireVerified } = require('../auth');
const { HttpError, id, bigId, text } = require('../validate');
const { transaction } = require('../transaction');

const PAGE = 50;
const PATH = '/applications/:id/messages';

// La vue vérifie le compte du club, sa validation dans le sport et le mandat.
// Une clôture ordinaire laisse les deux parties échanger après le recrutement.
const PARTIES = `
  SELECT a.id, p.user_id AS player, c.user_id AS club
  FROM public.applications a
  JOIN public.players p ON p.id = a.player_id
  JOIN public.users u ON u.id = p.user_id AND NOT u.is_blocked
  JOIN public.ads ad ON ad.id = a.ad_id
  JOIN public.visible_club_sports c ON c.id = ad.club_id AND c.sport_code = ad.sport_code
  WHERE a.id = $1 AND a.status = 'accepted' AND NOT ad.closed_by_admin
    AND (($3 = 'player' AND p.user_id = $2) OR ($3 = 'club' AND c.user_id = $2))`;

// Si un club change de représentant, le nouveau compte n'hérite pas de
// l'historique privé du précédent. Un fil vide et autorisé renvoie un id nul.
const THREAD = `
  SELECT c.id FROM (${PARTIES}) pair
  LEFT JOIN mercasport_v2.conversations c ON c.site_application_id = pair.id
  WHERE c.id IS NULL OR (
    SELECT count(*) = 2 AND bool_and(p.account_id IN (pair.player, pair.club))
    FROM mercasport_v2.conversation_participants p WHERE p.conversation_id = c.id
  )`;

function unavailable() {
  throw new HttpError(404, 'Cette discussion est indisponible.');
}

module.exports = pool => {
  const router = express.Router();
  router.get(PATH, requireLogin, requireVerified, async (req, res) => {
    const { before, after } = req.query;
    if (before !== undefined && after !== undefined) throw new HttpError(400, 'Identifiant invalide.');
    const newer = after !== undefined;
    const cursor = before === undefined && !newer ? null : bigId(before ?? after);
    const { rows } = await pool.query(`
      SELECT m.id::text, m.body, m.sender_account_id = $2 AS mine, m.created_at
      FROM (${THREAD}) thread
      LEFT JOIN mercasport_v2.messages m ON m.conversation_id = thread.id
        AND ($4::bigint IS NULL OR m.id ${newer ? '>' : '<'} $4)
      ORDER BY m.id ${newer ? 'ASC' : 'DESC'} LIMIT ${PAGE + 1}`,
    [id(req.params.id), req.user.id, req.user.role, cursor]);
    if (!rows.length) unavailable();
    const messages = rows[0].id === null ? [] : rows.slice(0, PAGE);
    res.json({ messages: newer ? messages : messages.reverse(), has_more: rows.length > PAGE });
  });

  router.post(PATH, requireLogin, requireVerified, async (req, res) => {
    const params = [id(req.params.id), req.user.id, req.user.role];
    const body = text(req.body, 'body', 'Message', { max: 2000 });
    if (body.includes('\0')) throw new HttpError(400, 'JSON invalide.', 'body');
    const message = await transaction(pool, async db => {
      // Verrouiller la candidature jusqu'à l'envoi. Deux premiers messages
      // simultanés créent ensemble un seul fil et exactement deux participants.
      await db.query(`
        WITH pair AS (${PARTIES} FOR UPDATE OF a), started AS (
          INSERT INTO mercasport_v2.conversations (site_application_id)
          SELECT id FROM pair ON CONFLICT (site_application_id) DO NOTHING RETURNING id
        )
        INSERT INTO mercasport_v2.conversation_participants (conversation_id, account_id)
        SELECT started.id, unnest(ARRAY[pair.player, pair.club]) FROM started CROSS JOIN pair`, params);
      const { rows } = await db.query(`
        INSERT INTO mercasport_v2.messages (conversation_id, sender_account_id, body)
        SELECT id, $2, $4 FROM (${THREAD}) thread WHERE id IS NOT NULL
        RETURNING id::text, body, true AS mine, created_at`, [...params, body]);
      if (!rows.length) unavailable();
      return rows[0];
    });
    res.status(201).json(message);
  });
  return router;
};
