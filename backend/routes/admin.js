// L'espace admin : vérifier les clubs, lire les signalements, retirer une annonce, effacer une présentation, bloquer un compte.
const express = require('express');
const { requireRole, closeSessions } = require('../auth');
const { HttpError, text, choice, flag, id, bigId } = require('../validate');
const { one, all, contains, REFUSED, explain } = require('../queries');
const { sendAlert } = require('../alerts');
const { transaction } = require('../transaction');
const { IS_OPEN, IS_EXPIRED } = require('../open-ads');

const notAllowed = () => new HttpError(403, 'Vérification non autorisée.');
const wrongCase = () => new HttpError(409, 'Vérifie le justificatif et le statut du dossier.');
const cardChanged = () => new HttpError(409, 'Cette fiche vient de changer. Recharge la page pour la relire.');

// La raison d'un retrait : obligatoire, et envoyée au club telle quelle.
const readReason = body => text(body, 'reason', 'Raison', { max: 500 });

// ----- Vérifier un club -----

// Un renouvellement remplace le dossier précédent de ce sport uniquement.
// La liste et la décision doivent porter sur les mêmes dossiers.
const currentCase = `NOT EXISTS (
  SELECT 1 FROM mercasport_v2.club_verifications newer
  WHERE newer.club_id = v.club_id AND newer.sport_code = v.sport_code AND newer.id > v.id
)`;

// Le dossier à décider : le justificatif du club pour un sport.
async function findCase(db, club, verificationId) {
  const cases = await all(db, `
    SELECT v.id, v.status, v.sport_code, v.season, v.valid_until <= statement_timestamp() AS expired,
           c.kind, c.federation_code, c.credential_number
    FROM mercasport_v2.club_verifications v
    JOIN mercasport_v2.verification_credentials c ON c.id=v.credential_id
    WHERE v.club_id=$1 AND v.applicant_account_id=$2 AND ${currentCase}
      AND ($3::bigint IS NULL OR v.id=$3)
    FOR UPDATE OF v`, [club.id, club.user_id, verificationId]);
  if (cases.length > 1 || (!cases.length && (verificationId || club.has_registration))) {
    throw new HttpError(409, 'Sélectionne le dossier du sport à vérifier. Recharge la page.');
  }
  return cases[0] ?? null;                  // null : un club de démonstration, sans dossier
}

// Une décision close reste dans l’historique : un dossier refusé, puis validé, devient un nouveau dossier.
async function reopenCase(db, club, dossier) {
  const { id: caseId } = await one(db, 'SELECT mercasport_v2.submit_club_verification($1,$2,$3,$4,$5,$6,$7) AS id',
    [club.id, dossier.sport_code, club.user_id, dossier.kind, dossier.federation_code, dossier.credential_number, dossier.season]);
  return caseId;
}

// Le mandat : le droit, pour ce compte, de gérer le club.
async function approveMandate(db, club) {
  const mandate = await one(db, `UPDATE mercasport_v2.club_memberships SET approved_at=COALESCE(approved_at,now())
    WHERE club_id=$1 AND account_id=$2 AND revoked_at IS NULL RETURNING club_id`, [club.id, club.user_id]);
  if (!mandate) throw notAllowed();
}

