// Lance le site avec une base temporaire, sans installer PostgreSQL.
// PGlite est un vrai PostgreSQL qui tourne à l'intérieur de Node.
// Tout ce que tu crées disparaît à l'arrêt (Ctrl + C).
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { createApp } = require('../backend/app');

const read = name => fs.readFileSync(path.join(__dirname, '../database', name), 'utf8');

async function main() {
  const db = new PGlite();
  await db.exec(read('schema.sql'));
  await db.exec(read('seed.sql'));
  const port = Number(process.env.PORT || 3000);
  createApp(db, { demo: true }).listen(port, () => {
    console.log(`\n  MercaSport (démo) : http://localhost:${port}\n`);
    console.log('  Joueur                : thomas@mercasport.example       Mot de passe : mercasport');
    console.log('  Club de football      : cerf-volant@mercasport.example  Mot de passe : mercasport');
    console.log('  Club multisport       : ill@mercasport.example          Mot de passe : mercasport\n');
  });
}
main();
