// Les données personnelles : les télécharger, supprimer un compte, effacer les comptes inactifs.
// La page confidentialite.html explique ces règles aux visiteurs : la garder à jour si elles changent.
const { forgetOldAttempts } = require('./limits');
const { playerCV } = require('./onboarding');
const { one, all, REFUSED, explain } = require('./queries');
const { HttpError } = require('./validate');

// Un compte sans connexion depuis 2 ans est supprimé, après un e-mail envoyé 30 jours avant.
// Le texte de cet e-mail (backend/mail-texts.js, « inactive ») parle aussi de 30 jours.
const WARNING_DAYS = 30;

// ----- Télécharger ses données -----
// Tout ce que la base sait de la personne connectée, et rien sur les autres.

// Ce que tous les comptes ont en commun.
async function accountData(pool, userId) {
  const mine = sql => all(pool, sql, [userId]);
  return {
    exported_at: new Date().toISOString(),
    account: await one(pool, `SELECT email, role, lang, email_alerts, created_at, email_verified_at, last_seen_at, is_blocked
      FROM users WHERE id = $1`, [userId]) ?? null,
    profile: null,
    sessions: await mine('SELECT expires_at FROM sessions WHERE user_id = $1 ORDER BY expires_at'),
    team_memberships: await mine(`SELECT t.name, t.sport_code, m.role, m.started_at, m.ended_at
      FROM mercasport_v2.team_memberships m JOIN mercasport_v2.teams t ON t.id=m.team_id
      WHERE m.account_id=$1 ORDER BY m.started_at`),
    team_invitations: await mine(`SELECT team_id,role,created_at,expires_at,closed_at,created_by=$1 AS sent
      FROM mercasport_v2.team_invitations WHERE created_by=$1 OR recipient_id=$1`),
    team_requests: await mine(`SELECT i.team_id,r.created_at,r.resolved_at FROM mercasport_v2.team_requests r
      JOIN mercasport_v2.team_invitations i ON i.id=r.invitation_id WHERE r.account_id=$1`),
    attendance: await mine(`SELECT event_id,team_id,status,responded_at FROM mercasport_v2.event_attendance
      WHERE account_id=$1 ORDER BY responded_at`),
    convocations: await mine(`SELECT c.event_id,c.team_id,c.meets_at,c.place,c.message FROM mercasport_v2.convocations c
      JOIN mercasport_v2.convocation_players p ON p.event_id=c.event_id AND p.sent=c.sent
      JOIN mercasport_v2.team_memberships m ON m.id=p.membership_id
      WHERE m.account_id=$1 AND c.sent ORDER BY c.event_id`),
    lineups: await mine(`SELECT event_id,team_id,starter,slot,position_code FROM mercasport_v2.lineup_entries
      WHERE account_id=$1 AND published ORDER BY event_id`),
    goals: await mine(`SELECT g.event_id,g.team_id,g.goal_index,g.scorer_id=m.id AS scored,g.assist_id=m.id AS assisted
      FROM mercasport_v2.match_goals g JOIN mercasport_v2.team_memberships m ON m.id IN (g.scorer_id,g.assist_id)
      WHERE m.account_id=$1 ORDER BY g.event_id,g.goal_index`),
    group_messages: await mine(`SELECT c.team_id,m.kind,m.body,m.event_id,m.created_at
      FROM mercasport_v2.messages m JOIN mercasport_v2.conversations c ON c.id=m.conversation_id
      WHERE c.team_kind='GROUP' AND m.sender_account_id=$1 ORDER BY m.id`),
    private_blocks: await mine('SELECT blocked,created_at FROM mercasport_v2.private_blocks WHERE blocker=$1'),
    messages: await mine(`
      SELECT c.site_application_id AS application_id, m.body, m.created_at
      FROM mercasport_v2.messages m JOIN mercasport_v2.conversations c ON c.id = m.conversation_id
      WHERE c.site_application_id IS NOT NULL AND m.sender_account_id = $1 ORDER BY m.id`),
    reports: await mine(`
      SELECT reports.created_at, reports.reason, reports.details, reports.is_handled,
             ads.id AS ad_id, ads.title AS ad_title, clubs.id AS club_id, clubs.name AS club
      FROM reports LEFT JOIN ads ON ads.id = reports.ad_id LEFT JOIN clubs ON clubs.id = reports.club_id
      WHERE reports.user_id = $1 ORDER BY reports.created_at`),
  };
}

async function playerData(pool, userId) {
  const mine = sql => all(pool, sql, [userId]);
  const profile = await one(pool, `SELECT first_name, last_name, city, phone, sport_code, position_code, foot, bio
    FROM players WHERE user_id = $1`, [userId]) ?? null;
  const sports = await mine('SELECT catalog_sport FROM mercasport_v2.player_profiles WHERE account_id=$1 ORDER BY catalog_sport');
  return {
    profile,
    sport_profiles: await Promise.all(sports.map(sport => playerCV(pool, userId, sport.catalog_sport))),
    applications: await mine(`
      SELECT applications.created_at, applications.message, applications.status,
             ads.id AS ad_id, ads.title AS ad_title, clubs.name AS club
      FROM applications
      JOIN players ON players.id = applications.player_id
      JOIN ads     ON ads.id = applications.ad_id
      JOIN clubs   ON clubs.id = ads.club_id
      WHERE players.user_id = $1 ORDER BY applications.created_at`),
  };
}

