// Les équipes : la liste, les membres, et les deux façons d'y entrer (une invitation, ou un lien et une demande).
// Le calendrier, les convocations, les compositions et les scores ont chacun leur fichier.
const express = require('express');
const { requireRole, requireVerified, requireMember } = require('../auth');
const { HttpError, bigId, text, choice, email } = require('../validate');
const { one, all } = require('../queries');
const { transaction } = require('../transaction');
const { newToken, isToken, fingerprint } = require('../tokens');
const { TEAM, teamAccess } = require('../team-access');

const absent = () => new HttpError(404, 'Invitation indisponible.');
const denied = () => new HttpError(403, 'Action réservée au responsable du club.');

// Lit le jeton d'un lien d'invitation et renvoie son empreinte.
function inviteToken(body) {
  if (!isToken(body?.token)) throw absent();
  return fingerprint(body.token);
}

// Fait entrer un compte dans l'équipe, puis ferme ses autres invitations et demandes pour cette équipe.
async function addMember(db, invite, account) {
  // Deux responsables peuvent traiter la même demande depuis deux appareils.
  // Le verrou du compte protège aussi les inscriptions dans deux équipes différentes.
  const profile = await one(db, `SELECT u.id FROM public.users u JOIN public.players p ON p.user_id=u.id
    WHERE u.id=$1 AND NOT u.is_blocked AND u.email_verified_at IS NOT NULL FOR UPDATE OF u`, [account]);
  if (!profile) throw absent();
  const existing = await one(db, `SELECT 1 FROM mercasport_v2.team_memberships WHERE account_id=$1
    AND ended_at IS NULL AND (team_id=$2 OR (role='PLAYER' AND sport_code=$3 AND $4='PLAYER'))`,
  [account, invite.team_id, invite.sport_code, invite.role]);
  if (existing) throw new HttpError(409, 'Un rattachement existe déjà pour cette équipe ou ce sport.');
  if (invite.role === 'PLAYER') {
    const sport = await one(db, `SELECT 1 FROM mercasport_v2.player_profiles
      WHERE account_id=$1 AND sport_code=$2 FOR KEY SHARE`, [account, invite.sport_code]);
    if (!sport) throw new HttpError(409, 'Le profil du joueur doit inclure le sport de cette équipe.');
  }
  await db.query(`INSERT INTO mercasport_v2.team_memberships (team_id,sport_code,account_id,role,started_at)
      VALUES ($1,$2,$3,$4,clock_timestamp())`, [invite.team_id, invite.sport_code, account, invite.role]);
  await db.query(`UPDATE mercasport_v2.team_invitations SET closed_at=now()
    WHERE team_id=$1 AND recipient_id=$2 AND closed_at IS NULL`, [invite.team_id, account]);
  await db.query(`UPDATE mercasport_v2.team_requests r SET resolved_at=now() FROM mercasport_v2.team_invitations i
    WHERE i.team_id=$1 AND i.id=r.invitation_id AND r.account_id=$2 AND r.resolved_at IS NULL`, [invite.team_id, account]);
}

