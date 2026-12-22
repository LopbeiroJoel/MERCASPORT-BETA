// Crée un compte admin : npm run admin:create -- ton@adresse.fr
// C'est la seule façon d'en créer un : le formulaire d'inscription ne le permet pas.
//
// Aucun mot de passe n'est tapé ici, pour qu'il ne reste pas dans l'historique du terminal.
// La commande affiche un lien, valable 1 heure, qui permet de le choisir sur le site.
const { randomBytes } = require('node:crypto');
const { hashPassword, createToken } = require('../backend/auth');
const { email } = require('../backend/validate');
const { siteUrl } = require('../backend/mail');

// Relancer la commande pour un admin qui existe déjà affiche simplement un nouveau lien.
async function createAdmin(pool, address) {
  const mail = email({ email: address });
  const { rows } = await pool.query('SELECT id, role FROM users WHERE email = $1', [mail]);
  if (rows[0] && rows[0].role !== 'admin') {
    throw new Error('Cette adresse a déjà un compte joueur ou club. Utilise une autre adresse pour l’admin.');
  }
  let userId = rows[0]?.id;
  if (!userId) {
    const secret = await hashPassword(randomBytes(32).toString('hex')); // provisoire : personne ne le connaît
    const created = await pool.query(
      "INSERT INTO users (email, password_hash, role, email_verified_at) VALUES ($1, $2, 'admin', now()) RETURNING id", [mail, secret]);
    userId = created.rows[0].id;
  }
  // Ne jamais réactiver une habilitation qui a été retirée.
  await pool.query('INSERT INTO mercasport_v2.verification_reviewers (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
  return `${siteUrl()}/nouveau-mot-de-passe.html#${await createToken(pool, userId, 'reset')}`;
}

module.exports = { createAdmin };

if (require.main === module) {
  const pool = require('../backend/db');
  createAdmin(pool, process.argv[2])
    .then(link => console.log(`\nCompte admin prêt. Ouvre ce lien dans l'heure pour choisir son mot de passe :\n${link}\n`))
    .catch(error => { console.error(error.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
