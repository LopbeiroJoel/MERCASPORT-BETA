const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '../database', file), 'utf8');

// La démo, les tests et l'installation utilisent les mêmes migrations.
async function installSite(db, { existingV2 = false, after007 = false, after008 = false } = {}) {
  const migrations = existingV2 || after007 || after008 ? [] : [
    'v2/001_schema.sql', 'v2/002_catalog.sql', 'v2/003_email.sql',
    'v2/004_clubs.sql', 'v2/005_handball.sql',
  ];
  if (!after007 && !after008) migrations.push('v2/006_registration.sql', 'schema.sql', 'v2/007_sport_cv.sql');
  if (!after008) migrations.push('v2/008_player_positions.sql');
  migrations.push('v2/009_player_cv_details.sql');
  const scripts = migrations.map(file => read(file).replace(/^BEGIN;\s*$/m, '').replace(/^COMMIT;\s*$/m, ''));
  const sql = ['BEGIN;', ...scripts, 'COMMIT;'].join('\nSET LOCAL search_path = public, pg_catalog;\n');
  if (db.exec) await db.exec(sql);
  else await db.query(sql);
}

module.exports = { installSite };