// limits compte les invitations : voir backend/limits.js.
module.exports = (pool, limits) => {
  const router = express.Router();
  const playerOnly = [requireRole('player'), requireVerified];
  async function throttle(user) {
    if (await limits.tooMany('teamInvite', user.id)) throw new HttpError(429, 'Trop de demandes. Réessaie plus tard.');
  }

  // ----- Les équipes -----

  // Mes équipes, avec le nombre de messages non lus dans leur groupe, et les invitations reçues.
  router.get('/my/teams', requireMember, async (req, res) => {
    const teams = await all(pool, `
      SELECT t.*, (SELECT count(*)::int FROM mercasport_v2.conversations c
        JOIN mercasport_v2.messages m ON m.conversation_id=c.id
        LEFT JOIN mercasport_v2.conversation_participants cp ON cp.conversation_id=c.id AND cp.account_id=$1
        WHERE c.team_kind='GROUP' AND c.team_id=t.id::bigint AND m.created_at>=t.started_at
          AND m.sender_account_id<>$1 AND m.id>coalesce(cp.last_read_id,0)) AS unread
      FROM (${TEAM}) t ORDER BY t.club_name,t.sport_code,t.name`, [req.user.id]);
    const invitations = await all(pool, `SELECT id::text, name,club_name,sport_code,role,issuer,expires_at
      FROM mercasport_v2.open_team_invitations WHERE recipient_id=$1 ORDER BY expires_at`, [req.user.id]);
    res.json({ teams, invitations });
  });

  router.post('/teams', requireRole('club'), requireVerified, async (req, res) => {
    const sport = text(req.body, 'sport_code', 'Sport', { max: 30 }).toUpperCase();
    const name = text(req.body, 'name', 'Équipe', { max: 80 });
    if (name.includes('\0') || sport.includes('\0')) throw new HttpError(400, 'JSON invalide.');
    const team = await one(pool, `INSERT INTO mercasport_v2.teams (club_id,sport_code,name)
      SELECT DISTINCT club_id,sport_code,$3 FROM mercasport_v2.active_team_members
      WHERE account_id=$1 AND role='MANAGER' AND sport_code=$2
      ON CONFLICT DO NOTHING RETURNING id::text`, [req.user.id, sport, name]);
    if (!team) throw new HttpError(409, 'Équipe déjà créée ou sport non validé.');
    res.status(201).json(team);
  });

  // Une équipe et ses membres. Le staff reçoit aussi les liens ouverts et les demandes à traiter.
  router.get('/teams/:teamId', requireMember, async (req, res) => {
    const team = await teamAccess(pool, req.user, req.params.teamId);
    // Le poste principal des joueurs sert au staff à préparer un match : les autres joueurs ne le reçoivent pas.
    const members = await all(pool, `SELECT m.account_id::text, m.member_name AS name, m.role, m.membership_id::text,
        m.account_id=$2 AS mine, CASE WHEN $3 AND m.role='PLAYER' THEN p.code END AS position
        FROM mercasport_v2.active_team_members m
        LEFT JOIN mercasport_v2.player_profiles cv ON cv.account_id=m.account_id AND cv.sport_code=m.sport_code
        LEFT JOIN mercasport_v2.position_aliases p ON p.v2_sport=cv.sport_code AND p.v2_code=cv.preferred_position_code
        WHERE m.team_id=$1 AND m.membership_id IS NOT NULL ORDER BY m.role, m.member_name`,
    [team.id, req.user.id, team.staff]);
    const result = { team, members };
    if (team.staff) {
      result.links = await all(pool, `SELECT id::text,expires_at FROM mercasport_v2.open_team_invitations
        WHERE team_id=$1 AND token_hash IS NOT NULL AND (created_by=$2 OR $3) ORDER BY expires_at`,
      [team.id, req.user.id, team.role === 'MANAGER']);
      result.requests = await all(pool, `SELECT r.invitation_id::text, r.account_id::text,
          concat_ws(' ',p.first_name,p.last_name) AS name FROM mercasport_v2.team_requests r
        JOIN mercasport_v2.open_team_invitations i ON i.id=r.invitation_id
        JOIN public.players p ON p.user_id=r.account_id
        WHERE i.team_id=$1 AND r.resolved_at IS NULL ORDER BY r.created_at`, [team.id]);
    }
    res.json(result);
  });

  // ----- Entrer dans une équipe -----

  // Inviter quelqu'un par son e-mail, ou créer un lien à partager (« link: true »).
  // Le lien est montré une seule fois : la base ne garde que l'empreinte de son jeton.
  router.post('/teams/:teamId/invitations', requireMember, async (req, res) => {
    const role = choice(req.body, 'role', 'Rôle', ['PLAYER', 'COACH']);
    const direct = req.body.link !== true;
    const address = direct ? email(req.body) : null;
    const token = direct ? null : newToken();
    await throttle(req.user);
    await transaction(pool, async db => {
      const team = await teamAccess(db, req.user, req.params.teamId, { staff: true, lock: true });
      if (role === 'COACH' && (!direct || team.role !== 'MANAGER')) throw denied();
      const args = [team.id, req.user.id, team.membership_id, role];
      if (direct) {
        // Réponse identique si le destinataire n'a pas encore de compte. Pas d'annuaire d'e-mails.
        await db.query(`INSERT INTO mercasport_v2.team_invitations
            (team_id,created_by,issuer_membership_id,role,recipient_id)
          SELECT $1,$2,$3,$4,u.id FROM public.users u JOIN public.players p ON p.user_id=u.id
          WHERE lower(u.email)=$5 AND u.id<>$2 AND NOT u.is_blocked AND u.email_verified_at IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM mercasport_v2.active_team_members WHERE team_id=$1 AND account_id=u.id)
            AND NOT EXISTS (SELECT 1 FROM mercasport_v2.open_team_invitations
              WHERE team_id=$1 AND role=$4 AND recipient_id=u.id)`, [...args, address]);
      } else {
        await db.query(`INSERT INTO mercasport_v2.team_invitations
          (team_id,created_by,issuer_membership_id,role,token_hash) VALUES ($1,$2,$3,$4,$5)`, [...args, fingerprint(token)]);
      }
    });
    res.status(direct ? 202 : 201).json(direct ? { ok: true } : { token });
  });

  // Répondre à une invitation reçue.
  router.post('/team-invitations/:id/answer', playerOnly, async (req, res) => {
    const decision = choice(req.body, 'decision', 'Réponse', ['ACCEPT', 'DECLINE']);
    const args = [bigId(req.params.id), req.user.id];
    await transaction(pool, async db => {
      const team = await one(db, `SELECT t.id FROM mercasport_v2.teams t JOIN mercasport_v2.team_invitations i
        ON t.id=i.team_id WHERE i.id=$1 AND i.recipient_id=$2 FOR UPDATE OF t`, args);
      if (!team) throw absent();
      const invite = await one(db, 'SELECT * FROM mercasport_v2.open_team_invitations WHERE id=$1 AND recipient_id=$2', args);
      if (!invite) throw absent();
      if (decision === 'ACCEPT') await addMember(db, invite, req.user.id);
      else await db.query('UPDATE mercasport_v2.team_invitations SET closed_at=now() WHERE id=$1 AND recipient_id=$2', args);
    });
    res.sendStatus(204);
  });

  // Avec un lien : voir de quelle équipe il s'agit, puis demander à y entrer.
  router.post('/team-invitations/preview', playerOnly, async (req, res) => {
    const team = await one(pool, `SELECT name,club_name,sport_code FROM mercasport_v2.open_team_invitations
      WHERE token_hash=$1`, [inviteToken(req.body)]);
    if (!team) throw absent();
    res.json(team);
  });

  router.post('/team-requests', playerOnly, async (req, res) => {
    await throttle(req.user);
    const request = await one(pool, `INSERT INTO mercasport_v2.team_requests (invitation_id,account_id)
      SELECT i.id,$2 FROM mercasport_v2.open_team_invitations i WHERE i.token_hash=$1
      AND NOT EXISTS (SELECT 1 FROM mercasport_v2.active_team_members a WHERE a.team_id=i.team_id AND a.account_id=$2)
      ON CONFLICT DO NOTHING RETURNING invitation_id`, [inviteToken(req.body), req.user.id]);
    if (!request) throw absent();
    res.sendStatus(202);
  });

  // Le staff accepte ou refuse une demande venue d'un lien.
  router.post('/teams/:teamId/requests/:inviteId/:accountId', requireMember, async (req, res) => {
    const { teamId, inviteId, accountId } = req.params;
    const decision = choice(req.body, 'decision', 'Réponse', ['ACCEPT', 'DECLINE']);
    await transaction(pool, async db => {
      const team = await teamAccess(db, req.user, teamId, { staff: true, lock: true });
      const invite = await one(db, `UPDATE mercasport_v2.team_requests r SET resolved_at=now()
        FROM mercasport_v2.open_team_invitations i WHERE i.id=r.invitation_id AND i.team_id=$1
          AND r.invitation_id=$2 AND r.account_id=$3 AND i.token_hash IS NOT NULL AND r.resolved_at IS NULL
        RETURNING i.team_id,i.role,i.sport_code`, [team.id, bigId(inviteId), bigId(accountId)]);
      if (!invite) throw absent();
      if (decision === 'ACCEPT') await addMember(db, invite, accountId);
    });
    res.sendStatus(204);
  });

  // Désactiver un lien.
  router.delete('/teams/:teamId/invitations/:id', requireMember, async (req, res) => {
    await transaction(pool, async db => {
      const team = await teamAccess(db, req.user, req.params.teamId, { staff: true, lock: true });
      const closed = await one(db, `UPDATE mercasport_v2.team_invitations SET closed_at=now()
        WHERE id=$1 AND team_id=$2 AND (created_by=$3 OR $4) AND closed_at IS NULL RETURNING id`,
      [bigId(req.params.id), team.id, req.user.id, team.role === 'MANAGER']);
      if (!closed) throw absent();
    });
    res.sendStatus(204);
  });

  // Quitter l'équipe, ou en retirer quelqu'un. Un entraîneur ne retire que des joueurs.
  router.delete('/teams/:teamId/members/:id', requireMember, async (req, res) => {
    await transaction(pool, async db => {
      const team = await teamAccess(db, req.user, req.params.teamId, { lock: true });
      const removed = await one(db, `UPDATE mercasport_v2.team_memberships
        SET ended_at=greatest(clock_timestamp(),started_at+interval '1 microsecond')
        WHERE team_id=$1 AND id=$2 AND ended_at IS NULL
          AND (account_id=$3 OR $4='MANAGER' OR ($4='COACH' AND role='PLAYER')) RETURNING id`,
      [team.id, bigId(req.params.id), req.user.id, team.role]);
      if (!removed) throw denied();
    });
    res.sendStatus(204);
  });

  return router;
};
