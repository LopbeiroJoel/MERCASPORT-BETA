// Crée un compte admin : npm run admin:create -- ton@adresse.fr
// C'est la seule façon d'en créer un : le formulaire d'inscription ne le permet pas.
//
// Aucun mot de passe n'est tapé ici, pour qu'il ne reste pas dans l'historique du terminal.
// La commande affiche un lien, valable 1 heure, qui permet de le choisir sur le site.
const { hashPassword, createToken } = require('../backend/auth');
const { email } = require('../backend/validate');
const { siteUrl } = require('../backend/mail');
const { one } = require('../backend/queries');
const { newToken } = require('../backend/tokens');

// Relancer la commande pour un admin qui existe déjà affiche simplement un nouveau lien.
async function createAdmin(pool, address) {
  const mail = email({ email: address });
  let account = await one(pool, 'SELECT id, role FROM users WHERE email = $1', [mail]);
  if (account && account.role !== 'admin') {
    throw new Error('Cette adresse a déjà un compte joueur ou club. Utilise une autre adresse pour l’admin.');
  }
  if (!account) {
    const secret = await hashPassword(newToken());   // provisoire : personne ne le connaît
    account = await one(pool, `
      INSERT INTO users (email, password_hash, role, email_verified_at)
      VALUES ($1, $2, 'admin', now()) RETURNING id`, [mail, secret]);
  }
  // Ne jamais réactiver une habilitation qui a été retirée.
  await pool.query(`INSERT INTO mercasport_v2.verification_reviewers (account_id) VALUES ($1)
    ON CONFLICT DO NOTHING`, [account.id]);
  return `${siteUrl()}/nouveau-mot-de-passe.html#${await createToken(pool, account.id, 'reset')}`;
}

module.exports = { createAdmin };

if (require.main === module) {
  const pool = require('../backend/db');
  createAdmin(pool, process.argv[2])
    .then(link => console.log(`\nCompte admin prêt. Ouvre ce lien dans l'heure pour choisir son mot de passe :\n${link}\n`))
    .catch(error => { console.error(error.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
