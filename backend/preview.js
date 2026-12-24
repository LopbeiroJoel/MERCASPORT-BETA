// Aperçu de la branche d'intégration. Chaque instance Vercel démarre avec
// une base en mémoire, sans connexion à Neon ni compte administrateur.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const cookie = require('cookie');
const signature = require('cookie-signature');
const { installSite } = require('../scripts/site-database');

async function open() {
  const { PGlite } = require('@electric-sql/pglite');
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

function createPreviewPool() {
  // Une seule initialisation, même si plusieurs requêtes arrivent ensemble.
  let ready;
  function database() {
    ready ??= open().catch(error => {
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

// La base en mémoire change d'une instance à l'autre. Seule la démo utilise
// un cookie signé, limité aux comptes fictifs, le temps de ce déploiement.
function previewSessions(key) {
  const name = '__Host-mercasport_preview';
  const options = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' };
  const secret = key ?? (process.env.VERCEL_URL
    ? fs.readFileSync(path.join(__dirname, 'preview.key'))
    : randomBytes(32));
  return {
    async openSession(pool, res, userId) {
      // La route de connexion a déjà vérifié le mot de passe du compte.
      const expires = new Date(Date.now() + 8 * 60 * 60 * 1000);
      const value = [userId, expires.getTime(), randomBytes(16).toString('hex')].join(':');
      res.cookie(name, signature.sign(value, secret), { ...options, expires });
    },
    closeSession(pool, req, res) {
      res.clearCookie(name, options);
    },
    readSession(pool) {
      return async (req, res, next) => {
        req.user = null;
        const token = cookie.parse(req.headers.cookie || '')[name];
        const value = token && signature.unsign(token, secret);
        if (value) {
          const [id, expires] = value.split(':');
          if (Number(expires) > Date.now()) {
            const { rows } = await pool.query(`
              SELECT u.id, u.email, u.role, u.email_verified_at IS NOT NULL AS verified, u.email_alerts,
                     p.id AS player_id, c.id AS club_id
              FROM users u LEFT JOIN players p ON p.user_id=u.id LEFT JOIN clubs c ON c.user_id=u.id
              WHERE u.id=$1 AND NOT u.is_blocked AND u.role IN ('player', 'club')
                AND u.email LIKE '%@mercasport.example'`, [id]);
            req.user = rows[0] ?? null;
          }
        }
        next();
      };
    },
  };
}

module.exports = { createPreviewPool, previewSessions };
