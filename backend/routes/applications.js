// Candidatures : postuler, suivre, retirer, répondre.
const express = require('express');
const { requireRole, requireVerified } = require('../auth');
const { HttpError, text, choice, id } = require('../validate');
const { one, all, REFUSED, explain } = require('../queries');
const { sendAlert } = require('../alerts');
const { IS_OPEN, IS_EXPIRED, VISIBLE_CLUB, AD_LABELS } = require('../open-ads');

// sendLink envoie un e-mail : voir backend/mail.js et backend/alerts.js. limits compte les essais : voir backend/limits.js.
module.exports = (pool, sendLink, limits) => {
  const router = express.Router();

  // Un joueur postule.
  router.post('/ads/:id/applications', requireRole('player'), requireVerified, async (req, res) => {
    const adId = id(req.params.id);
    const message = text(req.body, 'message', 'Message', { min: 20, max: 2000 });
    const ad = await one(pool, `
      SELECT ${IS_OPEN} AS is_open, ${IS_EXPIRED} AS is_expired, ads.title, clubs.user_id AS club_user_id,
             EXISTS (SELECT 1 FROM mercasport_v2.player_profiles cv WHERE cv.account_id=$2)
             AND NOT EXISTS (SELECT 1 FROM mercasport_v2.player_profiles cv
                              WHERE cv.account_id=$2 AND cv.catalog_sport=ads.sport_code) AS missing_cv
      FROM ads ${VISIBLE_CLUB} WHERE ads.id = $1`, [adId, req.user.id]);
    if (!ad) throw new HttpError(404, 'Cette annonce n’existe pas.');
    if (ad.is_expired) throw new HttpError(409, 'Cette annonce a été fermée après 60 jours.');
    if (!ad.is_open) throw new HttpError(409, 'Le club a clôturé cette annonce.');
    if (ad.missing_cv) throw new HttpError(409, 'Complète ton CV dans ce sport pour postuler.');
    if (await limits.tooMany('application', req.user.id)) {
      throw new HttpError(429, 'Tu as envoyé 20 candidatures en 24 heures, le maximum. Réessaie demain.');
    }
    const application = await explain(one(pool, `
      INSERT INTO applications (ad_id, player_id, message)
      SELECT ads.id, $2, $3 FROM ads ${VISIBLE_CLUB}
      WHERE ads.id = $1 AND ${IS_OPEN} FOR SHARE OF ads
      RETURNING id, status`, [adId, req.user.player_id, message]), {
      [REFUSED.DUPLICATE]: () => new HttpError(409, 'Tu as déjà postulé à cette annonce.'),
    });
    if (!application) throw new HttpError(409, 'Cette annonce n’est plus disponible.');
    // Le club est prévenu. Le message ne contient rien sur le joueur : il le lira sur le site.
    // Deux e-mails par jour au plus pour ce joueur sur cette annonce : retirer sa candidature et la renvoyer
    // plusieurs fois ne remplit pas la boîte du club.
    if (!await limits.tooMany('applicationAlert', req.user.id, adId)) {
      await sendAlert(pool, sendLink, ad.club_user_id, 'newApplication', { title: ad.title });
    }
    res.status(201).json(application);
  });

  // Les candidatures du joueur connecté.
  router.get('/my/applications', requireRole('player'), async (req, res) => {
    res.json(await all(pool, `
      SELECT applications.id, applications.status, applications.message, applications.created_at,
             coalesce(ads.edited_at > applications.created_at, false) AS edited_since,
             ads.id AS ad_id, ads.title, ads.division, ads.team_kind, ${IS_OPEN} AS is_open, ads.sport_code, ads.position_code,
             positions.label AS position, divisions.label AS division_label,
             sports.label AS sport, clubs.id AS club_id, clubs.name AS club, clubs.city,
             visible.id IS NOT NULL AS is_visible
      FROM applications
      JOIN ads ON ads.id = applications.ad_id
      ${AD_LABELS}
      JOIN clubs ON clubs.id = ads.club_id
      LEFT JOIN visible_club_sports AS visible ON visible.id = ads.club_id
        AND visible.sport_code = ads.sport_code AND NOT ads.closed_by_admin
      WHERE applications.player_id = $1
      ORDER BY applications.created_at DESC, applications.id DESC`, [req.user.player_id]));
  });

  // Le joueur retire sa candidature. Elle est effacée, et la base efface la discussion avec elle (ON DELETE CASCADE).
  // Impossible après un refus : il suffirait sinon de la retirer et de postuler de nouveau pour insister.
  router.delete('/applications/:id', requireRole('player'), async (req, res) => {
    const mine = [id(req.params.id), req.user.player_id];
    const removed = await one(pool, `
      DELETE FROM applications USING ads
      WHERE applications.id = $1 AND applications.player_id = $2 AND applications.status <> 'rejected'
        AND ads.id = applications.ad_id
      RETURNING applications.status, ads.title, ads.club_id`, mine);
    if (!removed) {
      const kept = await one(pool, 'SELECT 1 FROM applications WHERE id = $1 AND player_id = $2', mine);
      if (kept) throw new HttpError(409, 'Le club a refusé cette candidature : tu ne peux plus la retirer.');
      throw new HttpError(404, 'Cette candidature n’existe plus.');
    }
    // Le club comptait sur ce joueur : il est prévenu. Une candidature encore sans réponse part sans e-mail.
    if (removed.status === 'accepted') {
      const club = await one(pool, 'SELECT user_id FROM clubs WHERE id = $1', [removed.club_id]);
      await sendAlert(pool, sendLink, club?.user_id, 'applicationWithdrawn', { title: removed.title });
    }
    res.json({ ok: true });
  });

  // Les candidatures reçues sur une annonce : seulement pour le club qui l'a publiée.
  router.get('/ads/:id/applications', requireRole('club'), async (req, res) => {
    const adId = id(req.params.id);
    const ad = await one(pool, `SELECT ads.id FROM ads ${VISIBLE_CLUB} WHERE ads.id = $1 AND ads.club_id = $2`,
      [adId, req.user.club_id]);
    if (!ad) throw new HttpError(404, 'Cette annonce n’existe pas dans ton club.');
    res.json(await all(pool, `
      SELECT applications.id, applications.status, applications.message, applications.created_at,
             players.first_name, players.last_name, players.city,
             COALESCE(cv.foot, CASE WHEN players.sport_code=ads.sport_code THEN players.foot END) AS foot,
             COALESCE(cv.bio, CASE WHEN players.sport_code=ads.sport_code THEN players.bio END) AS bio,
             ads.sport_code, sports.label AS sport, positions.label AS position,
             CASE WHEN cv.account_id IS NOT NULL THEN jsonb_build_object(
               'secondary_position', cv.additional_position_labels[1],
               'additional_positions', cv.additional_position_labels, 'hand', cv.hand, 'height_cm', cv.height_cm,
               'division', cv.division, 'availability', cv.availability,
               'available_days', cv.available_days, 'motivations', cv.motivations, 'honours', cv.honours,
               'radius_km', cv.radius_km, 'seasons', cv.seasons) END AS cv
      FROM visible_applications AS applications
      JOIN ads            ON ads.id = applications.ad_id
      JOIN players        ON players.id = applications.player_id
      JOIN users          ON users.id = players.user_id
      JOIN sports         ON sports.code = ads.sport_code
      LEFT JOIN sports_cv cv ON cv.account_id = users.id AND cv.sport_code = ads.sport_code
      LEFT JOIN positions ON positions.sport_code = ads.sport_code AND positions.code =
        COALESCE(cv.position_code, CASE WHEN players.sport_code=ads.sport_code THEN players.position_code END)
      WHERE applications.ad_id = $1
      ORDER BY applications.created_at, applications.id`, [adId]));
  });

  // Le club accepte, refuse, ou remet en attente.
  router.patch('/applications/:id', requireRole('club'), async (req, res) => {
    const status = choice(req.body, 'status', 'Réponse', ['pending', 'accepted', 'rejected']);
    // « before » garde la réponse d'avant : on ne prévient le joueur que si elle change.
    const answered = await one(pool, `
      WITH before AS (
        SELECT applications.id, applications.status, applications.player_id, ads.title
        FROM applications JOIN ads ON ads.id = applications.ad_id
        WHERE applications.id = $2 AND ads.club_id = $3 AND NOT ads.closed_by_admin
          AND EXISTS (SELECT 1 FROM visible_club_sports c WHERE c.id=ads.club_id AND c.sport_code=ads.sport_code)
        FOR UPDATE OF applications
      )
      UPDATE applications SET status = $1
      FROM before
      WHERE applications.id = before.id
      RETURNING applications.id, applications.status, before.status AS previous, before.player_id, before.title`,
    [status, id(req.params.id), req.user.club_id]);
    if (!answered) throw new HttpError(404, 'Cette candidature n’est plus dans ton club : le joueur l’a peut-être retirée.');
    // Accepter ou refuser prévient le joueur, une fois. « Remettre en attente » ne lui envoie rien.
    // Deux e-mails par jour au plus pour une même candidature : un club qui change d'avis dix fois n'en envoie pas dix.
    if (status !== 'pending' && status !== answered.previous && !await limits.tooMany('answerAlert', answered.id)) {
      const player = await one(pool, 'SELECT user_id FROM players WHERE id = $1', [answered.player_id]);
      const club = await one(pool, 'SELECT name FROM clubs WHERE id = $1', [req.user.club_id]);
      await sendAlert(pool, sendLink, player.user_id,
        status === 'accepted' ? 'applicationAccepted' : 'applicationRejected', { title: answered.title, club: club.name });
    }
    res.json({ id: answered.id, status: answered.status });
  });

  return router;
};
