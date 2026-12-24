// Annonces : chercher, lire, publier, modifier, clôturer.
const express = require('express');
const { requireRole, requireLogin, requireVerified } = require('../auth');
const { HttpError, text, choice, id, bigId, sportFields } = require('../validate');
const { OPEN_DAYS, IS_OPEN, IS_EXPIRED, TOO_MANY_OPEN } = require('../open-ads');

const PAGE_SIZE = 20;          // le nombre d'offres par page
const MAX_FAVORITES = 500;     // le nombre de favoris qu'on accepte de chercher d'un coup
const TEAM_KINDS = ['women', 'men', 'mixed'];   // équipe féminine, masculine ou mixte : les mêmes valeurs que dans 012_team_kind.sql

// Le même début de requête sert à la liste et au détail.
// Le détail conserve les annonces clôturées ou expirées. Le retrait par
// l'administration les réserve au club concerné et aux administrateurs.
const visibleClub = `JOIN visible_club_sports AS clubs ON clubs.id = ads.club_id
  AND clubs.sport_code = ads.sport_code AND NOT ads.closed_by_admin`;
const selectAd = (clubJoin = visibleClub) => `
  SELECT ads.id, ads.title, ads.description, ads.division, ads.team_kind, ads.foot, ads.closed_by_admin, ads.created_at, ads.edited_at,
         ${IS_OPEN} AS is_open, ${IS_EXPIRED} AS is_expired,
         ads.sport_code, sports.label AS sport,
         ads.position_code, positions.label AS position, divisions.label AS division_label,
         clubs.id AS club_id, clubs.name AS club, clubs.city
  FROM ads
  ${clubJoin}
  JOIN sports    ON sports.code = ads.sport_code
  JOIN positions ON positions.sport_code = ads.sport_code AND positions.code = ads.position_code
  JOIN divisions ON divisions.sport_code = ads.sport_code AND divisions.code = ads.division`;

