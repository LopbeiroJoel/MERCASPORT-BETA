const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '../database', file), 'utf8');

// La démo, les tests et l'installation utilisent les mêmes migrations.
const migrations = [
  'v2/001_schema.sql', 'v2/002_catalog.sql', 'v2/003_email.sql',
  'v2/004_clubs.sql', 'v2/005_handball.sql', 'v2/006_registration.sql',
  'schema.sql', 'v2/007_sport_cv.sql', 'v2/008_player_positions.sql',
  'v2/009_player_cv_details.sql', 'v2/010_messages.sql', 'v2/011_ads_limits.sql',
  'v2/012_teams.sql', 'v2/013_calendar.sql', 'v2/014_lineups.sql',
  'v2/015_scores.sql',
];

async function installSite(db, options = {}) {
  const { existingV2, after007, after008, after009, after010 } = options;
  // schema.sql s’insère entre les migrations 006 et 007.
  let start = 0;
  if (existingV2) start = 5;
  if (after007) start = 8;
  if (after008) start = 9;
  if (after009) start = 10;
  if (after010) start = 11;
  if (options.after011) start = 12;
  const scripts = migrations.slice(start).map(file => read(file).replace(/^BEGIN;\s*$/m, '').replace(/^COMMIT;\s*$/m, ''));
  const sql = ['BEGIN;', ...scripts, 'COMMIT;'].join('\nSET LOCAL search_path = public, pg_catalog;\n');
  if (db.exec) await db.exec(sql);
  else await db.query(sql);
}

module.exports = { installSite };
