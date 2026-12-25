// La page d'un club : qui il est, et ses sports. Ses annonces viennent de GET /clubs/:id/ads (ads.js).
const express = require('express');
const { requireRole, requireLogin, requireVerified } = require('../auth');
const { HttpError, bigId } = require('../validate');
const { IS_OPEN } = require('../open-ads');
const { readReport, saveReport } = require('../reports');

// limits compte les essais : voir backend/limits.js.
module.exports = (pool, limits) => {
  const router = express.Router();

  // Le contact et le site du club servent à le vérifier : ils ne sont jamais envoyés ici.
  router.get('/clubs/:id', requireLogin, async (req, res) => {
    const clubId = bigId(req.params.id);
    const isMine = String(req.user.club_id) === clubId;
    const find = async table =>
      (await pool.query(`SELECT id, name, city, description FROM ${table} WHERE id = $1`, [clubId])).rows[0];

    let club = await find('visible_clubs');
    const isVisible = Boolean(club);
    // Un club relit sa page avant d'être validé, et un admin voit tout.
    if (!club && (isMine || req.user.role === 'admin')) club = await find('clubs');
    if (!club) throw new HttpError(404, 'Ce club n’existe pas.');

    // Les sports où il a une équipe inscrite ou une annonce ouverte. Sur une page visible, seulement les sports validés.
    const { rows: sports } = await pool.query(`
      SELECT sports.code, sports.label, count(ads.id)::int AS open_ads
      FROM club_ad_sports c
      JOIN sports ON sports.code = c.sport_code
      LEFT JOIN ads ON ads.club_id = c.id AND ads.sport_code = c.sport_code AND ${IS_OPEN}
      WHERE c.id = $1 AND (c.is_visible OR NOT $2)
      GROUP BY sports.code
      HAVING count(ads.id) > 0 OR EXISTS (
        SELECT 1 FROM mercasport_v2.teams t WHERE t.club_id = $1 AND t.sport_code = upper(sports.code))
      ORDER BY sports.sort_order`, [clubId, isVisible]);
    res.json({ ...club, sports, is_visible: isVisible, is_mine: isMine });
  });

  // Signaler un club. Il faut un compte confirmé, comme pour une annonce.
  router.post('/clubs/:id/reports', requireRole('player', 'club'), requireVerified, async (req, res) => {
    const clubId = bigId(req.params.id);
    const report = readReport(req.body);
    const club = await pool.query('SELECT id FROM visible_clubs WHERE id = $1', [clubId]);
    if (!club.rows[0]) throw new HttpError(404, 'Ce club n’existe pas.');
    await saveReport(pool, limits, req.user.id, { club_id: clubId }, report, 'Tu as déjà signalé ce club.');
    res.status(201).json({ ok: true });
  });

  return router;
};
