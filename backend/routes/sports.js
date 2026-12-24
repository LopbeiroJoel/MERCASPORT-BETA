// Les sports du site, avec leurs postes et leurs divisions.
// Les onglets, les terrains et les listes déroulantes viennent tous d'ici.
const express = require('express');
const { IS_OPEN } = require('../open-ads');
const { requireLogin } = require('../auth');

module.exports = pool => {
  const router = express.Router();

  router.get('/sports', requireLogin, async (req, res) => {
    const sports = await pool.query('SELECT code, label FROM sports ORDER BY sort_order');
    const divisions = await pool.query('SELECT sport_code, code, label FROM divisions ORDER BY sort_order');
    const positions = await pool.query(`
      SELECT positions.sport_code, positions.code, positions.label, count(ads.id)::int AS open_ads
      FROM positions
      LEFT JOIN (
        SELECT ads.id, ads.sport_code, ads.position_code
        FROM ads JOIN visible_club_sports clubs ON clubs.id = ads.club_id AND clubs.sport_code = ads.sport_code
        WHERE ${IS_OPEN}
      ) AS ads ON ads.sport_code = positions.sport_code AND ads.position_code = positions.code
      GROUP BY positions.sport_code, positions.code
      ORDER BY positions.sort_order`);

    // On range chaque poste et chaque division dans son sport.
    res.json(sports.rows.map(sport => {
      const mine = positions.rows.filter(position => position.sport_code === sport.code);
      return {
        ...sport,
        open_ads: mine.reduce((sum, position) => sum + position.open_ads, 0),
        positions: mine.map(({ code, label, open_ads }) => ({ code, label, open_ads })),
        divisions: divisions.rows.filter(division => division.sport_code === sport.code)
          .map(({ code, label }) => ({ code, label })),
      };
    }));
  });

  return router;
};
