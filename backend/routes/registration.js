const express = require('express');
const { randomBytes, createHash } = require('node:crypto');
const { hashPassword, createSession, setSessionCookie, linkToken, LINK_EXPIRED } = require('../auth');
const { HttpError, email, password, choice } = require('../validate');
const { transaction } = require('../transaction');

const { network } = require('../limits');

const digest = value => createHash('sha256').update(value).digest();

// La page à ouvrir après l'inscription. Une invitation d'équipe mène à son onglet : le secret du lien n'est jamais dans l'adresse.
function returnPage(value) {
  if (typeof value !== 'string' || value.length > 1500) return null;
  if (value === 'equipes.html#invitations') return value;
  if (/^(index|offres|publier|sport)\.html(?:\?[^#\s]*)?$/.test(value)) return value;
  return /^offre\.html\?id=\d+$/.test(value) ? value : null;
}

async function pending(pool, body) {
  const hash = Buffer.from(linkToken(body), 'hex');
  const { rows } = await pool.query('SELECT mercasport_v2.pending_registration_email($1) AS email', [hash]);
  if (!rows[0].email) throw new HttpError(400, LINK_EXPIRED);
  return { hash, address: rows[0].email };
}

module.exports = (pool, sendLink, limits) => {
  const router = express.Router();

  router.post('/auth/register', async (req, res) => {
    const address = email(req.body);
    if (Buffer.byteLength(address) > 254 || Object.keys(req.body).some(k => !['email', 'retour'].includes(k))) {
      throw new HttpError(400, 'Indique uniquement ton adresse e-mail.', 'email');
    }
    const retour = returnPage(req.body.retour);
    if (await limits.tooMany('register', network(req.ip)) || await limits.tooMany('registerEmail', address)) {
      throw new HttpError(429, 'Trop de demandes. Réessaie dans 15 minutes.');
    }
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
    if (await limits.tooMany('registerFinish', hash.toString('hex'))) {
      throw new HttpError(429, 'Trop de demandes. Réessaie dans 15 minutes.');
    }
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
