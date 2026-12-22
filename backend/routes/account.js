// Compte : inscription, connexion, déconnexion, profil.
const express = require('express');
const { hashPassword, checkPassword, openSession, closeSession, requireRole } = require('../auth');
const { FEET, HttpError, text, choice, email, password } = require('../validate');

// Limite les essais de mot de passe : 10 échecs en 15 minutes, puis pause.
// La liste vit dans la mémoire du serveur : elle repart de zéro s'il redémarre.
const MAX_FAILURES = 10;
const WINDOW = 15 * 60 * 1000;

module.exports = pool => {
  const router = express.Router();
  const failures = new Map();
  let fakeHash; // sert à répondre aussi lentement quand l'e-mail n'existe pas

  // La fiche complète de la personne connectée.
  async function findAccount(user) {
    const table = user.role === 'club'
      ? 'SELECT id, name, city, description FROM clubs WHERE user_id = $1'
      : 'SELECT id, first_name, last_name, city, phone, position_code, foot, bio FROM players WHERE user_id = $1';
    const { rows } = await pool.query(table, [user.id]);
    return { role: user.role, email: user.email, profile: rows[0] };
  }

  router.post('/auth/register', async (req, res) => {
    const role = choice(req.body, 'role', 'Type de compte', ['player', 'club']);
    const mail = email(req.body);
    const secret = password(req.body);
    const city = text(req.body, 'city', 'Ville', { max: 100 });
    const names = role === 'club'
      ? [text(req.body, 'name', 'Nom du club', { max: 150 })]
      : [text(req.body, 'first_name', 'Prénom', { max: 100 }), text(req.body, 'last_name', 'Nom', { max: 100 })];

    // WITH crée le compte, puis sa fiche, dans une seule requête :
    // soit les deux sont créés, soit aucun.
    const profileSql = role === 'club'
      ? 'INSERT INTO clubs (user_id, city, name) SELECT id, $4, $5 FROM new_user RETURNING user_id'
      : 'INSERT INTO players (user_id, city, first_name, last_name) SELECT id, $4, $5, $6 FROM new_user RETURNING user_id';
    try {
      const { rows } = await pool.query(`
        WITH new_user AS (
          INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id
        ) ${profileSql}`, [mail, await hashPassword(secret), role, city, ...names]);
      await openSession(pool, res, rows[0].user_id);
    } catch (error) {
      // 23505 est le code PostgreSQL de « cette valeur existe déjà ».
      if (error.code === '23505') throw new HttpError(409, 'Un compte existe déjà avec cet e-mail. Connecte-toi.', 'email');
      throw error;
    }
    res.status(201).json({ role });
  });

  router.post('/auth/login', async (req, res) => {
    const mail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const secret = typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : '';
    if (!mail || !secret) throw new HttpError(400, 'Remplis ton e-mail et ton mot de passe.');

    const key = `${req.ip} ${mail}`;
    const now = Date.now();
    for (const [name, entry] of failures) if (entry.until < now) failures.delete(name);
    if (failures.get(key)?.count >= MAX_FAILURES) {
      throw new HttpError(429, 'Trop d’essais. Attends 15 minutes avant de recommencer.');
    }

    const { rows } = await pool.query('SELECT id, role, password_hash FROM users WHERE email = $1', [mail]);
    fakeHash ??= await hashPassword('aucun-compte');
    const valid = await checkPassword(secret, rows[0]?.password_hash || fakeHash);
    if (!rows[0] || !valid) {
      const entry = failures.get(key) || { count: 0, until: now + WINDOW };
      entry.count += 1;
      failures.set(key, entry);
      // Même message dans les deux cas : on ne révèle pas quels e-mails sont inscrits.
      throw new HttpError(401, 'E-mail ou mot de passe incorrect.');
    }
    failures.delete(key);
    await openSession(pool, res, rows[0].id);
    res.json({ role: rows[0].role });
  });

  router.post('/auth/logout', async (req, res) => {
    await closeSession(pool, req, res);
    res.json({ ok: true });
  });

  // Qui est connecté ? null pour un visiteur : ce n'est pas une erreur.
  router.get('/auth/me', async (req, res) => {
    res.json(req.user ? await findAccount(req.user) : null);
  });

  // PATCH = modifier une donnée qui existe déjà.
  router.patch('/profile', requireRole('player', 'club'), async (req, res) => {
    const city = text(req.body, 'city', 'Ville', { max: 100 });
    if (req.user.role === 'club') {
      const name = text(req.body, 'name', 'Nom du club', { max: 150 });
      const description = text(req.body, 'description', 'Présentation', { max: 1000, optional: true });
      await pool.query('UPDATE clubs SET name = $1, city = $2, description = $3 WHERE id = $4',
        [name, city, description, req.user.club_id]);
    } else {
      const { rows } = await pool.query('SELECT code FROM positions');
      await pool.query(`
        UPDATE players SET first_name = $1, last_name = $2, city = $3, phone = $4,
          position_code = $5, foot = $6, bio = $7 WHERE id = $8`, [
        text(req.body, 'first_name', 'Prénom', { max: 100 }),
        text(req.body, 'last_name', 'Nom', { max: 100 }),
        city,
        text(req.body, 'phone', 'Téléphone', { max: 30, optional: true }) || null,
        choice(req.body, 'position_code', 'Poste', rows.map(row => row.code), { optional: true }),
        choice(req.body, 'foot', 'Pied fort', FEET, { optional: true }),
        text(req.body, 'bio', 'Présentation', { max: 1000, optional: true }),
        req.user.player_id,
      ]);
    }
    res.json(await findAccount(req.user));
  });

  return router;
};
