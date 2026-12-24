// Lance le site avec une base temporaire, sans installer PostgreSQL.
// PGlite est un vrai PostgreSQL qui tourne à l'intérieur de Node.
// Tout ce que tu crées disparaît à l'arrêt (Ctrl + C).
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { PGlite } = require('@electric-sql/pglite');
const { createApp } = require('../backend/app');
const { printMail } = require('../backend/mail');
const { hashPassword } = require('../backend/auth');
const { installSite } = require('./site-database');

const read = name => fs.readFileSync(path.join(__dirname, '../database', name), 'utf8');

async function main() {
  const db = new PGlite();
  await installSite(db);
  await db.exec(read('seed.sql'));
  await db.exec(read('demo-teams.sql'));
  // L'admin de démo est créé ici, et pas dans seed.sql : son mot de passe est public,
  // il ne doit jamais pouvoir se retrouver dans une vraie base.
  await db.query("INSERT INTO users (email, password_hash, role, email_verified_at) VALUES ($1, $2, 'admin', now())",
    ['admin@mercasport.example', await hashPassword('mercasport')]);
  await db.query("INSERT INTO mercasport_v2.verification_reviewers (account_id) SELECT id FROM users WHERE role='admin'");
  const port = Number(process.env.PORT || 3000);
  // En démo, les e-mails sont affichés ici, dans le terminal : rien ne part.
  const site = createApp(db, { demo: true, sendMail: printMail });
  // « npm run demo:lent » retarde les réponses, comme une mauvaise connexion : pour voir les chargements.
  const slow = process.argv.includes('--lent');
  const isFile = address => /\.\w+$/.test(address);
  const app = slow ? express().use((req, res, next) => setTimeout(next, isFile(req.path) ? 0 : 900)).use(site) : site;
  app.listen(port, () => {
    console.log(`\n  MercaSport (démo) : http://localhost:${port}\n`);
    console.log('  Joueur                : thomas@mercasport.example       Mot de passe : mercasport');
    console.log('  Entraîneur            : joel@mercasport.example         Mot de passe : mercasport');
    console.log('  Club de l’équipe      : reveil@mercasport.example       Mot de passe : mercasport');
    console.log('  Club de football      : cerf-volant@mercasport.example  Mot de passe : mercasport');
    console.log('  Club multisport       : ill@mercasport.example          Mot de passe : mercasport');
    console.log('  Club en attente       : trois-ponts@mercasport.example  Mot de passe : mercasport');
    console.log('  Admin                 : admin@mercasport.example        Mot de passe : mercasport\n');
  });
}
main();