// limits compte les essais : voir backend/limits.js.
module.exports = (pool, limits) => {
  const router = express.Router();

  // Les annonces sont réservées aux personnes inscrites : requireLogin refuse un visiteur (401) avant toute lecture.
  // Le blocage est ici, et pas seulement dans les pages : sinon il suffirait d'appeler l'API pour le contourner.
  // Un visiteur ne voit que le nombre d'offres, donné par GET /sports.

  // GET /ads?sport=football&position=BU&division=R1&team=women&city=colmar&q=technique&page=2 : chaque filtre est facultatif.
  // ids=3,8,21 ne cherche que ces annonces-là : c'est la page « Mes favoris ».
  // Renvoie { total, page, pages, ads } : 20 annonces, et le nombre total pour dire « 49 offres ».
  router.get('/ads', requireLogin, async (req, res) => {
    const conditions = [IS_OPEN];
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
    if (read('team')) add('ads.team_kind = ?', read('team'));
    if (read('city')) add('clubs.city ILIKE ?', contains(read('city')));
    if (read('q')) add('(ads.title ILIKE ? OR ads.description ILIKE ? OR clubs.name ILIKE ?)', contains(read('q')));

    if (typeof req.query.ids === 'string') {
      // On ne garde que des nombres que la base sait lire (un INTEGER va jusqu'à 2 147 483 647).
      const ids = req.query.ids.split(',').map(Number).filter(number => Number.isInteger(number) && number > 0 && number <= 2147483647);
      add('ads.id = ANY(?::int[])', ids.slice(0, MAX_FAVORITES));
    }
    const where = conditions.join(' AND ');

    const { rows: [{ total }] } = await pool.query(
      `SELECT count(*)::int AS total FROM ads ${visibleClub} WHERE ${where}`, values);
    // Une page qui n'existe pas (page=0, page=abc, page=999) mène à la plus proche.
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.min(Math.max(1, Math.trunc(Number(read('page'))) || 1), pages);
    const { rows: ads } = await pool.query(
      `${selectAd()} WHERE ${where} ORDER BY ads.created_at DESC, ads.id DESC LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, values);
    res.json({ total, page, pages, ads });
  });

  // GET /ads/by-position?sport=football : les 3 dernières annonces de chaque poste, pour la bulle du terrain (js/sport.js).
  // À laisser avant « /ads/:id » : sinon, « by-position » serait pris pour un numéro d'annonce.
  router.get('/ads/by-position', requireLogin, async (req, res) => {
    // row_number numérote les annonces de chaque poste, de la plus récente à la plus ancienne.
    const { rows } = await pool.query(`
      SELECT position_code, division_label, team_kind, club, city FROM (
        SELECT recent.*, row_number() OVER (PARTITION BY position_code ORDER BY created_at DESC, id DESC) AS rank
        FROM (${selectAd()} WHERE ${IS_OPEN} AND ads.sport_code = $1) AS recent
      ) AS ranked
      WHERE rank <= 3 ORDER BY position_code, rank`, [String(req.query.sport ?? '')]);
    res.json(rows);
  });

  router.get('/ads/:id', requireLogin, async (req, res) => {
    const adId = id(req.params.id);
    let { rows } = await pool.query(`${selectAd()} WHERE ads.id = $1`, [adId]);
    const isVisible = Boolean(rows[0]);
    // Le club relit ses propres annonces avant d'être validé, et un admin voit tout.
    if (!isVisible && ['club', 'admin'].includes(req.user?.role)) {
      ({ rows } = await pool.query(`${selectAd('JOIN clubs ON clubs.id = ads.club_id')} WHERE ads.id = $1 AND ($2 OR ads.club_id = $3)`,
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

  router.get('/clubs/:id/ads', requireLogin, async (req, res) => {
    const clubId = bigId(req.params.id);
    const club = await pool.query('SELECT id FROM visible_clubs WHERE id = $1', [clubId]);
    if (!club.rows[0]) throw new HttpError(404, 'Ce club n’existe pas.');
    const { rows } = await pool.query(
      `${selectAd()} WHERE ads.club_id = $1 AND ${IS_OPEN} ORDER BY ads.created_at DESC, ads.id DESC`, [clubId]);
    res.json(rows);
  });

  // Les annonces du club connecté, ouvertes, clôturées ou fermées après 60 jours.
  router.get('/my/ads', requireRole('club'), async (req, res) => {
    const { rows } = await pool.query(`
      SELECT ads.id, ads.title, ads.division, ads.team_kind, ads.closed_by_admin, ads.created_at, ads.open_until,
             ${IS_OPEN} AS is_open, ${IS_EXPIRED} AS is_expired,
             ads.sport_code, sports.label AS sport, ads.position_code,
             positions.label AS position, divisions.label AS division_label,
             count(applications.id)::int AS total,
             count(applications.id) FILTER (WHERE applications.status = 'pending')::int AS pending
      FROM ads
      JOIN sports    ON sports.code = ads.sport_code
      JOIN positions ON positions.sport_code = ads.sport_code AND positions.code = ads.position_code
      JOIN divisions ON divisions.sport_code = ads.sport_code AND divisions.code = ads.division
      LEFT JOIN visible_club_sports c ON c.id = ads.club_id AND c.sport_code = ads.sport_code
        AND NOT ads.closed_by_admin
      LEFT JOIN visible_applications AS applications ON applications.ad_id = ads.id AND c.id IS NOT NULL
      WHERE ads.club_id = $1
      GROUP BY ads.id, sports.label, positions.label, divisions.label
      ORDER BY ${IS_OPEN} DESC, ads.created_at DESC, ads.id DESC`, [req.user.club_id]);
    res.json(rows);
  });

  // La base refuse la 21e annonce ouverte d'un club dans le même sport.
  async function openAd(query) {
    try {
      return await query;
    } catch (error) {
      if (error.code === TOO_MANY_OPEN) {
        throw new HttpError(409, 'Tu as déjà 20 annonces ouvertes dans ce sport. Clôture une annonce pour en ouvrir une autre.');
      }
      throw error;
    }
  }

  // Ce que le club remplit, une fois vérifié : les mêmes règles pour publier et pour modifier.
  // Dans les deux requêtes ci-dessous, $1 à $6 suivent l'ordre de « content ».
  async function readContent(body) {
    const { sport, position, division, foot } = await sportFields(pool, body);
    const content = {
      position_code: position, division, foot,
      title: text(body, 'title', 'Titre', { min: 5, max: 120 }),
      description: text(body, 'description', 'Description', { min: 30, max: 3000 }),
      team_kind: choice(body, 'team_kind', 'Équipe', TEAM_KINDS),
    };
    return { sport, content };
  }

  // L'annonce que le club veut changer : la sienne, et pas une annonce retirée par l'équipe de MercaSport.
  async function ownAd(req) {
    const { rows } = await pool.query('SELECT * FROM ads WHERE id = $1 AND club_id = $2', [id(req.params.id), req.user.club_id]);
    if (!rows[0]) throw new HttpError(404, 'Cette annonce n’existe pas dans ton club.');
    if (rows[0].closed_by_admin) throw new HttpError(403, 'Cette annonce a été retirée par l’équipe de MercaSport.');
    return rows[0];
  }

  router.post('/ads', requireRole('club'), requireVerified, async (req, res) => {
    const { sport, content } = await readContent(req.body);
    // Le club vient de la session : il ne peut pas publier au nom d'un autre.
    const { rows } = await openAd(pool.query(`
      INSERT INTO ads (club_id, sport_code, position_code, division, foot, title, description, team_kind)
      SELECT id, sport_code, $1, $2, $3, $4, $5, $6
      FROM club_ad_sports WHERE id = $7 AND sport_code = $8 AND user_id = $9 RETURNING id`,
    [...Object.values(content), req.user.club_id, sport, req.user.id]));
    if (!rows[0]) throw new HttpError(403, 'Choisis le sport de l’équipe inscrite.', 'sport_code');
    res.status(201).json({ id: rows[0].id }); // 201 = créé
  });

  // Modifier le contenu d'une annonce, ouverte ou non. Trois choses ne changent pas :
  // - le sport : les candidatures déjà reçues montrent le CV du joueur dans ce sport ;
  // - la date de publication : corriger un mot ne fait pas remonter l'annonce en haut de la liste ;
  // - la date de fin : pour repartir pour 60 jours, il faut la rouvrir (PATCH, plus bas).
  router.put('/ads/:id', requireRole('club'), requireVerified, async (req, res) => {
    const ad = await ownAd(req);
    const { content } = await readContent({ ...req.body, sport_code: ad.sport_code });
    // Enregistrer sans rien changer ne compte pas comme une modification.
    if (Object.keys(content).some(name => content[name] !== ad[name])) {
      const { rows } = await pool.query(`
        UPDATE ads SET position_code = $1, division = $2, foot = $3, title = $4, description = $5, team_kind = $6, edited_at = now()
        WHERE id = $7 AND NOT closed_by_admin
          AND EXISTS (SELECT 1 FROM club_ad_sports c
                      WHERE c.id = ads.club_id AND c.sport_code = ads.sport_code AND c.id = $8 AND c.user_id = $9)
        RETURNING id`, [...Object.values(content), ad.id, req.user.club_id, req.user.id]);
      if (!rows[0]) throw new HttpError(403, 'Tu ne peux pas modifier cette annonce.');
    }
    res.json({ id: ad.id });
  });

  // Clôturer ou rouvrir une annonce. Rouvrir la remet en ligne pour 60 jours.
  router.patch('/ads/:id', requireRole('club'), async (req, res) => {
    if (typeof req.body?.is_open !== 'boolean') throw new HttpError(400, 'is_open doit valoir true ou false.');
    const ad = await ownAd(req);
    const { rows } = await openAd(pool.query(`
      UPDATE ads SET is_open = $1, open_until = CASE
        WHEN $1 AND NOT ${IS_OPEN} THEN statement_timestamp() + make_interval(days => $4::int)
        ELSE open_until END
      WHERE id = $2 AND club_id = $3 AND NOT closed_by_admin
        AND (NOT $1 OR EXISTS (SELECT 1 FROM club_ad_sports c
             WHERE c.id = ads.club_id AND c.sport_code = ads.sport_code AND c.user_id = $5))
      RETURNING id, ${IS_OPEN} AS is_open`,
    [req.body.is_open, ad.id, req.user.club_id, OPEN_DAYS, req.user.id]));
    if (!rows[0]) throw new HttpError(403, 'Tu ne peux pas rouvrir cette annonce.');
    res.json(rows[0]);
  });

  // Signaler une annonce. Il faut un compte confirmé : cela évite les signalements en masse.
  router.post('/ads/:id/reports', requireRole('player', 'club'), requireVerified, async (req, res) => {
    const adId = id(req.params.id);
    const reason = choice(req.body, 'reason', 'Motif', ['fake', 'abusive', 'scam', 'other']);
    const details = text(req.body, 'details', 'Précisions', { max: 1000, optional: true });
    const ad = await pool.query(`${selectAd()} WHERE ads.id = $1`, [adId]);
    if (!ad.rows[0]) throw new HttpError(404, 'Cette annonce n’existe pas.');
    if (await limits.tooMany('report', req.user.id)) {
      throw new HttpError(429, 'Tu as envoyé 10 signalements en 24 heures, le maximum. Réessaie demain, ou écris-nous si c’est urgent.');
    }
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