// L’inscription crée un premier mandat et un dossier V2. Une décision du panel
// modifie le dossier et la visibilité du club dans la même transaction.
// Renvoie true si la décision change quelque chose : le club est alors prévenu.
async function reviewRegistration(db, club, reviewer, { verificationId, status, note }) {
  const allowed = await one(db, `SELECT 1 FROM mercasport_v2.verification_reviewers
    WHERE account_id=$1 AND disabled_at IS NULL FOR SHARE`, [reviewer]);
  if (!allowed) throw notAllowed();
  const dossier = await findCase(db, club, verificationId);
  if (!dossier) return club.status !== status;
  const approve = status === 'approved';
  if (dossier.status === 'EXPIRED' || (approve && dossier.expired)) {
    throw new HttpError(409, 'Ce justificatif a expiré. Un nouveau dossier est nécessaire.');
  }
  const decide = (caseId, decision, reason) => db.query(
    'SELECT mercasport_v2.review_club_verification($1,$2,$3,$4)', [caseId, reviewer, decision, reason]);
  if (approve) {
    if (dossier.status !== 'APPROVED') {
      const caseId = dossier.status === 'REJECTED' ? await reopenCase(db, club, dossier) : dossier.id;
      await decide(caseId, 'APPROVED', 'Fiche et mandat vérifiés.');
    }
    await approveMandate(db, club);
  } else {
    if (dossier.status === 'APPROVED') await decide(dossier.id, 'SUSPENDED', note);
    if (dossier.status !== 'REJECTED') await decide(dossier.id, 'REJECTED', note);
  }
  return dossier.status !== status.toUpperCase() || club.status === 'pending';
}