// Un club ne reçoit pas les candidatures qu'on lui a envoyées : ce sont les données des joueurs.
async function clubData(pool, userId) {
  const mine = sql => all(pool, sql, [userId]);
  return {
    profile: await one(pool, `SELECT name, city, description, contact_name, contact_role, website, status, review_note
      FROM clubs WHERE user_id = $1`, [userId]) ?? null,
    teams: await mine(`SELECT lower(t.sport_code) AS sport_code, t.name, t.division
      FROM mercasport_v2.teams t JOIN clubs c ON c.id=t.club_id WHERE c.user_id=$1`),
    verifications: await mine(`SELECT sport_code, status, reason, created_at, reviewed_at
      FROM mercasport_v2.club_verifications WHERE applicant_account_id=$1`),
    ads: await mine(`
      SELECT ads.id, ads.created_at, ads.sport_code, ads.position_code, ads.division, ads.team_kind, ads.foot,
             ads.title, ads.description,
             ads.is_open, ads.open_until, ads.edited_at, ads.closed_by_admin, count(applications.id)::int AS applications_received
      FROM ads
      JOIN clubs ON clubs.id = ads.club_id
      LEFT JOIN applications ON applications.ad_id = ads.id
      WHERE clubs.user_id = $1
      GROUP BY ads.id ORDER BY ads.created_at`),
  };
}

async function exportData(pool, user) {
  return {
    ...await accountData(pool, user.id),
    ...(user.role === 'player' && await playerData(pool, user.id)),
    ...(user.role === 'club' && await clubData(pool, user.id)),
  };
}

// ----- Supprimer un compte -----

// Supprime vraiment le compte. « ON DELETE CASCADE » (voir schema.sql) efface avec lui sa fiche,
// ses annonces, ses candidatures, celles reçues sur ses annonces, ses sessions et ses liens e-mail.
// Ses signalements restent (motif, date, annonce ou club), mais sans lien avec la personne (« ON DELETE SET NULL »)
// et sans leur commentaire, vidé par un déclencheur de schema.sql : il pouvait contenir un nom ou un téléphone.
// Le dernier admin n'est jamais supprimé : sinon plus personne ne pourrait vérifier les clubs.
// Renvoie false si rien n'a été supprimé.
async function deleteAccount(pool, userId) {
  const deleted = await explain(one(pool, `
    DELETE FROM users
    WHERE id = $1 AND (role <> 'admin' OR (SELECT count(*) FROM users WHERE role = 'admin') > 1)
    RETURNING id`, [userId]), {
    [REFUSED.STILL_LINKED]: () => new HttpError(409, 'Ce compte est encore lié à une équipe ou une vérification. Contacte l’administration.'),
  });
  return Boolean(deleted);
}

// ----- Les comptes inactifs -----

// « npm run accounts:cleanup » : prévient, puis supprime les comptes sans connexion depuis 2 ans.
// Les admins ne sont jamais concernés. Un compte bloqué n'est pas prévenu (il ne peut plus se connecter),
// mais il est supprimé lui aussi après 2 ans.
// La suppression est la même que celle de deleteAccount : mêmes cascades, et commentaires des signalements vidés.
// sendLink vient de backend/mail.js. Renvoie le nombre de comptes prévenus et supprimés.
async function cleanupInactive(pool, sendLink) {
  await pool.query('SELECT mercasport_v2.purge_expired_email_registrations()');
  const toWarn = await all(pool, `
    SELECT id, email, lang FROM users
    WHERE role <> 'admin' AND NOT is_blocked AND inactivity_warned_at IS NULL
      AND last_seen_at < now() - INTERVAL '2 years' + make_interval(days => $1::int)`, [WARNING_DAYS]);
  let warned = 0;
  for (const user of toWarn) {
    // On ne note « prévenu » que si l'e-mail est vraiment parti : personne n'est supprimé sans avertissement.
    if (await sendLink('inactive', user.email, null, user.lang)) {
      await pool.query('UPDATE users SET inactivity_warned_at = now() WHERE id = $1', [user.id]);
      warned += 1;
    }
  }
  const deleted = await all(pool, `
    DELETE FROM users
    WHERE role <> 'admin' AND last_seen_at < now() - INTERVAL '2 years'
      AND (is_blocked OR inactivity_warned_at < now() - make_interval(days => $1::int))
    RETURNING id`, [WARNING_DAYS]);
  await forgetOldAttempts(pool);                       // les empreintes d'essais qui ne servent plus
  return { warned, deleted: deleted.length };
}

module.exports = { exportData, deleteAccount, cleanupInactive };
