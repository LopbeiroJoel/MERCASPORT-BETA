// Supprime les comptes inactifs : npm run accounts:cleanup
// 1. Prévient par e-mail les comptes sans connexion depuis 2 ans moins 30 jours.
// 2. Supprime ceux qui n'ont toujours pas de connexion 2 ans après la dernière, 30 jours au moins après l'e-mail.
// Les règles sont dans backend/privacy.js. À lancer chaque jour : on la programmera à la mise en ligne (étape 7).
// Sans BREVO_API_KEY, les e-mails s'affichent dans le terminal.
const { cleanupInactive } = require('../backend/privacy');
const { createMailer } = require('../backend/mail');

if (require.main === module) {
  const pool = require('../backend/db');
  cleanupInactive(pool, createMailer())
    .then(({ warned, deleted }) => console.log(`Comptes prévenus : ${warned}. Comptes supprimés : ${deleted}.`))
    .catch(error => { console.error(error.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