// sendLink envoie un e-mail : voir backend/mail.js et backend/alerts.js.
module.exports = (pool, sendLink) => {
  const router = express.Router();
  router.use(requireRole('admin')); // placé en premier : il protège toutes les routes de ce fichier

  // ----- Clubs -----

  // GET /admin/clubs?status=pending. Les comptes bloqués sont gérés plus bas, dans « Comptes ».
  router.get('/clubs', async (req, res) => {
    const status = choice(req.query, 'status', 'Réponse', ['pending', 'approved', 'rejected']);
    res.json(await all(pool, `
      SELECT clubs.id, clubs.name, clubs.city, clubs.description, clubs.contact_name, clubs.contact_role,
             clubs.website, $1::text AS status,
             CASE WHEN dossier.status = 'REJECTED' THEN dossier.reason ELSE clubs.review_note END AS review_note,
             dossier.id AS verification_id, dossier.status AS verification_status,
             lower(dossier.sport_code) AS sport_code, sports.label AS sport, proof.federation_code, proof.kind,
             CASE WHEN reviewer.account_id IS NOT NULL THEN proof.credential_number END AS credential_number,
             users.email, users.email_verified_at IS NOT NULL AS verified, users.created_at,
             (SELECT count(*)::int FROM ads WHERE ads.club_id = clubs.id
                AND (dossier.id IS NULL OR ads.sport_code = lower(dossier.sport_code))) AS ads
      FROM clubs
      JOIN users ON users.id = clubs.user_id
      LEFT JOIN mercasport_v2.verification_reviewers reviewer ON reviewer.account_id=$2 AND reviewer.disabled_at IS NULL
      LEFT JOIN LATERAL (
        SELECT v.id, v.sport_code, v.status, v.valid_until, v.reason, v.credential_id
        FROM mercasport_v2.club_verifications v
        WHERE v.club_id=clubs.id AND v.applicant_account_id=clubs.user_id AND ${currentCase}
      ) dossier ON true
      LEFT JOIN sports ON sports.code = lower(dossier.sport_code)
      LEFT JOIN mercasport_v2.verification_credentials proof ON proof.id=dossier.credential_id
      WHERE NOT users.is_blocked AND $1 = CASE
        WHEN dossier.id IS NULL OR clubs.status = 'pending' THEN clubs.status
        WHEN dossier.status IN ('REJECTED', 'EXPIRED') OR dossier.valid_until <= statement_timestamp() THEN 'rejected'
        WHEN dossier.status = 'APPROVED' AND clubs.status = 'approved' THEN 'approved'
        ELSE 'pending' END
      ORDER BY users.created_at, clubs.id, dossier.sport_code`, [status, req.user.id]));
  });

  // Valider ou refuser. La page renvoie le nom et le site qu'elle affichait : si le club
  // les a changés entre-temps, on refuse, pour ne pas valider une fiche que l'admin n'a pas lue.
  router.patch('/clubs/:id', async (req, res) => {
    const status = choice(req.body, 'status', 'Réponse', ['approved', 'rejected']);
    const note = text(req.body, 'note', 'Raison du refus', { max: 500, optional: status === 'approved' });
    const verificationId = req.body.verification_id == null ? null : bigId(req.body.verification_id);
    const { club, changed } = await explain(transaction(pool, async db => {
      const club = await one(db, `
        SELECT id, status, user_id, name,
          EXISTS (SELECT 1 FROM mercasport_v2.teams t WHERE t.club_id=clubs.id)
          OR EXISTS (SELECT 1 FROM mercasport_v2.club_memberships m WHERE m.club_id=clubs.id) AS has_registration
        FROM clubs WHERE id=$1 AND name=$2 AND website=$3 FOR UPDATE`,
      [bigId(req.params.id), String(req.body.name), String(req.body.website)]);
      if (!club) throw cardChanged();
      const changed = await reviewRegistration(db, club, req.user.id, { verificationId, status, note });
      // Le refus d'un sport ne retire pas les autres validations du club.
      const keepsAnotherSport = status === 'rejected' && club.has_registration && club.status === 'approved'
        && await one(db, 'SELECT 1 FROM visible_club_sports WHERE id=$1 LIMIT 1', [club.id]);
      if (!keepsAnotherSport) {
        await db.query('UPDATE clubs SET status=$1, review_note=$2 WHERE id=$3',
          [status, status === 'approved' ? '' : note, club.id]);
      }
      return { club, changed };
    }), { [REFUSED.NOT_ALLOWED]: notAllowed, [REFUSED.DUPLICATE]: wrongCase, [REFUSED.BROKEN_RULE]: wrongCase });
    if (changed) {
      await sendAlert(pool, sendLink, club.user_id, status === 'approved' ? 'clubApproved' : 'clubRejected',
        { club: club.name, note });
    }
    res.json({ id: club.id, status });
  });

  // Effacer la présentation d'un club, sans le refuser ni bloquer son compte. La page renvoie le texte qu'elle affichait :
  // si le club l'a changé entre-temps, on refuse, pour ne pas effacer un texte que l'admin n'a pas lu.
  // Les signalements de ce club restent à traiter : effacer un texte ne règle pas « faux club ».
  router.delete('/clubs/:id/description', async (req, res) => {
    const reason = readReason(req.body);
    const club = await one(pool, `
      UPDATE clubs SET description = '' WHERE id = $1 AND description = $2 AND description <> ''
      RETURNING id, name, user_id`, [bigId(req.params.id), String(req.body?.description)]);
    if (!club) throw cardChanged();
    await sendAlert(pool, sendLink, club.user_id, 'descriptionErased', { club: club.name, reason }, { always: true });
    res.json({ id: club.id });
  });

  // ----- Signalements -----

  // Une annonce (ad_id) ou un club (club_id). reported_title et reported_text : ce que la personne a signalé.
  // title et description : ce qui est en ligne aujourd'hui. Les deux diffèrent si le club a changé son texte.
  router.get('/reports', async (req, res) => {
    res.json(await all(pool, `
      SELECT reports.id, reports.reason, reports.details, reports.created_at, reporters.email AS reporter,
             coalesce(ads.edited_at > reports.created_at, false) AS edited_since,
             ads.id AS ad_id, ads.title, ${IS_OPEN} AS is_open, ${IS_EXPIRED} AS is_expired,
             ads.closed_by_admin, ads.open_until, ads.sport_code, clubs.name AS club, clubs.user_id AS club_user_id,
             reports.club_id, reports.reported_title, reports.reported_text,
             CASE WHEN reports.club_id IS NULL THEN ads.description ELSE clubs.description END AS description,
             owners.is_blocked
      FROM reports
      LEFT JOIN ads        ON ads.id = reports.ad_id
      JOIN clubs           ON clubs.id = coalesce(reports.club_id, ads.club_id)
      JOIN users owners    ON owners.id = clubs.user_id
      LEFT JOIN users reporters ON reporters.id = reports.user_id
      WHERE NOT reports.is_handled
      ORDER BY reports.created_at, reports.id`));
  });

  router.patch('/reports/:id', async (req, res) => {
    const report = await explain(
      one(pool, 'UPDATE reports SET is_handled = $1 WHERE id = $2 RETURNING id, is_handled',
        [flag(req.body, 'is_handled'), id(req.params.id)]),
      // La même personne a signalé ce club de nouveau depuis : l'ancien signalement ne revient pas à côté.
      { [REFUSED.DUPLICATE]: () => new HttpError(409, 'Un signalement plus récent a remplacé celui-ci.') });
    if (!report) throw new HttpError(404, 'Ce signalement n’existe pas.');
    res.json(report);
  });

  // ----- Annonces -----

  // Lever le retrait ne rouvre pas une annonce clôturée et n'allonge pas sa durée.
  // Un retrait demande une raison. Le club est prévenu une seule fois : pas si l'annonce était déjà retirée.
  router.patch('/ads/:id', async (req, res) => {
    const isOpen = flag(req.body, 'is_open');
    const reason = isOpen ? '' : readReason(req.body);
    const adId = id(req.params.id);
    const decision = await explain(one(pool, `
      WITH before AS (
        SELECT id, closed_by_admin FROM ads WHERE id = $2 FOR UPDATE
      ), decision AS (
        UPDATE ads SET closed_by_admin = NOT $1 FROM before WHERE ads.id = before.id
        RETURNING ads.id, ${IS_OPEN} AS is_open, ${IS_EXPIRED} AS is_expired, ads.closed_by_admin, ads.open_until,
                  ads.title, ads.club_id, ads.closed_by_admin AND NOT before.closed_by_admin AS just_removed
      ), handled AS (
        UPDATE reports SET is_handled = true FROM decision
        WHERE reports.ad_id = decision.id AND decision.closed_by_admin
      )
      SELECT decision.*, clubs.user_id FROM decision JOIN clubs ON clubs.id = decision.club_id`, [isOpen, adId]), {
      [REFUSED.TOO_MANY_OPEN]: () => new HttpError(409, 'Ce club a déjà 20 annonces ouvertes dans ce sport.'),
    });
    if (!decision) throw new HttpError(404, 'Cette annonce n’existe pas.');
    const { title, club_id: clubId, user_id: userId, just_removed: justRemoved, ...ad } = decision;
    if (justRemoved) await sendAlert(pool, sendLink, userId, 'adRemoved', { title, reason }, { always: true });
    res.json(ad);
  });

  // ----- Comptes -----

  // GET /admin/accounts?q=colmar : cherche dans les noms et les e-mails. 30 résultats au plus.
  router.get('/accounts', async (req, res) => {
    const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    res.json(await all(pool, `
      SELECT users.id, users.email, users.role, users.is_blocked, users.created_at,
             COALESCE(clubs.name, players.first_name || ' ' || players.last_name, '') AS name
      FROM users
      LEFT JOIN clubs   ON clubs.user_id = users.id
      LEFT JOIN players ON players.user_id = users.id
      WHERE users.email ILIKE $1 OR clubs.name ILIKE $1 OR players.first_name || ' ' || players.last_name ILIKE $1
      ORDER BY users.is_blocked DESC, users.created_at DESC, users.id DESC
      LIMIT 30`, [contains(search)]));
  });

  // Bloquer ou débloquer. Un compte bloqué est déconnecté partout, tout de suite.
  router.patch('/accounts/:id', async (req, res) => {
    const isBlocked = flag(req.body, 'is_blocked');
    const account = await one(pool, `
      UPDATE users SET is_blocked = $1 WHERE id = $2 AND role <> 'admin' RETURNING id, is_blocked`,
    [isBlocked, bigId(req.params.id)]);
    if (!account) throw new HttpError(404, 'Ce compte n’existe pas, ou c’est un compte admin.');
    if (isBlocked) await closeSessions(pool, account.id);
    res.json(account);
  });

  return router;
};
