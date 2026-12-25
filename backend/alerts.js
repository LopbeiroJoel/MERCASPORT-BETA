// Les alertes par e-mail : au club quand il reçoit une candidature, quand un joueur accepté retire la sienne,
// quand il est validé ou refusé, ou quand un admin retire son texte ; au joueur quand un club répond ou le convoque à un match.
// Le texte des messages est dans backend/mail-texts.js.
const { one } = require('./queries');

// Une alerte part seulement si la personne les a gardées (réglage du profil, users.email_alerts),
// si son adresse est confirmée et si son compte n'est pas bloqué. Elle part dans la langue de sa dernière visite.
// Les e-mails de sécurité (confirmer l'adresse, mot de passe oublié) ne passent pas par ici : ils partent toujours.
// always : la décision d'un admin sur un texte du club part même si les alertes sont coupées. Il doit savoir
// pourquoi son annonce n'est plus en ligne.
// Si l'envoi échoue, sendLink note l'erreur et l'action du site réussit quand même.
// Renvoie false dans ce cas seulement : des alertes coupées ne sont pas un échec.
async function sendAlert(pool, sendLink, userId, kind, values, { always = false } = {}) {
  const person = await one(pool, `
    SELECT email, lang FROM users
    WHERE id = $1 AND (email_alerts OR $2) AND email_verified_at IS NOT NULL AND NOT is_blocked`, [userId, always]);
  return !person || sendLink(kind, person.email, null, person.lang, values);
}

module.exports = { sendAlert };
