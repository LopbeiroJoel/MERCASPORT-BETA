// Aperçu de la branche d'intégration (voir preview-branch.js). Le compte Neon de test n'installe
// rien. Seule la démo en mémoire construit et remplit ses propres tables.
const fs = require('node:fs');
const { createHmac, randomBytes } = require('node:crypto');
const cookie = require('cookie');
const signature = require('cookie-signature');
const { createLimits } = require('./limits');
const { one } = require('./queries');
const { KEY_FILE } = require('./preview-branch');
const { HttpError } = require('./validate');

// ----- La base -----

// PGlite et les fichiers SQL ne sont chargés que si on s'en sert : le site en ligne n'en a pas besoin.
async function openInMemory() {
  const { PGlite } = require('@electric-sql/pglite');
  const { installDemo } = require('../scripts/site-database');
  const db = new PGlite();
  try {
    await installDemo(db);
    return db;
  } catch (error) {
    await db.close().catch(() => {});
    throw error;
  }
}

// url : la base de test, qui garde les données. Sans elle, une base en mémoire, perdue à chaque redémarrage.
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

// ----- Les comptes -----

// Partagée par les instances d'un seul déploiement. Les compteurs et les
// cookies ont chacun leur clé et n'utilisent aucun secret de production.
const readKey = () => (process.env.VERCEL_URL ? fs.readFileSync(KEY_FILE) : randomBytes(32));

function previewAuth(pool, key = readKey()) {
  const secret = createHmac('sha256', key).update('mercasport-preview-limits').digest();
  return { sessions: previewSessions(key), limits: createLimits(pool, { secret }) };
}

async function findDemoUser(pool, id) {
  const user = await one(pool, `
    SELECT u.id, u.email, u.role, u.email_verified_at IS NOT NULL AS verified, u.email_alerts,
           p.id AS player_id, c.id AS club_id
    FROM users u LEFT JOIN players p ON p.user_id=u.id LEFT JOIN clubs c ON c.user_id=u.id
    WHERE u.id=$1 AND NOT u.is_blocked AND u.role IN ('player', 'club')
      AND u.email LIKE '%@mercasport.example'`, [id]);
  return user ?? null;
}

// La connexion de l'aperçu, à la place de celle de auth.js : tout est dans un cookie signé, rien dans la base.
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

// Les comptes fictifs sont partagés. Pas d'inscription ni de changement des accès.
// persistent : la base garde les données. On ne modifie alors plus aucun profil.
function closeAccountChanges(app, persistent) {
  const unavailable = (req, res) => res.status(403).json({
    error: 'Cette action est désactivée sur la démo. Utilise un compte de démonstration.',
  });
  app.post(['/auth/register', '/auth/registration/check', '/auth/registration/finish',
    '/auth/forgot-password', '/auth/reset-password', '/auth/verify-email'], unavailable);
  app.patch(['/auth/email', '/auth/password'], unavailable);
  app.delete('/account', unavailable);
  if (persistent) {
    app.patch('/profile', unavailable);
    app.put('/onboarding', unavailable);
    app.get('/my/data', unavailable);
  }
}

module.exports = { createPreviewPool, previewAuth, previewSessions, closeAccountChanges };
