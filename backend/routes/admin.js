// L'espace admin : vérifier les clubs, lire les signalements, retirer une annonce, bloquer un compte.
const express = require('express');
const { requireRole, closeSessions } = require('../auth');
const { HttpError, text, choice, id } = require('../validate');
const { sendAlert } = require('../alerts');
const { TOO_MANY_OPEN } = require('../open-ads');
const { transaction } = require('../transaction');

// L’inscription crée un premier mandat et un dossier V2. Une décision du panel
// modifie le dossier et la visibilité du club dans la même transaction.
async function reviewRegistration(db, club, reviewer, note) {
  const { rows } = await db.query(`
    SELECT v.id, v.status, v.sport_code, c.kind, c.federation_code, c.credential_number
    FROM mercasport_v2.club_verifications v
    JOIN mercasport_v2.verification_credentials c ON c.id=v.credential_id
    WHERE v.club_id=$1 AND v.applicant_account_id=$2
    ORDER BY v.id DESC LIMIT 1 FOR UPDATE OF v`, [club.id, club.user_id]);
  const dossier = rows[0];
  if (!dossier) return; // Clubs fictifs de la démo, sans justificatif.
  const allowed = await db.query(`SELECT 1 FROM mercasport_v2.verification_reviewers
    WHERE account_id=$1 AND disabled_at IS NULL FOR SHARE`, [reviewer]);
  if (!allowed.rows.length) throw new HttpError(403, 'Vérification non autorisée.');
  const approve = club.status === 'approved';
  const decide = (status, reason) => db.query(
    'SELECT mercasport_v2.review_club_verification($1,$2,$3,$4)', [dossier.id, reviewer, status, reason]);
  if (dossier.status === 'REJECTED' && approve) {
    // Une décision close reste dans l’historique.
    const reopened = await db.query('SELECT mercasport_v2.submit_club_verification($1,$2,$3,$4,$5,$6) AS id',
      [club.id, dossier.sport_code, club.user_id, dossier.kind, dossier.federation_code, dossier.credential_number]);
    dossier.id = reopened.rows[0].id;
    dossier.status = 'PENDING';
  }
  if (dossier.status === 'APPROVED' && !approve) await decide('SUSPENDED', note);
  if (approve && dossier.status !== 'APPROVED') await decide('APPROVED', 'Fiche et mandat vérifiés.');
  if (!approve && dossier.status !== 'REJECTED') await decide('REJECTED', note);
  if (approve) await db.query(`UPDATE mercasport_v2.club_memberships SET approved_at=COALESCE(approved_at,now())
    WHERE club_id=$1 AND account_id=$2 AND revoked_at IS NULL`, [club.id, club.user_id]);
}

// Lit une valeur true ou false dans la demande.
function flag(body, field) {
  if (typeof body?.[field] !== 'boolean') throw new HttpError(400, 'Demande invalide : true ou false attendu.');
  return body[field];
}

