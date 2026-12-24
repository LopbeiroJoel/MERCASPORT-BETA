// Aperçu de la branche d'intégration. Chaque instance Vercel démarre avec
// une base en mémoire, sans connexion à Neon ni compte administrateur.
const fs = require('node:fs');
const path = require('node:path');
const { installSite } = require('../scripts/site-database');

async function open() {
  const { PGlite } = require('@electric-sql/pglite');
  const db = new PGlite();
  try {
    await installSite(db);
    await db.exec(fs.readFileSync(path.join(__dirname, '../database/seed.sql'), 'utf8'));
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

module.exports = { createPreviewPool };
