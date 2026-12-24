// Crée les tables dans la base de DATABASE_URL_V2. À lancer une seule fois.
// « npm run db:setup -- --demo » ajoute aussi les clubs et annonces fictifs.
const fs = require('node:fs');
const path = require('node:path');
const pool = require('../backend/db');
const { installSite, RESUME } = require('./site-database');

const read = name => fs.readFileSync(path.join(__dirname, '../database', name), 'utf8');

async function main() {
  // Sans option : une base vide. --existing-v2 : une base qui a les migrations 001 à 005.
  // --after-011 : une base qui a déjà tout jusqu'à la 011, on installe la suite.
  const args = process.argv.slice(2);
  const after = args[0]?.match(/^--after-(\d{3})$/)?.[1];
  const known = arg => ['--demo', '--existing-v2'].includes(arg) || RESUME.includes(after);
  if (args.length > 1 || !args.every(known)) {
    throw new Error('Choisis une seule option correspondant à la dernière migration installée.');
  }
  const client = await pool.connect();
  try {
    await installSite(client, { existingV2: args.includes('--existing-v2'), after });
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
