const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '../database', file), 'utf8');

// Toutes les étapes, dans l'ordre. La démo, les tests et l'installation utilisent les mêmes.
const STEPS = [
  'v2/001_schema.sql', 'v2/002_catalog.sql', 'v2/003_email.sql', 'v2/004_clubs.sql', 'v2/005_handball.sql',
  'v2/006_registration.sql', 'schema.sql', 'v2/007_sport_cv.sql', 'v2/008_player_positions.sql',
  'v2/009_player_cv_details.sql', 'v2/010_limits.sql',
];
// Pour une base déjà installée en partie : la dernière étape qu'elle contient.
const ALREADY_DONE = {
  existingV2: 'v2/005_handball.sql', after007: 'v2/007_sport_cv.sql',
  after008: 'v2/008_player_positions.sql', after009: 'v2/009_player_cv_details.sql',
};

async function installSite(db, options = {}) {
  const last = Object.keys(ALREADY_DONE).filter(name => options[name]).map(name => ALREADY_DONE[name])[0];
  const migrations = STEPS.slice(last ? STEPS.indexOf(last) + 1 : 0);
  const scripts = migrations.map(file => read(file).replace(/^BEGIN;\s*$/m, '').replace(/^COMMIT;\s*$/m, ''));
  const sql = ['BEGIN;', ...scripts, 'COMMIT;'].join('\nSET LOCAL search_path = public, pg_catalog;\n');
  if (db.exec) await db.exec(sql);
  else await db.query(sql);
}

module.exports = { installSite };
