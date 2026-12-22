const express = require('express');
const { randomBytes, createHash } = require('node:crypto');
const { hashPassword, createSession, setSessionCookie, linkToken, LINK_EXPIRED } = require('../auth');
const { HttpError, email, password, choice } = require('../validate');
const { transaction } = require('../transaction');

const digest = value => createHash('sha256').update(value).digest();

// Compteurs partagés entre les instances du serveur, sans conserver l'adresse ou l'IP en clair.
async function limit(pool, key, max) {
  const { rows } = await pool.query(`
    INSERT INTO mercasport_v2.registration_limits AS limits (bucket, attempts, expires_at)
    VALUES ($1, 1, now() + interval '15 minutes')
    ON CONFLICT (bucket) DO UPDATE SET
      attempts = CASE WHEN limits.expires_at <= now() THEN 1 ELSE limits.attempts + 1 END,
      expires_at = CASE WHEN limits.expires_at <= now() THEN EXCLUDED.expires_at ELSE limits.expires_at END
    RETURNING attempts`, [digest(key).toString('hex')]);
  if (rows[0].attempts > max) throw new HttpError(429, 'Trop de demandes. Réessaie dans 15 minutes.');
}

async function pending(pool, body) {
  const hash = Buffer.from(linkToken(body), 'hex');
  const { rows } = await pool.query('SELECT mercasport_v2.pending_registration_email($1) AS email', [hash]);
  if (!rows[0].email) throw new HttpError(400, LINK_EXPIRED);
  return { hash, address: rows[0].email };
}

module.exports = (pool, sendLink) => {
  const router = express.Router();

  router.post('/auth/register', async (req, res) => {
    const address = email(req.body);
    if (Buffer.byteLength(address) > 254 || Object.keys(req.body).some(k => !['email', 'retour'].includes(k))) {
      throw new HttpError(400, 'Indique uniquement ton adresse e-mail.', 'email');
    }
    const retour = typeof req.body.retour === 'string' && /^(publier\.html|offre\.html\?id=\d+)$/.test(req.body.retour)
      ? req.body.retour : null;
    await limit(pool, 'ip:' + req.ip, 50);
    await limit(pool, 'mail:' + address, 5);
    const token = randomBytes(32).toString('hex');
    const { rows } = await pool.query('SELECT mercasport_v2.request_email_registration($1, $2) AS issued',
      [address, digest(token)]);
    if (rows[0].issued) {
      const sent = await sendLink('registration', address, token, req.acceptsLanguages('fr', 'en') || 'fr', { retour });
      if (!sent) throw new HttpError(503, 'Envoi impossible pour le moment. Demande un nouveau lien dans quelques minutes.');
    }
    res.status(202).json({ ok: true });
  });

  router.post('/auth/registration/check', async (req, res) => {
    const { address } = await pending(pool, req.body);
    res.json({ email: address });
  });

  router.post('/auth/registration/finish', async (req, res) => {
    const { hash } = await pending(pool, req.body);
    const role = choice(req.body, 'role', 'Type de compte', ['player', 'club']);
    const secret = password(req.body);
    if (!secret.trim()) throw new HttpError(400, 'Choisis un mot de passe avec des caractères visibles.', 'password');
    await limit(pool, 'finish:' + hash.toString('hex'), 5);
    const passwordHash = await hashPassword(secret);
    const lang = req.acceptsLanguages('fr', 'en') || 'fr';
    const session = await transaction(pool, async client => {
      // 003 relit l'expiration et le dernier jeton sous verrou après le calcul du mot de passe.
      const { rows } = await client.query('SELECT mercasport_v2.finish_registration($1,$2,$3) AS id',
        [hash, passwordHash, role]);
      if (!rows[0].id) throw new HttpError(400, LINK_EXPIRED);
      return createSession(client, rows[0].id, lang);
    });
    setSessionCookie(res, session);
    res.status(201).json({ role });
  });

  return router;
};
