// Les alertes par e-mail : au club quand il reçoit une candidature, quand un joueur accepté retire la sienne,
// ou quand il est validé ou refusé ; au joueur quand un club répond. Le texte des messages est dans backend/mail.js.
//
// Une alerte part seulement si la personne les a gardées (réglage du profil, users.email_alerts),
// si son adresse est confirmée et si son compte n'est pas bloqué. Elle part dans la langue de sa dernière visite.
// Les e-mails de sécurité (confirmer l'adresse, mot de passe oublié) ne passent pas par ici : ils partent toujours.
// Si l'envoi échoue, sendLink note l'erreur et l'action du site réussit quand même.
async function sendAlert(pool, sendLink, userId, kind, values) {
  const { rows } = await pool.query(`
    SELECT email, lang FROM users
    WHERE id = $1 AND email_alerts AND email_verified_at IS NOT NULL AND NOT is_blocked`, [userId]);
  if (rows[0]) await sendLink(kind, rows[0].email, null, rows[0].lang, values);
}

module.exports = { sendAlert };
