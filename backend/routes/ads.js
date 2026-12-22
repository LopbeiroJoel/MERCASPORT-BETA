// Annonces : chercher, lire, publier, clôturer.
const express = require('express');
const { requireRole } = require('../auth');
const { DIVISIONS, FEET, HttpError, text, choice, id } = require('../validate');

// Le même début de requête sert à la liste et au détail.
const SELECT_AD = `
  SELECT ads.id, ads.title, ads.description, ads.division, ads.foot, ads.is_open, ads.created_at,
         ads.position_code, positions.label AS position,
         clubs.id AS club_id, clubs.name AS club, clubs.city
  FROM ads
  JOIN clubs     ON clubs.id = ads.club_id
  JOIN positions ON positions.code = ads.position_code`;

module.exports = pool => {
  const router = express.Router();

  // Les 14 postes, avec le nombre d'annonces ouvertes : alimente le terrain de l'accueil.
  router.get('/positions', async (req, res) => {
    const { rows } = await pool.query(`
      SELECT positions.code, positions.label, count(ads.id)::int AS open_ads
      FROM positions
      LEFT JOIN ads ON ads.position_code = positions.code AND ads.is_open
      GROUP BY positions.code
      ORDER BY positions.sort_order`);
    res.json(rows);
  });

  // GET /ads?position=BU&division=R1&city=colmar&q=technique : chaque filtre est facultatif.
  router.get('/ads', async (req, res) => {
    const conditions = ['ads.is_open'];
    const values = [];
    // Ajoute un filtre. $1, $2... sont remplacés par PostgreSQL lui-même :
    // ce que tape le visiteur n'est jamais collé dans le SQL (injection SQL).
    const add = (sql, value) => { values.push(value); conditions.push(sql.replaceAll('?', '$' + values.length)); };
    const read = name => (typeof req.query[name] === 'string' ? req.query[name].trim().slice(0, 100) : '');
    // % et _ ont un sens spécial dans LIKE : on les neutralise.
    const contains = value => `%${value.replace(/[\\%_]/g, '\\$&')}%`;

    if (read('position')) add('ads.position_code = ?', read('position'));
    if (read('division')) add('ads.division = ?', read('division'));
    if (read('city')) add('clubs.city ILIKE ?', contains(read('city')));
    if (read('q')) add('(ads.title ILIKE ? OR ads.description ILIKE ? OR clubs.name ILIKE ?)', contains(read('q')));

    const { rows } = await pool.query(
      `${SELECT_AD} WHERE ${conditions.join(' AND ')} ORDER BY ads.created_at DESC, ads.id DESC`, values);
    res.json(rows);
  });

  router.get('/ads/:id', async (req, res) => {
    const { rows } = await pool.query(`${SELECT_AD} WHERE ads.id = $1`, [id(req.params.id)]);
    if (!rows[0]) throw new HttpError(404, 'Cette annonce n’existe pas.');
    // Pour un joueur connecté : a-t-il déjà postulé ?
    const mine = req.user?.player_id
      ? await pool.query('SELECT status FROM applications WHERE ad_id = $1 AND player_id = $2',
        [rows[0].id, req.user.player_id])
      : { rows: [] };
    res.json({ ...rows[0], my_application: mine.rows[0]?.status || null });
  });

  router.get('/clubs/:id/ads', async (req, res) => {
    const clubId = id(req.params.id);
    const club = await pool.query('SELECT id FROM clubs WHERE id = $1', [clubId]);
    if (!club.rows[0]) throw new HttpError(404, 'Ce club n’existe pas.');
    const { rows } = await pool.query(
      `${SELECT_AD} WHERE ads.club_id = $1 AND ads.is_open ORDER BY ads.created_at DESC, ads.id DESC`, [clubId]);
    res.json(rows);
  });

  // Les annonces du club connecté, ouvertes ou clôturées.
  router.get('/my/ads', requireRole('club'), async (req, res) => {
    const { rows } = await pool.query(`
      SELECT ads.id, ads.title, ads.division, ads.is_open, ads.created_at, ads.position_code,
             positions.label AS position,
             count(applications.id)::int AS total,
             count(applications.id) FILTER (WHERE applications.status = 'pending')::int AS pending
      FROM ads
      JOIN positions ON positions.code = ads.position_code
      LEFT JOIN applications ON applications.ad_id = ads.id
      WHERE ads.club_id = $1
      GROUP BY ads.id, positions.label
      ORDER BY ads.is_open DESC, ads.created_at DESC, ads.id DESC`, [req.user.club_id]);
    res.json(rows);
  });

  router.post('/ads', requireRole('club'), async (req, res) => {
    const positions = await pool.query('SELECT code FROM positions');
    const { rows } = await pool.query(`
      INSERT INTO ads (club_id, position_code, division, foot, title, description)
      VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`, [
      req.user.club_id, // vient de la session : un club ne peut pas publier au nom d'un autre
      choice(req.body, 'position_code', 'Poste', positions.rows.map(row => row.code)),
      choice(req.body, 'division', 'Division', DIVISIONS),
      choice(req.body, 'foot', 'Pied fort', FEET, { optional: true }),
      text(req.body, 'title', 'Titre', { min: 5, max: 120 }),
      text(req.body, 'description', 'Description', { min: 30, max: 3000 }),
    ]);
    res.status(201).json({ id: rows[0].id }); // 201 = créé
  });

  // Clôturer ou rouvrir une annonce.
  router.patch('/ads/:id', requireRole('club'), async (req, res) => {
    if (typeof req.body?.is_open !== 'boolean') throw new HttpError(400, 'is_open doit valoir true ou false.');
    const { rows } = await pool.query(
      'UPDATE ads SET is_open = $1 WHERE id = $2 AND club_id = $3 RETURNING id, is_open',
      [req.body.is_open, id(req.params.id), req.user.club_id]);
    if (!rows[0]) throw new HttpError(404, 'Cette annonce n’existe pas dans ton club.');
    res.json(rows[0]);
  });

  return router;
};
