// La convocation d'un match de football : qui vient, à quelle heure et où.
// Le staff prépare un brouillon. L'équipe ne voit que la dernière convocation envoyée.
const { HttpError, bigId, isRevision } = require('./validate');
const { one } = require('./queries');
const { instant, plainText } = require('./calendar');

const DAY = 24 * 60 * 60 * 1000;

// draft : la dernière version, même pas encore envoyée (pour le staff). Sinon, celle que l'équipe voit. null s'il n'y en a pas.
// outdated : le match a changé d'horaire depuis l'envoi, le rendez-vous n'est plus sûr. On regarde la plus ancienne version :
// un brouillon enregistré depuis ne change rien pour l'équipe.
// Les joueurs partis de l'équipe ne sont plus dans la liste.
async function readConvocation(db, eventId, draft) {
  const convocation = await one(db, `
    SELECT c.revision, c.sent, c.meets_at, c.place, c.message,
           COALESCE(e.rescheduled_at > min(c.saved_at) OVER (), false) AS outdated,
           ARRAY(SELECT m.membership_id::text FROM mercasport_v2.convocation_players p
                 JOIN mercasport_v2.active_team_members m ON m.membership_id = p.membership_id
                 WHERE p.event_id = c.event_id AND p.sent = c.sent
                 ORDER BY m.member_name, m.membership_id) AS players
    FROM mercasport_v2.convocations c JOIN mercasport_v2.team_events e ON e.id = c.event_id
    WHERE c.event_id = $1 AND (c.sent OR $2)
    ORDER BY c.revision DESC LIMIT 1`, [eventId, draft]);
  return convocation ?? null;
}

// Vérifie la demande du staff. Un brouillon peut être incomplet ; un envoi demande une heure, un lieu et un joueur.
function convocationData(body, kickoff) {
  const { revision, players, send } = body || {};
  if (!isRevision(revision) || !Array.isArray(players) || typeof send !== 'boolean') {
    throw new HttpError(400, 'JSON invalide.');
  }
  const empty = body.meets_at === null || body.meets_at === '';
  if (empty && send) throw new HttpError(400, 'Heure de rendez-vous : champ à remplir.', 'meets_at');
  const meets_at = empty ? null : instant(body.meets_at, 'meets_at');
  const margin = new Date(kickoff) - new Date(meets_at);             // le temps entre le rendez-vous et le début du match
  if (meets_at && (margin <= 0 || margin > DAY)) {
    throw new HttpError(400, 'Le rendez-vous doit être avant le début du match, dans les 24 heures.', 'meets_at');
  }
  const place = plainText(body, 'place', 'Lieu de rendez-vous', { max: 250, optional: !send });
  const message = plainText(body, 'message', 'Message', { max: 500, optional: true, lines: true });
  const list = [...new Set(players.map(bigId))];
  if (send && !list.length) throw new HttpError(400, 'Coche au moins un joueur.');
  return { revision, send, meets_at, place, message, players: list };
}

// À qui écrire après un envoi. before : ce que l'équipe voyait jusque-là. Un nouveau convoqué reçoit toujours un e-mail ;
// les autres seulement si le rendez-vous, le message ou l'horaire du match a changé.
function toAlert(before, after) {
  if (!before) return after.players;
  const same = !before.outdated && before.place === after.place && before.message === after.message
    && +new Date(before.meets_at) === +new Date(after.meets_at);
  return same ? after.players.filter(player => !before.players.includes(player)) : after.players;
}

module.exports = { readConvocation, convocationData, toAlert };
