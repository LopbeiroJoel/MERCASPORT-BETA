// Seule destination autorisée pour les données persistantes de la démo.
const { Pool } = require('pg');
const host = 'ep-hidden-resonance-bhyqo39i-pooler.c-10.eu-central-1.aws.neon.tech';
const database = 'mercasport_chat_test';
const user = 'mercasport_chat_app';

function createTestPool(value) {
  let url, password;
  try {
    url = new URL(value);
    password = decodeURIComponent(url.password);
  } catch {
    // L'erreur de new URL peut contenir le mot de passe. Ne jamais la propager.
  }
  if (!password || !['postgres:', 'postgresql:'].includes(url.protocol) ||
      url.hostname !== host || (url.port && url.port !== '5432') ||
      url.username !== user || url.pathname !== '/' + database ||
      url.search !== '?sslmode=verify-full' || url.hash) {
    throw new Error('MERCASPORT_PREVIEW_DATABASE_URL invalide. Vérifie la connexion de test.');
  }

  // Ne pas transmettre la chaîne à pg. Ses paramètres pourraient remplacer
  // l'hôte, la base ou les contrôles TLS après validation.
  const pool = new Pool({
    host, port: 5432, database, user, password,
    ssl: { rejectUnauthorized: true }, enableChannelBinding: true,
    max: 3, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000,
  });
  pool.on('error', () => console.error('Connexion de test interrompue.'));
  if (process.env.VERCEL) require('@vercel/functions').attachDatabasePool(pool);
  return pool;
}

module.exports = { createTestPool };
