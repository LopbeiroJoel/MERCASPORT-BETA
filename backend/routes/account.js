// Compte : inscription, connexion, déconnexion, profil, e-mail et mot de passe.
const express = require('express');
const {
  hashPassword, checkPassword, openSession, closeSession, closeSessions, requireRole, requireLogin,
  createToken, linkToken, LINK_EXPIRED,
} = require('../auth');
const { HttpError, text, choice, email, password, website, sportFields } = require('../validate');
const { exportData, deleteAccount } = require('../privacy');
const { network } = require('../limits');

// La langue de la page, annoncée par frontend/js/api.js : l'e-mail part dans la même.
const langOf = req => req.acceptsLanguages('fr', 'en') || 'fr';

// sendLink envoie un e-mail avec un lien : voir backend/mail.js. limits compte les essais : voir backend/limits.js.
module.exports = (pool, sendLink, limits) => {
  const router = express.Router();
  let fakeHash; // sert à répondre aussi lentement quand l'e-mail n'existe pas

  // La fiche complète de la personne connectée.
  async function findAccount(user) {
    const account = { role: user.role, email: user.email, verified: user.verified, email_alerts: user.email_alerts, profile: null };
    if (user.role === 'admin') return account;           // un admin n'a pas de fiche
    const table = user.role === 'club'
      ? `SELECT id, name, city, description, contact_name, contact_role, website, status, review_note
         FROM clubs WHERE user_id = $1`
      : 'SELECT id, first_name, last_name, city, phone, sport_code, position_code, foot, bio FROM players WHERE user_id = $1';
    const { rows } = await pool.query(table, [user.id]);
    return { ...account, profile: rows[0] };
  }

  // Ce qu'on demande à un club pour vérifier qui il est.
  const clubIdentity = body => [
    text(body, 'name', 'Nom du club', { max: 150 }),
    text(body, 'contact_name', 'Ton nom', { max: 150 }),
    text(body, 'contact_role', 'Ton rôle dans le club', { max: 100 }),
    website(body),
  ];

  // Redemande le mot de passe avant une action sensible. « field » : le champ à signaler en cas d'erreur.
  async function confirmPassword(userId, value, field) {
    if (await limits.tooMany('password', userId)) throw new HttpError(429, 'Trop d’essais. Attends 15 minutes avant de recommencer.');
    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
    const valid = typeof value === 'string' && value.length <= 200 && await checkPassword(value, rows[0].password_hash);
    if (!valid) throw new HttpError(400, 'Mot de passe actuel incorrect.', field);
    await limits.reset('password', userId);
  }

  router.post('/auth/register', async (req, res) => {
    const role = choice(req.body, 'role', 'Type de compte', ['player', 'club']);
    const mail = email(req.body);
    const secret = password(req.body);
    const city = text(req.body, 'city', 'Ville', { max: 100 });
    const names = role === 'club'
      ? clubIdentity(req.body)
      : [text(req.body, 'first_name', 'Prénom', { max: 100 }), text(req.body, 'last_name', 'Nom', { max: 100 })];
    // Au lancement, toutes les divisions sont seniors : les comptes joueurs sont réservés aux 18 ans et plus.
    // La page envoie true quand la case est cochée. On ne demande pas la date de naissance.
    if (role === 'player' && req.body.adult !== true) {
      throw new HttpError(400, 'MercaSport est réservé aux joueurs de 18 ans ou plus pour le moment : coche la case pour le confirmer.', 'adult');
    }

    // Compté ici, une fois les champs corrects : une faute de frappe ne coûte pas un essai.
    if (await limits.tooMany('register', network(req.ip))) {
      throw new HttpError(429, 'Trop d’inscriptions depuis cette connexion. Réessaie dans une heure.');
    }

    // WITH crée le compte, puis sa fiche, dans une seule requête :
    // soit les deux sont créés, soit aucun. Un club commence « en attente » (voir schema.sql).
    const profileSql = role === 'club'
      ? `INSERT INTO clubs (user_id, city, name, contact_name, contact_role, website)
         SELECT id, $4, $5, $6, $7, $8 FROM new_user RETURNING user_id`
      : 'INSERT INTO players (user_id, city, first_name, last_name) SELECT id, $4, $5, $6 FROM new_user RETURNING user_id';
    let userId;
    try {
      const { rows } = await pool.query(`
        WITH new_user AS (
          INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id
        ) ${profileSql}`, [mail, await hashPassword(secret), role, city, ...names]);
      userId = rows[0].user_id;
    } catch (error) {
      // 23505 est le code PostgreSQL de « cette valeur existe déjà ».
      if (error.code === '23505') throw new HttpError(409, 'Un compte existe déjà avec cet e-mail. Connecte-toi.', 'email');
      throw error;
    }
    await openSession(pool, res, userId, langOf(req));
    await sendLink('verify', mail, await createToken(pool, userId, 'verify', mail), langOf(req));
    res.status(201).json({ role });
  });

  router.post('/auth/login', async (req, res) => {
    const mail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const secret = typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : '';
    if (!mail || !secret) throw new HttpError(400, 'Remplis ton e-mail et ton mot de passe.');

    // Deux comptes : cette adresse IP sur cet e-mail, et cette adresse IP sur tous les e-mails.
    const address = network(req.ip);
    if (await limits.tooMany('login', address, mail) || await limits.tooMany('loginAddress', address)) {
      throw new HttpError(429, 'Trop d’essais. Attends 15 minutes avant de recommencer.');
    }

    const { rows } = await pool.query('SELECT id, role, password_hash, is_blocked FROM users WHERE email = $1', [mail]);
    fakeHash ??= await hashPassword('aucun-compte');
    const valid = await checkPassword(secret, rows[0]?.password_hash || fakeHash);
    // Même message dans les deux cas : on ne révèle pas quels e-mails sont inscrits.
    if (!rows[0] || !valid) throw new HttpError(401, 'E-mail ou mot de passe incorrect.');
    // Le mot de passe est bon : cet essai ne compte pas.
    await limits.reset('login', address, mail);
    await limits.forgive('loginAddress', address);
    // Dit seulement à qui connaît le mot de passe : les autres n'apprennent rien sur ce compte.
    if (rows[0].is_blocked) throw new HttpError(403, 'Ce compte a été bloqué par l’équipe de MercaSport.');
    await openSession(pool, res, rows[0].id, langOf(req));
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

  // ----- Confirmer son adresse e-mail -----

  // Renvoyer le lien de confirmation. L'ancien lien ne marche plus.
  router.post('/auth/send-verification', requireLogin, async (req, res) => {
    if (req.user.verified) throw new HttpError(409, 'Ton adresse e-mail est déjà confirmée.');
    if (await limits.tooMany('link', req.user.id)) throw new HttpError(429, 'Trop de demandes. Regarde dans tes courriers indésirables, ou réessaie dans une heure.');
    await sendLink('verify', req.user.email, await createToken(pool, req.user.id, 'verify', req.user.email), langOf(req));
    res.json({ message: `Un nouveau lien vient d’être envoyé à ${req.user.email}.` });
  });

  // La page verifier-email.html envoie ici le jeton du lien.
  // Le compte prend l'adresse à qui le lien a été envoyé : c'est aussi ce qui sert à changer d'e-mail.
  router.post('/auth/verify-email', async (req, res) => {
    const hash = linkToken(req.body);
    try {
      // Une seule requête : le lien est effacé (DELETE) et le compte mis à jour (UPDATE).
      // Un lien expiré est effacé lui aussi, mais ne met rien à jour.
      const { rows } = await pool.query(`
        WITH used AS (
          DELETE FROM tokens WHERE token_hash = $1 AND purpose = 'verify' RETURNING user_id, email, expires_at
        )
        UPDATE users SET email = used.email, email_verified_at = now()
        FROM used WHERE users.id = used.user_id AND used.expires_at > now()
        RETURNING users.email`, [hash]);
      if (!rows[0]) throw new HttpError(400, LINK_EXPIRED);
      res.json({ email: rows[0].email });
    } catch (error) {
      // Quelqu'un s'est inscrit avec cette adresse entre-temps : rien n'est modifié.
      if (error.code === '23505') throw new HttpError(409, 'Cette adresse est déjà utilisée par un autre compte.');
      throw error;
    }
  });

  // ----- Mot de passe oublié -----

  router.post('/auth/forgot-password', async (req, res) => {
    const mail = email(req.body);
    // La limite est la même que le compte existe ou non : elle ne révèle rien.
    if (await limits.tooMany('forgotAddress', network(req.ip)) || await limits.tooMany('forgotEmail', mail)) {
      throw new HttpError(429, 'Trop de demandes. Regarde dans tes courriers indésirables, ou réessaie dans une heure.');
    }
    const { rows } = await pool.query('SELECT id FROM users WHERE email = $1', [mail]);
    if (rows[0]) await sendLink('reset', mail, await createToken(pool, rows[0].id, 'reset'), langOf(req));
    // Même réponse dans les deux cas : on ne révèle pas quels e-mails sont inscrits.
    res.json({ message: 'Si un compte existe avec cette adresse, un lien vient de lui être envoyé. Il est valable 1 heure.' });
  });

  // La page nouveau-mot-de-passe.html envoie ici le jeton et le nouveau mot de passe.
  router.post('/auth/reset-password', async (req, res) => {
    const hash = linkToken(req.body);
    const secret = password(req.body);   // vérifié avant d'utiliser le lien : une faute de frappe ne le gâche pas
    // Ouvrir le lien prouve qu'on lit cette boîte e-mail : l'adresse devient confirmée.
    const { rows } = await pool.query(`
      WITH used AS (
        DELETE FROM tokens WHERE token_hash = $1 AND purpose = 'reset' RETURNING user_id, expires_at
      )
      UPDATE users SET password_hash = $2, email_verified_at = COALESCE(email_verified_at, now())
      FROM used WHERE users.id = used.user_id AND used.expires_at > now()
      RETURNING users.id`, [hash, await hashPassword(secret)]);
    if (!rows[0]) throw new HttpError(400, LINK_EXPIRED);
    await closeSessions(pool, rows[0].id);   // tous les navigateurs connectés à ce compte sont déconnectés
    res.json({ ok: true });
  });

  // ----- Depuis le profil -----

  // Changer de mot de passe : l'ancien est demandé. Les autres navigateurs sont déconnectés.
  router.patch('/auth/password', requireLogin, async (req, res) => {
    const secret = password(req.body);
    await confirmPassword(req.user.id, req.body?.current_password, 'current_password');
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [await hashPassword(secret), req.user.id]);
    await closeSessions(pool, req.user.id, req);   // sauf celui qui fait la demande
    await pool.query("DELETE FROM tokens WHERE user_id = $1 AND purpose = 'reset'", [req.user.id]);
    res.json({ ok: true });
  });

  // Changer d'e-mail : un lien part à la nouvelle adresse, qui ne remplace l'ancienne qu'une fois ouvert.
  // Le mot de passe est demandé : sinon, quelqu'un qui trouve une session ouverte pourrait
  // mettre son adresse, puis faire « mot de passe oublié » et prendre le compte.
  router.patch('/auth/email', requireLogin, async (req, res) => {
    const mail = email(req.body);
    await confirmPassword(req.user.id, req.body?.password, 'password');
    if (mail === req.user.email) throw new HttpError(400, 'C’est déjà ton adresse e-mail.', 'email');
    const taken = await pool.query('SELECT 1 FROM users WHERE email = $1', [mail]);
    if (taken.rows[0]) throw new HttpError(409, 'Cette adresse est déjà utilisée par un autre compte.', 'email');
    if (await limits.tooMany('link', req.user.id)) throw new HttpError(429, 'Trop de demandes. Regarde dans tes courriers indésirables, ou réessaie dans une heure.');
    await sendLink('newEmail', mail, await createToken(pool, req.user.id, 'verify', mail), langOf(req));
    res.json({ message: `Un lien vient d’être envoyé à ${mail}. Ton adresse changera quand tu l’auras ouvert.` });
  });

  // ----- Alertes par e-mail -----

  // Garder ou couper les alertes (voir backend/alerts.js). Un admin n'en reçoit pas.
  router.patch('/auth/alerts', requireRole('player', 'club'), async (req, res) => {
    if (typeof req.body?.email_alerts !== 'boolean') throw new HttpError(400, 'Demande invalide : true ou false attendu.');
    await pool.query('UPDATE users SET email_alerts = $1 WHERE id = $2', [req.body.email_alerts, req.user.id]);
    res.json({ email_alerts: req.body.email_alerts });
  });

  // ----- Mes données -----

  // Télécharger ses données : un fichier JSON, seulement avec celles de la personne connectée.
  router.get('/my/data', requireLogin, async (req, res) => {
    res.attachment(`mercasport-mes-donnees-${new Date().toISOString().slice(0, 10)}.json`); // « à enregistrer », pas à afficher
    res.send(JSON.stringify(await exportData(pool, req.user), null, 2));
  });

  // Supprimer son compte : le mot de passe est demandé, puis tout est effacé de la base (voir backend/privacy.js).
  router.delete('/account', requireLogin, async (req, res) => {
    await confirmPassword(req.user.id, req.body?.password, 'password');
    if (!await deleteAccount(pool, req.user.id)) {
      throw new HttpError(409, 'Tu es le dernier administrateur : crée un autre compte admin avant de supprimer le tien.');
    }
    await closeSession(pool, req, res);   // efface le cookie
    res.json({ ok: true });
  });

  // PATCH = modifier une donnée qui existe déjà.
  router.patch('/profile', requireRole('player', 'club'), async (req, res) => {
    const city = text(req.body, 'city', 'Ville', { max: 100 });
    if (req.user.role === 'club') {
      const description = text(req.body, 'description', 'Présentation', { max: 1000, optional: true });
      // Un club validé qui change de nom ou de site repasse en vérification : sinon il suffirait
      // d'être validé une fois pour prendre ensuite le nom d'un autre club.
      // Un club refusé qui corrige sa fiche demande une nouvelle vérification.
      await pool.query(`
        UPDATE clubs SET name = $1::text, contact_name = $2, contact_role = $3, website = $4::text,
          city = $5, description = $6,
          status = CASE WHEN status = 'rejected' OR name <> $1::text OR website <> $4::text THEN 'pending' ELSE status END
        WHERE id = $7`, [...clubIdentity(req.body), city, description, req.user.club_id]);
    } else {
      const { sport, position, foot } = await sportFields(pool, req.body, { optional: true });
      await pool.query(`
        UPDATE players SET first_name = $1, last_name = $2, city = $3, phone = $4,
          sport_code = $5, position_code = $6, foot = $7, bio = $8 WHERE id = $9`, [
        text(req.body, 'first_name', 'Prénom', { max: 100 }),
        text(req.body, 'last_name', 'Nom', { max: 100 }),
        city,
        text(req.body, 'phone', 'Téléphone', { max: 30, optional: true }) || null,
        sport, position, foot,
        text(req.body, 'bio', 'Présentation', { max: 1000, optional: true }),
        req.user.player_id,
      ]);
    }
    res.json(await findAccount(req.user));
  });

  return router;
};
