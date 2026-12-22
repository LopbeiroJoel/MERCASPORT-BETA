const express = require('express');
const { randomBytes, createHash } = require('node:crypto');
const { hashPassword, createSession, setSessionCookie, linkToken, LINK_EXPIRED } = require('../auth');
const { HttpError, email, password, choice } = require('../validate');
const { transaction } = require('../transaction');
const { network } = require('../limits');

const digest = value => createHash('sha256').update(value).digest();

async function pending(pool, body) {
  const hash = Buffer.from(linkToken(body), 'hex');
  const { rows } = await pool.query('SELECT mercasport_v2.pending_registration_email($1) AS email', [hash]);
  if (!rows[0].email) throw new HttpError(400, LINK_EXPIRED);
  return { hash, address: rows[0].email };
}

// limits compte les essais dans la base, sans garder l'adresse IP ni l'e-mail en clair : voir backend/limits.js.
module.exports = (pool, sendLink, limits) => {
  const router = express.Router();

  async function limit(kind, who) {
    if (await limits.tooMany(kind, who)) throw new HttpError(429, 'Trop de demandes. Réessaie dans 15 minutes.');
  }

  router.post('/auth/register', async (req, res) => {
    const address = email(req.body);
    if (Buffer.byteLength(address) > 254 || Object.keys(req.body).some(k => !['email', 'retour'].includes(k))) {
      throw new HttpError(400, 'Indique uniquement ton adresse e-mail.', 'email');
    }
    // Après l'inscription, on revient à la page demandée : une page de notre site seulement (même règle que nextPage, dans js/ui.js).
    const retour = typeof req.body.retour === 'string' && req.body.retour.length <= 300
      && /^[a-z]+\.html(\?[\w%&=+*.-]*)?$/.test(req.body.retour) ? req.body.retour : null;
    await limit('register', network(req.ip));
    await limit('registerEmail', address);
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
    const secret = await password(req.body);
    await limit('registerFinish', hash.toString('hex'));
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
