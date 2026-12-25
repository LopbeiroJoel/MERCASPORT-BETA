// Installe les tables du site dans une base vide, ou la suite dans une base plus ancienne.
const fs = require('node:fs');
const path = require('node:path');

// Le contenu d'un fichier du dossier database/.
const read = file => fs.readFileSync(path.join(__dirname, '../database', file), 'utf8');

// La démo, les tests et l'installation utilisent les mêmes migrations, dans cet ordre.
const migrations = [
  'v2/001_schema.sql', 'v2/002_catalog.sql', 'v2/003_email.sql',
  'v2/004_clubs.sql', 'v2/005_handball.sql', 'v2/006_registration.sql',
  'schema.sql', 'v2/007_sport_cv.sql', 'v2/008_player_positions.sql',
  'v2/009_player_cv_details.sql', 'v2/010_messages.sql', 'v2/011_ads_limits.sql',
  'v2/012_teams.sql', 'v2/013_calendar.sql', 'v2/014_lineups.sql',
  'v2/015_scores.sql', 'v2/016_team_kind.sql', 'v2/017_ad_edits.sql',
  'v2/018_club_reports.sql', 'v2/019_reported_text.sql', 'v2/020_convocations.sql',
];

// Les migrations d'où l'on peut reprendre : '007' à l'avant-dernière.
const RESUME = migrations.slice(migrations.indexOf('schema.sql') + 1, -1).map(file => file.slice(3, 6));

// existingV2 : la base a déjà les migrations 001 à 005.
// after: '011' : la base a déjà tout jusqu'à la 011. On installe seulement la suite.
async function installSite(db, { existingV2 = false, after } = {}) {
  let start = existingV2 ? migrations.indexOf('v2/006_registration.sql') : 0;
  if (after) {
    if (!RESUME.includes(after)) throw new Error('Migration inconnue : ' + after);
    start = migrations.findIndex(file => file.startsWith(`v2/${after}_`)) + 1;
  }
  // Chaque fichier a son propre BEGIN et son COMMIT. On les enlève pour une seule grande transaction : tout, ou rien.
  const scripts = migrations.slice(start)
    .map(file => read(file).replace(/^BEGIN;\s*$/m, '').replace(/^COMMIT;\s*$/m, ''));
  const sql = ['BEGIN;', ...scripts, 'COMMIT;'].join('\nSET LOCAL search_path = public, pg_catalog;\n');
  if (db.exec) await db.exec(sql);          // PGlite : la démo et les tests
  else await db.query(sql);                 // PostgreSQL
}

// Une base en mémoire (PGlite) pour la démo : les tables, puis des clubs, des joueurs, des annonces et des équipes fictifs.
async function installDemo(db) {
  await installSite(db);
  await db.exec(read('seed.sql'));
  await db.exec(read('demo-teams.sql'));
}

module.exports = { read, installSite, installDemo, RESUME };
