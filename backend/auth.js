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

async function openSession(pool, res, userId) {
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await pool.query('DELETE FROM sessions WHERE expires_at < now()'); // ménage
  await pool.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
    [fingerprint(token), userId, expiresAt]);
  res.cookie(COOKIE, token, { ...cookieOptions, expires: expiresAt });
}

async function closeSession(pool, req, res) {
  const token = readToken(req);
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [fingerprint(token)]);
  res.clearCookie(COOKIE, cookieOptions);
}

// Remplit req.user avec le compte connecté, ou null pour un visiteur.
function readSession(pool) {
  return async (req, res, next) => {
    req.user = null;
    const token = readToken(req);
    if (token) {
      const { rows } = await pool.query(`
        SELECT users.id, users.email, users.role, players.id AS player_id, clubs.id AS club_id
        FROM sessions
        JOIN users        ON users.id = sessions.user_id
        LEFT JOIN players ON players.user_id = users.id
        LEFT JOIN clubs   ON clubs.user_id = users.id
        WHERE sessions.token_hash = $1 AND sessions.expires_at > now()`, [fingerprint(token)]);
      req.user = rows[0] || null;
    }
    next();
  };
}

// À placer devant une route réservée : requireRole('club').
// 401 = pas connecté ; 403 = connecté, mais pas avec le bon type de compte.
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) throw new HttpError(401, 'Connecte-toi pour continuer.');
    if (!roles.includes(req.user.role)) {
      throw new HttpError(403, roles[0] === 'club' ? 'Action réservée aux clubs.' : 'Action réservée aux joueurs.');
    }
    next();
  };
}

module.exports = { hashPassword, checkPassword, openSession, closeSession, readSession, requireRole };
