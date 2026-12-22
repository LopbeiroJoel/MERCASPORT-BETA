// Crée les tables dans la base de DATABASE_URL_V2. À lancer une seule fois.
// « npm run db:setup -- --demo » ajoute aussi les clubs et annonces fictifs.
const fs = require('node:fs');
const path = require('node:path');
const pool = require('../backend/db');
const { installSite } = require('./site-database');

const read = name => fs.readFileSync(path.join(__dirname, '../database', name), 'utf8');

async function main() {
  // Une seule option à la fois : la dernière étape déjà installée. Sans option, la base doit être neuve.
  const flags = { '--existing-v2': 'existingV2', '--after-007': 'after007', '--after-008': 'after008', '--after-009': 'after009' };
  const given = Object.keys(flags).filter(flag => process.argv.includes(flag));
  if (given.length > 1 || (given.some(flag => flag !== '--existing-v2') && process.argv.includes('--demo'))) {
    throw new Error('Choisis une seule option, selon la dernière migration installée : ' + Object.keys(flags).join(', ') + '.');
  }
  const client = await pool.connect();
  try {
    await installSite(client, { [flags[given[0]]]: true });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  console.log('Tables créées.');
  if (process.argv.includes('--demo')) {
    await pool.query(read('seed.sql'));
    console.log('Données fictives ajoutées.');
  }
}
main()
  .catch(error => {
    // 42P07 est le code PostgreSQL de « cette table existe déjà ».
    console.error(error.code === '42P07'
      ? 'Cette base contient déjà des tables du même nom : rien n’a été modifié. Utilise une base neuve.'
      : error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
