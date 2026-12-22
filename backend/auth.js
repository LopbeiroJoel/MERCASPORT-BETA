// Mots de passe et connexion.
const { randomBytes, scrypt, timingSafeEqual, createHash } = require('node:crypto');
const { promisify } = require('node:util');
const { HttpError } = require('./validate');

const scryptAsync = promisify(scrypt);
const COOKIE = 'mercasport_session';
const SESSION_DAYS = 7;
const SCRYPT = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }; // volontairement lent à calculer

// ----- Mots de passe -----
// On ne garde jamais le mot de passe, seulement son empreinte (« hash ») :
// un calcul à sens unique. Le « sel » est un morceau aléatoire qui rend
// deux empreintes différentes même si deux personnes ont le même mot de passe.

async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 32, SCRYPT);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

async function checkPassword(password, stored) {
  const [salt, expected] = stored.split(':').map(part => Buffer.from(part, 'hex'));
  const actual = await scryptAsync(password, salt, 32, SCRYPT);
  return timingSafeEqual(actual, expected);
}

// ----- Sessions -----
// À la connexion, on tire un jeton au hasard. Le navigateur le garde dans un
// cookie ; la base n'en garde que l'empreinte, inutilisable si elle fuit.

const fingerprint = token => createHash('sha256').update(token).digest('hex');

const cookieOptions = {
  httpOnly: true,                                    // illisible par le JavaScript de la page
  sameSite: 'strict',                                // pas envoyé depuis un autre site
  secure: Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production', // HTTPS en ligne
  path: '/',
};

function readToken(req) {
  const cookies = (req.headers.cookie || '').split(';').map(part => part.trim());
  const found = cookies.find(part => part.startsWith(COOKIE + '='));
  return found ? found.slice(COOKIE.length + 1) : null;
}

// « lang » : la langue de la page, gardée pour les e-mails envoyés plus tard (voir backend/privacy.js).
async function createSession(pool, userId, lang) {
  const token = randomBytes(32).toString('hex');
  // Chaque connexion repousse la suppression pour inactivité et annule l'avertissement déjà envoyé.
  await pool.query('UPDATE users SET last_seen_at = now(), inactivity_warned_at = NULL, lang = $2 WHERE id = $1', [userId, lang]);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await pool.query('DELETE FROM sessions WHERE expires_at < now()'); // ménage
  await pool.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
    [fingerprint(token), userId, expiresAt]);
  return { token, expiresAt };
}

function setSessionCookie(res, session) {
  res.cookie(COOKIE, session.token, { ...cookieOptions, expires: session.expiresAt });
}

async function openSession(pool, res, userId, lang) {
  setSessionCookie(res, await createSession(pool, userId, lang));
}

async function closeSession(pool, req, res) {
  const token = readToken(req);
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [fingerprint(token)]);
  res.clearCookie(COOKIE, cookieOptions);
}

// Ferme toutes les sessions d'un compte, sauf celle de la demande « keep » si on la donne.
async function closeSessions(pool, userId, keep = null) {
  const token = keep && readToken(keep);
  await pool.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash IS DISTINCT FROM $2',
    [userId, token ? fingerprint(token) : null]);
}

// Remplit req.user avec le compte connecté, ou null pour un visiteur.
function readSession(pool) {
  return async (req, res, next) => {
    req.user = null;
    const token = readToken(req);
    if (token) {
      const { rows } = await pool.query(`
        SELECT users.id, users.email, users.role, users.email_verified_at IS NOT NULL AS verified, users.email_alerts,
               players.id AS player_id, clubs.id AS club_id
        FROM sessions
        JOIN users        ON users.id = sessions.user_id
        LEFT JOIN players ON players.user_id = users.id
        LEFT JOIN clubs   ON clubs.user_id = users.id
        WHERE sessions.token_hash = $1 AND sessions.expires_at > now() AND NOT users.is_blocked`, [fingerprint(token)]);
      req.user = rows[0] || null;
    }
    next();
  };
}

const FORBIDDEN = {
  player: 'Action réservée aux joueurs.',
  club: 'Action réservée aux clubs.',
  admin: 'Action réservée aux administrateurs.',
};

// À placer devant une route réservée : requireRole('club').
// 401 = pas connecté ; 403 = connecté, mais pas avec le bon type de compte.
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) throw new HttpError(401, 'Connecte-toi pour continuer.');
    if (!roles.includes(req.user.role)) throw new HttpError(403, FORBIDDEN[roles[0]]);
    next();
  };
}

// N'importe quel compte connecté.
const requireLogin = requireRole('player', 'club', 'admin');

// À placer après requireRole : bloque tant que l'adresse e-mail n'est pas confirmée.
function requireVerified(req, res, next) {
  if ((req.user.role === 'player' && !req.user.player_id) || (req.user.role === 'club' && !req.user.club_id)) {
    throw new HttpError(403, 'Termine ton profil pour continuer.');
  }
  if (!req.user.verified) {
    throw new HttpError(403, 'Confirme d’abord ton adresse e-mail : ouvre le lien reçu, ou demande-en un nouveau dans ton profil.');
  }
  next();
}

// ----- Liens envoyés par e-mail -----
// Même principe que les sessions : le jeton part dans l'e-mail, la base n'en garde que l'empreinte.
// verify : confirmer une adresse (24 h). reset : choisir un nouveau mot de passe (1 h).
const TOKEN_HOURS = { verify: 24, reset: 1 };
const LINK_EXPIRED = 'Ce lien a expiré ou a déjà servi. Demande-en un nouveau.';

// Crée un lien et renvoie son jeton. Il remplace le lien précédent du même type : seul le dernier marche.
async function createToken(pool, userId, purpose, email = null) {
  const token = randomBytes(32).toString('hex');
  await pool.query('DELETE FROM tokens WHERE expires_at < now() OR (user_id = $1 AND purpose = $2)', [userId, purpose]);
  await pool.query(`
    INSERT INTO tokens (token_hash, user_id, purpose, email, expires_at)
    VALUES ($1, $2, $3, $4, now() + make_interval(hours => $5::int))`,
  [fingerprint(token), userId, purpose, email, TOKEN_HOURS[purpose]]);
  return token;
}

// Lit le jeton envoyé par la page (64 caractères de 0 à 9 et de a à f) et renvoie son empreinte.
function linkToken(body) {
  const token = body?.token;
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw new HttpError(400, LINK_EXPIRED);
  return fingerprint(token);
}

module.exports = {
  hashPassword, checkPassword, openSession, createSession, setSessionCookie, closeSession, closeSessions, readSession, requireRole, requireLogin, requireVerified,
  createToken, linkToken, LINK_EXPIRED,
};
