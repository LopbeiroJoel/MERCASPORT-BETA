// Crée les tables dans la base de DATABASE_URL_V2. À lancer une seule fois.
// « npm run db:setup -- --demo » ajoute aussi les clubs et annonces fictifs.
const fs = require('node:fs');
const path = require('node:path');
const pool = require('../backend/db');
const { installSite } = require('./site-database');

const read = name => fs.readFileSync(path.join(__dirname, '../database', name), 'utf8');

async function main() {
  const existingV2 = process.argv.includes('--existing-v2');
  const after007 = process.argv.includes('--after-007');
  const after008 = process.argv.includes('--after-008');
  if ((after007 && after008) || ((after007 || after008) && (existingV2 || process.argv.includes('--demo')))) {
    throw new Error('Choisis uniquement --after-007 ou --after-008 selon la dernière migration installée.');
  }
  const client = await pool.connect();
  try {
    await installSite(client, { existingV2, after007, after008 });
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
