// L'inscription : demander un lien par e-mail, puis choisir son type de compte et son mot de passe.
// Le profil du joueur ou la fiche du club viennent juste après : voir routes/onboarding.js.
const express = require('express');
const { hashPassword, createSession, setSessionCookie, linkToken, LINK_EXPIRED } = require('../auth');
const { HttpError, email, password, choice, langOf } = require('../validate');
const { one } = require('../queries');
const { transaction } = require('../transaction');
const { network } = require('../limits');
const { newToken, fingerprint } = require('../tokens');

const tooManyRequests = () => new HttpError(429, 'Trop de demandes. Réessaie dans 15 minutes.');

// Pour l'inscription, la base garde l'empreinte du jeton en octets (BYTEA), pas en texte.
const toBytes = hash => Buffer.from(hash, 'hex');

// La page à ouvrir après l'inscription. Une invitation d'équipe mène à son onglet : le secret du lien n'est jamais dans l'adresse.
function returnPage(value) {
  if (typeof value !== 'string' || value.length > 1500) return null;
  if (value === 'equipes.html#invitations') return value;
  if (/^(index|offres|publier|sport)\.html(?:\?[^#\s]*)?$/.test(value)) return value;
  return /^offre\.html\?id=\d+$/.test(value) ? value : null;
}

// L'inscription commencée avec le lien reçu : l'empreinte de son jeton, et l'adresse e-mail à confirmer.
async function pending(pool, body) {
  const hash = toBytes(linkToken(body));
  const { email: address } = await one(pool, 'SELECT mercasport_v2.pending_registration_email($1) AS email', [hash]);
  if (!address) throw new HttpError(400, LINK_EXPIRED);
  return { hash, address };
}

// limits compte les essais : voir backend/limits.js.
module.exports = (pool, sendLink, limits) => {
  const router = express.Router();

  router.post('/auth/register', async (req, res) => {
    const address = email(req.body);
    if (Buffer.byteLength(address) > 254 || Object.keys(req.body).some(k => !['email', 'retour'].includes(k))) {
      throw new HttpError(400, 'Indique uniquement ton adresse e-mail.', 'email');
    }
    const retour = returnPage(req.body.retour);
    if (await limits.tooMany('register', network(req.ip)) || await limits.tooMany('registerEmail', address)) {
      throw tooManyRequests();
    }
    const token = newToken();
    const { issued } = await one(pool, 'SELECT mercasport_v2.request_email_registration($1, $2) AS issued',
      [address, toBytes(fingerprint(token))]);
    if (issued) {
      const sent = await sendLink('registration', address, token, langOf(req), { retour });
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
    if (await limits.tooMany('registerFinish', hash.toString('hex'))) throw tooManyRequests();
    const passwordHash = await hashPassword(secret);
    const session = await transaction(pool, async db => {
      // 003 relit l'expiration et le dernier jeton sous verrou après le calcul du mot de passe.
      const { id } = await one(db, 'SELECT mercasport_v2.finish_registration($1,$2,$3) AS id', [hash, passwordHash, role]);
      if (!id) throw new HttpError(400, LINK_EXPIRED);
      return createSession(db, id, langOf(req));
    });
    setSessionCookie(res, session);
    res.status(201).json({ role });
  });

  return router;
};
