// Lance le site avec une base temporaire, sans installer PostgreSQL.
// PGlite est un vrai PostgreSQL qui tourne à l'intérieur de Node.
// Tout ce que tu crées disparaît à l'arrêt (Ctrl + C).
const express = require('express');
const { PGlite } = require('@electric-sql/pglite');
const { createApp } = require('../backend/app');
const { printMail } = require('../backend/mail');
const { hashPassword } = require('../backend/auth');
const { installDemo } = require('./site-database');

// Les comptes à essayer. Leur mot de passe est public : il n'ouvre que cette démo.
const PASSWORD = 'mercasport';
const ACCOUNTS = {
  'Joueur': 'thomas',
  'Entraîneur': 'joel',
  'Club de l’équipe': 'reveil',
  'Club de football': 'cerf-volant',
  'Club multisport': 'ill',
  'Club en attente': 'trois-ponts',
  'Admin': 'admin',
};

// L'admin de démo est créé ici, et pas dans seed.sql : son mot de passe est public,
// il ne doit jamais pouvoir se retrouver dans une vraie base.
async function addAdmin(db) {
  await db.query("INSERT INTO users (email, password_hash, role, email_verified_at) VALUES ($1, $2, 'admin', now())",
    ['admin@mercasport.example', await hashPassword(PASSWORD)]);
  await db.query("INSERT INTO mercasport_v2.verification_reviewers (account_id) SELECT id FROM users WHERE role='admin'");
}

// « npm run demo:lent » retarde les réponses, comme une mauvaise connexion : pour voir les chargements.
function slowDown(site) {
  const isFile = address => /\.\w+$/.test(address);
  return express().use((req, res, next) => setTimeout(next, isFile(req.path) ? 0 : 900)).use(site);
}

function printAccounts(port) {
  console.log(`\n  MercaSport (démo) : http://localhost:${port}\n`);
  for (const [who, name] of Object.entries(ACCOUNTS)) {
    console.log(`  ${who.padEnd(22)}: ${`${name}@mercasport.example`.padEnd(32)}Mot de passe : ${PASSWORD}`);
  }
  console.log('');
}

async function main() {
  const db = new PGlite();
  await installDemo(db);
  await addAdmin(db);
  // En démo, les e-mails sont affichés ici, dans le terminal : rien ne part.
  const site = createApp(db, { demo: true, sendMail: printMail });
  const app = process.argv.includes('--lent') ? slowDown(site) : site;
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => printAccounts(port));
}

main();
