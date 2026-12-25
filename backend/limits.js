// Les limites : combien de fois on peut essayer quelque chose, et en combien de temps.
// Le compte est dans la base (table mercasport_v2.registration_limits) : Vercel fait tourner plusieurs serveurs,
// et chacun aurait sinon son propre compte.
const { createHmac, randomBytes } = require('node:crypto');
const { isIPv6 } = require('node:net');
const { one } = require('./queries');

const HOUR = 60;
const DAY = 24 * HOUR;

// max : les essais autorisés. minutes : la durée comptée, à partir du premier essai.
// Si une durée change, changer aussi le message de la route et la page confidentialite.html.
const LIMITS = {
  login:             { max: 10, minutes: 15 },     // mauvais mot de passe : une adresse IP sur un e-mail
  loginAddress:      { max: 50, minutes: 15 },     // mauvais mot de passe : une adresse IP sur tous les e-mails
  password:          { max: 10, minutes: 15 },     // « mot de passe actuel », dans le profil
  register:          { max: 50, minutes: 15 },     // demandes d'inscription par réseau
  registerEmail:     { max: 5, minutes: 15 },      // demandes par adresse
  registerFinish:    { max: 5, minutes: 15 },      // finalisations par lien
  forgotAddress:     { max: 10, minutes: HOUR },   // mot de passe oublié, par adresse IP
  forgotEmail:       { max: 3, minutes: HOUR },    // mot de passe oublié, par e-mail : on ne remplit pas la boîte de quelqu'un
  link:              { max: 5, minutes: HOUR },    // liens demandés depuis un compte (confirmer ou changer son e-mail)
  application:       { max: 20, minutes: DAY },    // candidatures d'un joueur
  report:            { max: 10, minutes: DAY },    // signalements d'un compte
  answerAlert:       { max: 2, minutes: DAY },     // e-mails « le club a répondu », pour une même candidature
  applicationAlert:  { max: 2, minutes: DAY },     // e-mails « nouvelle candidature », pour un même joueur sur une même annonce
  convocationAlert:  { max: 3, minutes: DAY },     // e-mails « tu es convoqué », pour un même joueur et un même match
  teamInvite:        { max: 60, minutes: HOUR },   // invitations et demandes d'un compte pour entrer dans une équipe
  chat:              { max: 90, minutes: 1 },      // messages d'un compte, toutes discussions comprises
};

// ----- L'empreinte -----
// On ne garde jamais l'adresse IP. On en calcule une empreinte avec une clé secrète (« HMAC ») : la même adresse
// donne toujours la même empreinte, mais sans la clé, on ne peut ni la relire ni essayer toutes les adresses possibles.
function readSecret() {
  const secret = process.env.LIMIT_SECRET || '';
  if (secret.length >= 32) return secret;
  if (secret) throw new Error('LIMIT_SECRET est trop court : 32 caractères au moins.');
  if (process.env.VERCEL) throw new Error('LIMIT_SECRET est vide : ajoute-le dans les variables du projet (voir .env.example).');
  return randomBytes(32).toString('hex');          // sur ton ordinateur : une clé au hasard, neuve à chaque démarrage
}

// En IPv6, une box reçoit des milliards d'adresses qui commencent pareil : on ne garde que ce début (les 4 premiers groupes).
// Sinon, il suffirait de changer d'adresse à chaque essai. Une adresse IPv4 (ex. 203.0.113.7) reste entière.
function network(ip = '') {
  if (!isIPv6(ip)) return ip;
  if (ip.includes('.')) return ip.slice(ip.lastIndexOf(':') + 1);       // ::ffff:203.0.113.7 est une adresse IPv4
  const [start, end = ''] = ip.split('::');
  const left = start.split(':').filter(Boolean), right = end.split(':').filter(Boolean);
  const groups = ip.includes('::') ? [...left, ...Array(8 - left.length - right.length).fill('0'), ...right] : left;
  return groups.slice(0, 4).map(group => parseInt(group, 16).toString(16)).join(':');
}

function createLimits(pool, { secret = readSecret() } = {}) {
  const fingerprint = (kind, who) => createHmac('sha256', secret).update(JSON.stringify([kind, who])).digest('hex');

  // Compte un essai, puis dit s'il y en a trop : if (await tooMany('register', network(req.ip))) ...
  // « who » : qui essaie. On compte AVANT de vérifier : des essais lancés en même temps ne passent pas entre les mailles.
  // INSERT ... ON CONFLICT ajoute la ligne ou augmente son compte, en une seule requête : deux essais
  // au même moment sont donc comptés tous les deux.
  async function tooMany(kind, ...who) {
    const { max, minutes } = LIMITS[kind];
    const { attempts } = await one(pool, `
      INSERT INTO mercasport_v2.registration_limits AS limits (bucket, attempts, expires_at)
      VALUES ($1, 1, now() + make_interval(mins => $2::int))
      ON CONFLICT (bucket) DO UPDATE SET
        attempts   = CASE WHEN limits.expires_at <= now() THEN 1 ELSE limits.attempts + 1 END,
        expires_at = CASE WHEN limits.expires_at <= now() THEN excluded.expires_at ELSE limits.expires_at END
      RETURNING attempts`, [fingerprint(kind, who), minutes]);
    await forgetOldAttempts(pool);
    return attempts > max;
  }

  // Retire un essai du compte : le mot de passe était bon.
  async function forgive(kind, ...who) {
    await pool.query(`UPDATE mercasport_v2.registration_limits SET attempts = attempts - 1
      WHERE bucket = $1 AND attempts > 0`, [fingerprint(kind, who)]);
  }

  // Remet le compte à zéro.
  async function reset(kind, ...who) {
    await pool.query('DELETE FROM mercasport_v2.registration_limits WHERE bucket = $1', [fingerprint(kind, who)]);
  }

  return { tooMany, forgive, reset };
}

// Efface les empreintes qui ne servent plus. Fait à chaque essai, et chaque jour par « npm run accounts:cleanup ».
// SKIP LOCKED : si un autre serveur s'occupe déjà d'une ligne, on la lui laisse au lieu d'attendre.
async function forgetOldAttempts(pool) {
  await pool.query(`
    DELETE FROM mercasport_v2.registration_limits WHERE bucket IN (
      SELECT bucket FROM mercasport_v2.registration_limits WHERE expires_at <= now() LIMIT 500 FOR UPDATE SKIP LOCKED)`);
}

module.exports = { createLimits, forgetOldAttempts, network, LIMITS };
