// Les signalements : une annonce ou un club, avec le même formulaire, les mêmes motifs et la même limite.
const { HttpError, text, choice } = require('./validate');

const readReport = body => ({
  reason: choice(body, 'reason', 'Motif', ['fake', 'abusive', 'scam', 'other']),
  details: text(body, 'details', 'Précisions', { max: 1000, optional: true }),
});

// Le signalement garde le texte du moment, lu dans la base : le club peut le changer juste après.
// target : { ad_id } ou { club_id }. already : la réponse si cette personne l'a déjà signalé.
async function saveReport(pool, limits, userId, { ad_id = null, club_id = null }, { reason, details }, already) {
  if (await limits.tooMany('report', userId)) {
    throw new HttpError(429, 'Tu as envoyé 10 signalements en 24 heures, le maximum. Réessaie demain, ou écris-nous si c’est urgent.');
  }
  try {
    await pool.query(`
      INSERT INTO reports (ad_id, club_id, user_id, reason, details, reported_title, reported_text)
      VALUES ($1, $2, $3, $4, $5,
              (SELECT title FROM ads WHERE id = $1),
              coalesce((SELECT description FROM ads WHERE id = $1), (SELECT description FROM clubs WHERE id = $2)))`,
    [ad_id, club_id, userId, reason, details]);
  } catch (error) {
    if (error.code === '23505') throw new HttpError(409, already);
    throw error;
  }
}

module.exports = { readReport, saveReport };
