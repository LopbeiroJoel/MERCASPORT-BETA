// Aperçu de la branche d'intégration. Le compte Neon de test n'installe
// rien. Seule la démo en mémoire construit et remplit ses propres tables.
const fs = require('node:fs');
const path = require('node:path');
const { createHmac, randomBytes } = require('node:crypto');
const cookie = require('cookie');
const signature = require('cookie-signature');
const { createLimits } = require('./limits');
const { HttpError } = require('./validate');

async function openInMemory() {
  const { PGlite } = require('@electric-sql/pglite');
  const { installSite } = require('../scripts/site-database');
  const db = new PGlite();
  try {
    await installSite(db);
    await db.exec(fs.readFileSync(path.join(__dirname, '../database/seed.sql'), 'utf8'));
    await db.exec(fs.readFileSync(path.join(__dirname, '../database/demo-teams.sql'), 'utf8'));
    return db;
  } catch (error) {
    await db.close().catch(() => {});
    throw error;
  }
}

function createPreviewPool(url) {
  if (url !== undefined) return require('./preview-db').createTestPool(url);

  // Une seule initialisation, même si plusieurs requêtes arrivent ensemble.
  let ready;
  function database() {
    ready ??= openInMemory().catch(error => {
      ready = undefined;
      throw error;
    });
    return ready;
  }
  return {
    async query(...args) { return (await database()).query(...args); },
    async transaction(work) { return (await database()).transaction(work); },
  };
}

// Partagée par les instances d'un seul déploiement. Les compteurs et les
// cookies ont chacun leur clé et n'utilisent aucun secret de production.
function previewAuth(pool, key = process.env.VERCEL_URL
  ? fs.readFileSync(path.join(__dirname, 'preview.key'))
  : randomBytes(32)) {
  const secret = createHmac('sha256', key).update('mercasport-preview-limits').digest();
  return { sessions: previewSessions(key), limits: createLimits(pool, { secret }) };
}

async function findDemoUser(pool, id) {
  const { rows } = await pool.query(`
    SELECT u.id, u.email, u.role, u.email_verified_at IS NOT NULL AS verified, u.email_alerts,
           p.id AS player_id, c.id AS club_id
    FROM users u LEFT JOIN players p ON p.user_id=u.id LEFT JOIN clubs c ON c.user_id=u.id
    WHERE u.id=$1 AND NOT u.is_blocked AND u.role IN ('player', 'club')
      AND u.email LIKE '%@mercasport.example'`, [id]);
  return rows[0] ?? null;
}

function previewSessions(key) {
  const name = '__Host-mercasport_preview';
  const options = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' };
  return {
    async openSession(pool, res, userId) {
      // La route de connexion a déjà vérifié le mot de passe du compte.
      if (!await findDemoUser(pool, userId)) throw new HttpError(401, 'E-mail ou mot de passe incorrect.');
      const expires = new Date(Date.now() + 8 * 60 * 60 * 1000);
      const value = [userId, expires.getTime(), randomBytes(16).toString('hex')].join(':');
      res.cookie(name, signature.sign(value, key), { ...options, expires });
    },
    closeSession(pool, req, res) {
      res.clearCookie(name, options);
    },
    readSession(pool) {
      return async (req, res, next) => {
        req.user = null;
        const token = cookie.parse(req.headers.cookie || '')[name];
        const value = token && signature.unsign(token, key);
        if (value) {
          const [id, expires] = value.split(':');
          if (Number(expires) > Date.now()) req.user = await findDemoUser(pool, id);
        }
        next();
      };
    },
  };
}

module.exports = { createPreviewPool, previewAuth, previewSessions };