// sendLink envoie un e-mail : voir backend/mail.js et backend/alerts.js.
module.exports = (pool, sendLink) => {
  const router = express.Router();
  router.use(requireRole('admin')); // placé en premier : il protège toutes les routes de ce fichier

  // ----- Clubs -----

  // GET /admin/clubs?status=pending. Les comptes bloqués sont gérés plus bas, dans « Comptes ».
  router.get('/clubs', async (req, res) => {
    const status = choice(req.query, 'status', 'Réponse', ['pending', 'approved', 'rejected']);
    const { rows } = await pool.query(`
      SELECT clubs.id, clubs.name, clubs.city, clubs.description, clubs.contact_name, clubs.contact_role,
             clubs.website, clubs.status, clubs.review_note, proof.federation_code, proof.kind,
             CASE WHEN reviewer.account_id IS NOT NULL THEN proof.credential_number END AS credential_number,
             users.email, users.email_verified_at IS NOT NULL AS verified, users.created_at,
             (SELECT count(*)::int FROM ads WHERE ads.club_id = clubs.id) AS ads
      FROM clubs
      JOIN users ON users.id = clubs.user_id
      LEFT JOIN mercasport_v2.verification_reviewers reviewer ON reviewer.account_id=$2 AND reviewer.disabled_at IS NULL
      LEFT JOIN LATERAL (
        SELECT v.credential_id FROM mercasport_v2.club_verifications v
        WHERE v.club_id=clubs.id AND v.applicant_account_id=clubs.user_id ORDER BY v.id DESC LIMIT 1
      ) dossier ON true
      LEFT JOIN mercasport_v2.verification_credentials proof ON proof.id=dossier.credential_id
      WHERE clubs.status = $1 AND NOT users.is_blocked
      ORDER BY users.created_at, clubs.id`, [status, req.user.id]);
    res.json(rows);
  });

  // Valider ou refuser. La page renvoie le nom et le site qu'elle affichait : si le club
  // les a changés entre-temps, on refuse, pour ne pas valider une fiche que l'admin n'a pas lue.
  router.patch('/clubs/:id', async (req, res) => {
    const status = choice(req.body, 'status', 'Réponse', ['approved', 'rejected']);
    const note = text(req.body, 'note', 'Raison du refus', { max: 500, optional: status === 'approved' });
    // « before » garde le statut d'avant : le club n'est prévenu que s'il change.
    const { rows } = await transaction(pool, async db => {
      const result = await db.query(`
        WITH before AS (SELECT id, status FROM clubs WHERE id = $3 AND name = $4 AND website = $5 FOR UPDATE)
        UPDATE clubs SET status = $1, review_note = $2
        FROM before WHERE clubs.id = before.id
        RETURNING clubs.id, clubs.status, before.status AS previous, clubs.user_id, clubs.name`,
      [status, status === 'approved' ? '' : note, id(req.params.id), String(req.body.name), String(req.body.website)]);
      if (!result.rows[0]) throw new HttpError(409, 'Cette fiche vient de changer. Recharge la page pour la relire.');
      if (result.rows[0].previous !== status) await reviewRegistration(db, result.rows[0], req.user.id, note);
      return result;
    }).catch(error => {
      if (error.code === '42501') throw new HttpError(403, 'Vérification non autorisée.');
      if (['23505', '23514'].includes(error.code)) throw new HttpError(409, 'Vérifie le justificatif et le statut du dossier.');
      throw error;
    });
    if (rows[0].previous !== status) {
      await sendAlert(pool, sendLink, rows[0].user_id, status === 'approved' ? 'clubApproved' : 'clubRejected',
        { club: rows[0].name, note });
    }
    res.json({ id: rows[0].id, status: rows[0].status });
  });

  // ----- Signalements -----

  router.get('/reports', async (req, res) => {
    const { rows } = await pool.query(`
      SELECT reports.id, reports.reason, reports.details, reports.created_at, reporters.email AS reporter,
             ads.id AS ad_id, ads.title, ads.is_open, clubs.name AS club, clubs.user_id AS club_user_id,
             owners.is_blocked
      FROM reports
      JOIN ads             ON ads.id = reports.ad_id
      JOIN clubs           ON clubs.id = ads.club_id
      JOIN users owners    ON owners.id = clubs.user_id
      LEFT JOIN users reporters ON reporters.id = reports.user_id
      WHERE NOT reports.is_handled
      ORDER BY reports.created_at, reports.id`);
    res.json(rows);
  });

  router.patch('/reports/:id', async (req, res) => {
    const { rows } = await pool.query('UPDATE reports SET is_handled = $1 WHERE id = $2 RETURNING id, is_handled',
      [flag(req.body, 'is_handled'), id(req.params.id)]);
    if (!rows[0]) throw new HttpError(404, 'Ce signalement n’existe pas.');
    res.json(rows[0]);
  });

  // ----- Annonces -----

  // Retirer une annonce (is_open: false) ou la rétablir. Retirer classe aussi ses signalements.
  router.patch('/ads/:id', async (req, res) => {
    const isOpen = flag(req.body, 'is_open');
    const adId = id(req.params.id);
    let rows;
    try {
      ({ rows } = await pool.query(
        'UPDATE ads SET is_open = $1, closed_by_admin = NOT $1 WHERE id = $2 RETURNING id, is_open, closed_by_admin', [isOpen, adId]));
    } catch (error) {
      if (error.code === TOO_MANY_OPEN) throw new HttpError(409, 'Ce club a déjà 20 annonces ouvertes, le maximum.');
      throw error;
    }
    if (!rows[0]) throw new HttpError(404, 'Cette annonce n’existe pas.');
    if (!isOpen) await pool.query('UPDATE reports SET is_handled = true WHERE ad_id = $1', [adId]);
    res.json(rows[0]);
  });

  // ----- Comptes -----

  // GET /admin/accounts?q=colmar : cherche dans les noms et les e-mails. 30 résultats au plus.
  router.get('/accounts', async (req, res) => {
    const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const { rows } = await pool.query(`
      SELECT users.id, users.email, users.role, users.is_blocked, users.created_at,
             COALESCE(clubs.name, players.first_name || ' ' || players.last_name, '') AS name
      FROM users
      LEFT JOIN clubs   ON clubs.user_id = users.id
      LEFT JOIN players ON players.user_id = users.id
      WHERE users.email ILIKE $1 OR clubs.name ILIKE $1 OR players.first_name || ' ' || players.last_name ILIKE $1
      ORDER BY users.is_blocked DESC, users.created_at DESC, users.id DESC
      LIMIT 30`, [`%${search.replace(/[\\%_]/g, '\\$&')}%`]);
    res.json(rows);
  });

  // Bloquer ou débloquer. Un compte bloqué est déconnecté partout, tout de suite.
  router.patch('/accounts/:id', async (req, res) => {
    const isBlocked = flag(req.body, 'is_blocked');
    const { rows } = await pool.query(
      "UPDATE users SET is_blocked = $1 WHERE id = $2 AND role <> 'admin' RETURNING id, is_blocked", [isBlocked, id(req.params.id)]);
    if (!rows[0]) throw new HttpError(404, 'Ce compte n’existe pas, ou c’est un compte admin.');
    if (isBlocked) await closeSessions(pool, rows[0].id);
    res.json(rows[0]);
  });

  return router;
};
