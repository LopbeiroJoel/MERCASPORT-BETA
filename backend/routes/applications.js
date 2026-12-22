// Candidatures : postuler, suivre, répondre.
const express = require('express');
const { requireRole, requireVerified } = require('../auth');
const { HttpError, text, choice, id } = require('../validate');

module.exports = pool => {
  const router = express.Router();

  // Un joueur postule.
  router.post('/ads/:id/applications', requireRole('player'), requireVerified, async (req, res) => {
    const adId = id(req.params.id);
    const message = text(req.body, 'message', 'Message', { min: 20, max: 2000 });
    const ad = await pool.query(`
      SELECT ads.is_open FROM ads JOIN visible_clubs ON visible_clubs.id = ads.club_id WHERE ads.id = $1`, [adId]);
    if (!ad.rows[0]) throw new HttpError(404, 'Cette annonce n’existe pas.');
    if (!ad.rows[0].is_open) throw new HttpError(409, 'Le club a clôturé cette annonce.');
    try {
      const { rows } = await pool.query(
        'INSERT INTO applications (ad_id, player_id, message) VALUES ($1, $2, $3) RETURNING id, status',
        [adId, req.user.player_id, message]);
      res.status(201).json(rows[0]);
    } catch (error) {
      if (error.code === '23505') throw new HttpError(409, 'Tu as déjà postulé à cette annonce.');
      throw error;
    }
  });

  // Les candidatures du joueur connecté.
  router.get('/my/applications', requireRole('player'), async (req, res) => {
    const { rows } = await pool.query(`
      SELECT applications.id, applications.status, applications.message, applications.created_at,
             ads.id AS ad_id, ads.title, ads.division, ads.is_open, ads.sport_code, ads.position_code,
             sports.label AS sport, clubs.name AS club, clubs.city,
             visible_clubs.id IS NOT NULL AS is_visible,
             CASE WHEN applications.status = 'accepted' AND visible_clubs.id IS NOT NULL THEN users.email END AS club_email
      FROM applications
      JOIN ads    ON ads.id = applications.ad_id
      JOIN sports ON sports.code = ads.sport_code
      JOIN clubs  ON clubs.id = ads.club_id
      JOIN users  ON users.id = clubs.user_id
      LEFT JOIN visible_clubs ON visible_clubs.id = clubs.id
      WHERE applications.player_id = $1
      ORDER BY applications.created_at DESC, applications.id DESC`, [req.user.player_id]);
    res.json(rows);
  });

  // Les candidatures reçues sur une annonce : seulement pour le club qui l'a publiée.
  router.get('/ads/:id/applications', requireRole('club'), async (req, res) => {
    const adId = id(req.params.id);
    const ad = await pool.query('SELECT id FROM ads WHERE id = $1 AND club_id = $2', [adId, req.user.club_id]);
    if (!ad.rows[0]) throw new HttpError(404, 'Cette annonce n’existe pas dans ton club.');
    const { rows } = await pool.query(`
      SELECT applications.id, applications.status, applications.message, applications.created_at,
             players.first_name, players.last_name, players.city, players.phone, players.foot, players.bio,
             players.sport_code, sports.label AS sport, positions.label AS position, users.email
      FROM visible_applications AS applications
      JOIN players        ON players.id = applications.player_id
      JOIN users          ON users.id = players.user_id
      LEFT JOIN sports    ON sports.code = players.sport_code
      LEFT JOIN positions ON positions.sport_code = players.sport_code AND positions.code = players.position_code
      WHERE applications.ad_id = $1
      ORDER BY applications.created_at, applications.id`, [adId]);
    res.json(rows);
  });

  // Le club accepte, refuse, ou remet en attente.
  router.patch('/applications/:id', requireRole('club'), async (req, res) => {
    const status = choice(req.body, 'status', 'Réponse', ['pending', 'accepted', 'rejected']);
    const { rows } = await pool.query(`
      UPDATE applications SET status = $1
      FROM ads
      WHERE applications.id = $2 AND ads.id = applications.ad_id AND ads.club_id = $3
      RETURNING applications.id, applications.status`, [status, id(req.params.id), req.user.club_id]);
    if (!rows[0]) throw new HttpError(404, 'Cette candidature n’existe pas dans ton club.');
    res.json(rows[0]);
  });

  return router;
};
