// Annonces : chercher, lire, publier, clôturer.
const express = require('express');
const { requireRole, requireVerified } = require('../auth');
const { HttpError, text, choice, id, sportFields } = require('../validate');

// Le même début de requête sert à la liste et au détail.
// Par défaut, il lit « visible_clubs » : seulement les clubs validés et non bloqués.
const selectAd = (clubs = 'visible_clubs') => `
  SELECT ads.id, ads.title, ads.description, ads.division, ads.foot, ads.is_open, ads.closed_by_admin, ads.created_at,
         ads.sport_code, sports.label AS sport,
         ads.position_code, positions.label AS position, divisions.label AS division_label,
         clubs.id AS club_id, clubs.name AS club, clubs.city
  FROM ads
  JOIN ${clubs} AS clubs ON clubs.id = ads.club_id
  JOIN sports    ON sports.code = ads.sport_code
  JOIN positions ON positions.sport_code = ads.sport_code AND positions.code = ads.position_code
  JOIN divisions ON divisions.sport_code = ads.sport_code AND divisions.code = ads.division`;

module.exports = pool => {
  const router = express.Router();

  // GET /ads?sport=football&position=BU&division=R1&city=colmar&q=technique : chaque filtre est facultatif.
  router.get('/ads', async (req, res) => {
    const conditions = ['ads.is_open'];
    const values = [];
    // Ajoute un filtre. $1, $2... sont remplacés par PostgreSQL lui-même :
    // ce que tape le visiteur n'est jamais collé dans le SQL (injection SQL).
    const add = (sql, value) => { values.push(value); conditions.push(sql.replaceAll('?', '$' + values.length)); };
    const read = name => (typeof req.query[name] === 'string' ? req.query[name].trim().slice(0, 100) : '');
    // % et _ ont un sens spécial dans LIKE : on les neutralise.
    const contains = value => `%${value.replace(/[\\%_]/g, '\\$&')}%`;

    if (read('sport')) add('ads.sport_code = ?', read('sport'));
    if (read('position')) add('ads.position_code = ?', read('position'));
    if (read('division')) add('ads.division = ?', read('division'));
    if (read('city')) add('clubs.city ILIKE ?', contains(read('city')));
    if (read('q')) add('(ads.title ILIKE ? OR ads.description ILIKE ? OR clubs.name ILIKE ?)', contains(read('q')));

    const { rows } = await pool.query(
      `${selectAd()} WHERE ${conditions.join(' AND ')} ORDER BY ads.created_at DESC, ads.id DESC`, values);
    res.json(rows);
  });

  router.get('/ads/:id', async (req, res) => {
    const adId = id(req.params.id);
    let { rows } = await pool.query(`${selectAd()} WHERE ads.id = $1`, [adId]);
    const isVisible = Boolean(rows[0]);
    // Le club relit ses propres annonces avant d'être validé, et un admin voit tout.
    if (!isVisible && ['club', 'admin'].includes(req.user?.role)) {
      ({ rows } = await pool.query(`${selectAd('clubs')} WHERE ads.id = $1 AND ($2 OR ads.club_id = $3)`,
        [adId, req.user.role === 'admin', req.user.club_id ?? null]));
    }
    if (!rows[0]) throw new HttpError(404, 'Cette annonce n’existe pas.');
    // Pour un joueur connecté : a-t-il déjà postulé ?
    const mine = req.user?.player_id
      ? await pool.query('SELECT status FROM applications WHERE ad_id = $1 AND player_id = $2',
        [rows[0].id, req.user.player_id])
      : { rows: [] };
    res.json({ ...rows[0], is_visible: isVisible, my_application: mine.rows[0]?.status || null });
  });

  router.get('/clubs/:id/ads', async (req, res) => {
    const clubId = id(req.params.id);
    const club = await pool.query('SELECT id FROM visible_clubs WHERE id = $1', [clubId]);
    if (!club.rows[0]) throw new HttpError(404, 'Ce club n’existe pas.');
    const { rows } = await pool.query(
      `${selectAd()} WHERE ads.club_id = $1 AND ads.is_open ORDER BY ads.created_at DESC, ads.id DESC`, [clubId]);
    res.json(rows);
  });

  // Les annonces du club connecté, ouvertes ou clôturées.
  router.get('/my/ads', requireRole('club'), async (req, res) => {
    const { rows } = await pool.query(`
      SELECT ads.id, ads.title, ads.division, ads.is_open, ads.closed_by_admin, ads.created_at,
             ads.sport_code, sports.label AS sport, ads.position_code,
             positions.label AS position, divisions.label AS division_label,
             count(applications.id)::int AS total,
             count(applications.id) FILTER (WHERE applications.status = 'pending')::int AS pending
      FROM ads
      JOIN sports    ON sports.code = ads.sport_code
      JOIN positions ON positions.sport_code = ads.sport_code AND positions.code = ads.position_code
      JOIN divisions ON divisions.sport_code = ads.sport_code AND divisions.code = ads.division
      LEFT JOIN visible_applications AS applications ON applications.ad_id = ads.id
      WHERE ads.club_id = $1
      GROUP BY ads.id, sports.label, positions.label, divisions.label
      ORDER BY ads.is_open DESC, ads.created_at DESC, ads.id DESC`, [req.user.club_id]);
    res.json(rows);
  });

  router.post('/ads', requireRole('club'), requireVerified, async (req, res) => {
    const { sport, position, division, foot } = await sportFields(pool, req.body);
    const team = await pool.query('SELECT catalog_sport FROM mercasport_v2.teams WHERE club_id=$1 ORDER BY id LIMIT 1', [req.user.club_id]);
    if (team.rows.length && team.rows[0].catalog_sport !== sport) {
      throw new HttpError(403, 'Choisis le sport de l’équipe inscrite.', 'sport_code');
    }
    const { rows } = await pool.query(`
      INSERT INTO ads (club_id, sport_code, position_code, division, foot, title, description)
      VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, [
      req.user.club_id, // vient de la session : un club ne peut pas publier au nom d'un autre
      sport, position, division, foot,
      text(req.body, 'title', 'Titre', { min: 5, max: 120 }),
      text(req.body, 'description', 'Description', { min: 30, max: 3000 }),
    ]);
    res.status(201).json({ id: rows[0].id }); // 201 = créé
  });

  // Clôturer ou rouvrir une annonce.
  router.patch('/ads/:id', requireRole('club'), async (req, res) => {
    if (typeof req.body?.is_open !== 'boolean') throw new HttpError(400, 'is_open doit valoir true ou false.');
    const mine = await pool.query('SELECT closed_by_admin FROM ads WHERE id = $1 AND club_id = $2',
      [id(req.params.id), req.user.club_id]);
    if (!mine.rows[0]) throw new HttpError(404, 'Cette annonce n’existe pas dans ton club.');
    if (mine.rows[0].closed_by_admin) throw new HttpError(403, 'Cette annonce a été retirée par l’équipe de MercaSport.');
    const { rows } = await pool.query(
      'UPDATE ads SET is_open = $1 WHERE id = $2 AND club_id = $3 AND NOT closed_by_admin RETURNING id, is_open',
      [req.body.is_open, id(req.params.id), req.user.club_id]);
    res.json(rows[0]);
  });

  // Signaler une annonce. Il faut un compte confirmé : cela évite les signalements en masse.
  router.post('/ads/:id/reports', requireRole('player', 'club'), requireVerified, async (req, res) => {
    const adId = id(req.params.id);
    const reason = choice(req.body, 'reason', 'Motif', ['fake', 'abusive', 'scam', 'other']);
    const details = text(req.body, 'details', 'Précisions', { max: 1000, optional: true });
    const ad = await pool.query(`${selectAd()} WHERE ads.id = $1`, [adId]);
    if (!ad.rows[0]) throw new HttpError(404, 'Cette annonce n’existe pas.');
    try {
      await pool.query('INSERT INTO reports (ad_id, user_id, reason, details) VALUES ($1, $2, $3, $4)',
        [adId, req.user.id, reason, details]);
    } catch (error) {
      if (error.code === '23505') throw new HttpError(409, 'Tu as déjà signalé cette annonce.');
      throw error;
    }
    res.status(201).json({ ok: true });
  });

  return router;
};
