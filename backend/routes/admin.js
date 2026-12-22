// L'espace admin : vérifier les clubs, lire les signalements, retirer une annonce, bloquer un compte.
const express = require('express');
const { requireRole, closeSessions } = require('../auth');
const { HttpError, text, choice, id } = require('../validate');
const { sendAlert } = require('../alerts');
const { TOO_MANY_OPEN } = require('../open-ads');

// Lit une valeur true ou false dans la demande.
function flag(body, field) {
  if (typeof body?.[field] !== 'boolean') throw new HttpError(400, 'Demande invalide : true ou false attendu.');
  return body[field];
}

// sendLink envoie un e-mail : voir backend/mail.js et backend/alerts.js.
module.exports = (pool, sendLink) => {
  const router = express.Router();
  router.use(requireRole('admin')); // placé en premier : il protège toutes les routes de ce fichier

  // ----- Clubs -----

  // GET /admin/clubs?status=pending. Les comptes bloqués sont gérés plus bas, dans « Comptes ».
  router.get('/clubs', async (req, res) => {
    const status = choice(req.query, 'status', 'Réponse', ['pending', 'approved', 'rejected']);
    const { rows } = await pool.query(`
      SELECT clubs.id, clubs.name, clubs.city, clubs.description, clubs.contact_name, clubs.contact_role,
             clubs.website, clubs.status, clubs.review_note,
             users.email, users.email_verified_at IS NOT NULL AS verified, users.created_at,
             count(ads.id)::int AS ads
      FROM clubs
      JOIN users ON users.id = clubs.user_id
      LEFT JOIN ads ON ads.club_id = clubs.id
      WHERE clubs.status = $1 AND NOT users.is_blocked
      GROUP BY clubs.id, users.id
      ORDER BY users.created_at, clubs.id`, [status]);
    res.json(rows);
  });

  // Valider ou refuser. La page renvoie le nom et le site qu'elle affichait : si le club
  // les a changés entre-temps, on refuse, pour ne pas valider une fiche que l'admin n'a pas lue.
  router.patch('/clubs/:id', async (req, res) => {
    const status = choice(req.body, 'status', 'Réponse', ['approved', 'rejected']);
    const note = text(req.body, 'note', 'Raison du refus', { max: 500, optional: status === 'approved' });
    // « before » garde le statut d'avant : le club n'est prévenu que s'il change.
    const { rows } = await pool.query(`
      WITH before AS (SELECT id, status FROM clubs WHERE id = $3 AND name = $4 AND website = $5)
      UPDATE clubs SET status = $1, review_note = $2
      FROM before WHERE clubs.id = before.id
      RETURNING clubs.id, clubs.status, before.status AS previous, clubs.user_id, clubs.name`,
    [status, status === 'approved' ? '' : note, id(req.params.id), String(req.body.name), String(req.body.website)]);
    if (!rows[0]) throw new HttpError(409, 'Cette fiche vient de changer. Recharge la page pour la relire.');
    if (rows[0].previous !== status) {
      await sendAlert(pool, sendLink, rows[0].user_id, status === 'approved' ? 'clubApproved' : 'clubRejected',
        { club: rows[0].name, note });
    }
    res.json({ id: rows[0].id, status: rows[0].status });
  });

  // ----- Signalements -----

  router.get('/reports', async (req, res) => {
    const { rows } = await pool.query(`
      SELECT reports.id, reports.reason, reports.details, reports.created_at, reporters.email AS reporter,
             ads.id AS ad_id, ads.title, ads.is_open, clubs.name AS club, clubs.user_id AS club_user_id,
             owners.is_blocked
      FROM reports
      JOIN ads             ON ads.id = reports.ad_id
      JOIN clubs           ON clubs.id = ads.club_id
      JOIN users owners    ON owners.id = clubs.user_id
      LEFT JOIN users reporters ON reporters.id = reports.user_id
      WHERE NOT reports.is_handled
      ORDER BY reports.created_at, reports.id`);
    res.json(rows);
  });

  router.patch('/reports/:id', async (req, res) => {
    const { rows } = await pool.query('UPDATE reports SET is_handled = $1 WHERE id = $2 RETURNING id, is_handled',
      [flag(req.body, 'is_handled'), id(req.params.id)]);
    if (!rows[0]) throw new HttpError(404, 'Ce signalement n’existe pas.');
    res.json(rows[0]);
  });

  // ----- Annonces -----

  // Retirer une annonce (is_open: false) ou la rétablir. Retirer classe aussi ses signalements.
  router.patch('/ads/:id', async (req, res) => {
    const isOpen = flag(req.body, 'is_open');
    const adId = id(req.params.id);
    let rows;
    try {
      ({ rows } = await pool.query(
        'UPDATE ads SET is_open = $1, closed_by_admin = NOT $1 WHERE id = $2 RETURNING id, is_open, closed_by_admin', [isOpen, adId]));
    } catch (error) {
      if (error.code === TOO_MANY_OPEN) throw new HttpError(409, 'Ce club a déjà 20 annonces ouvertes, le maximum.');
      throw error;
    }
    if (!rows[0]) throw new HttpError(404, 'Cette annonce n’existe pas.');
    if (!isOpen) await pool.query('UPDATE reports SET is_handled = true WHERE ad_id = $1', [adId]);
    res.json(rows[0]);
  });

  // ----- Comptes -----

  // GET /admin/accounts?q=colmar : cherche dans les noms et les e-mails. 30 résultats au plus.
  router.get('/accounts', async (req, res) => {
    const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const { rows } = await pool.query(`
      SELECT users.id, users.email, users.role, users.is_blocked, users.created_at,
             COALESCE(clubs.name, players.first_name || ' ' || players.last_name, '') AS name
      FROM users
      LEFT JOIN clubs   ON clubs.user_id = users.id
      LEFT JOIN players ON players.user_id = users.id
      WHERE users.email ILIKE $1 OR clubs.name ILIKE $1 OR players.first_name || ' ' || players.last_name ILIKE $1
      ORDER BY users.is_blocked DESC, users.created_at DESC, users.id DESC
      LIMIT 30`, [`%${search.replace(/[\\%_]/g, '\\$&')}%`]);
    res.json(rows);
  });

  // Bloquer ou débloquer. Un compte bloqué est déconnecté partout, tout de suite.
  router.patch('/accounts/:id', async (req, res) => {
    const isBlocked = flag(req.body, 'is_blocked');
    const { rows } = await pool.query(
      "UPDATE users SET is_blocked = $1 WHERE id = $2 AND role <> 'admin' RETURNING id, is_blocked", [isBlocked, id(req.params.id)]);
    if (!rows[0]) throw new HttpError(404, 'Ce compte n’existe pas, ou c’est un compte admin.');
    if (isBlocked) await closeSessions(pool, rows[0].id);
    res.json(rows[0]);
  });

  return router;
};
