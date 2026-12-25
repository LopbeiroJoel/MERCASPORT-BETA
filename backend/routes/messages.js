// La messagerie : la discussion privée d'une candidature acceptée, et le groupe d'une équipe.
// Une seule implémentation des messages, deux critères d'accès distincts.
const express = require('express');
const { requireMember } = require('../auth');
const { HttpError, invalidId, id, bigId, text } = require('../validate');
const { one, all } = require('../queries');
const { transaction } = require('../transaction');
const { teamAccess, groupThread, shareTeamMessage } = require('../team-access');

const PAGE = 50;
const PRIVATE = '/applications/:id/messages';
const GROUP = '/teams/:teamId/messages';
const PATHS = [PRIVATE, GROUP];
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const unavailable = () => new HttpError(404, 'Cette discussion est indisponible.');

// ----- Trouver la discussion -----
// « write » : la personne va écrire. On pose alors les verrous qu'il faut, et le groupe est créé s'il n'existe pas.

async function teamThread(db, user, teamId, write) {
  const team = await teamAccess(db, user, teamId, { lock: write });
  if (write) return { team, conversation: await groupThread(db, team.id, user.id) };
  const group = await one(db, `SELECT id::text FROM mercasport_v2.conversations
    WHERE team_id=$1 AND team_kind='GROUP'`, [team.id]);
  return { team, conversation: group?.id };
}

async function privateThread(db, user, application, write) {
  const who = user.id;
  if (write) {
    // Un seul premier message à la fois, même si les deux interlocuteurs écrivent ensemble.
    await db.query('SELECT id FROM public.applications WHERE id=$1 FOR UPDATE', [application]);
  }
  const pair = await one(db, `SELECT conversation_id::text, peer_id::text
    FROM mercasport_v2.recruitment_contacts WHERE account_id=$1 AND application_id=$2`, [who, application]);
  if (!pair) throw unavailable();
  const peer = pair.peer_id;
  if (write) {
    // Sérialiser blocage et envoi y compris pour deux candidatures de la même paire.
    await db.query('SELECT id FROM mercasport_v2.accounts WHERE id IN ($1,$2) ORDER BY id FOR NO KEY UPDATE', [who, peer]);
  }
  const flags = await one(db, `SELECT bool_or(blocker=$1) AS mine, count(*)>0 AS blocked
    FROM mercasport_v2.private_blocks WHERE (blocker=$1 AND blocked=$2) OR (blocker=$2 AND blocked=$1)`, [who, peer]);
  return { conversation: pair.conversation_id, peer, application, blocked: flags.blocked, mine: flags.mine };
}

const resolveThread = async (db, req, write = false) => (req.params.teamId
  ? teamThread(db, req.user, req.params.teamId, write)
  : privateThread(db, req.user, id(req.params.id), write));

// Une discussion privée n'existe dans la base qu'à partir de son premier message.
async function createPrivate(db, application, me, peer) {
  const conversation = await one(db, `INSERT INTO mercasport_v2.conversations (site_application_id)
    VALUES ($1) RETURNING id::text`, [application]);
  await db.query(`INSERT INTO mercasport_v2.conversation_participants (conversation_id,account_id)
    VALUES ($1,$2),($1,$3)`, [conversation.id, me, peer]);
  return conversation.id;
}

// ----- Les messages -----

// Filtre la période côté SQL, sans perdre les microsecondes à travers une Date JS.
// Un membre réinvité ne reçoit ni les anciens messages ni les citations antérieures.
const visible = `($3::bigint IS NULL OR EXISTS (
  SELECT 1 FROM mercasport_v2.active_team_members a WHERE a.team_id=$3 AND a.account_id=$2
  AND m.created_at>=a.started_at))`;

// Ce que la page reçoit pour un message : seulement ce qui le concerne.
function messageData(row) {
  const result = { id: row.id, body: row.body, mine: row.mine, created_at: row.created_at };
  if (row.reply_to) result.reply_to = row.reply_to;
  if (row.author) result.author = row.author;
  if (row.kind && row.kind !== 'TEXT') {
    result.kind = row.kind;
    result.event_id = row.event_id;
  }
  return result;
}

const returning = 'id::text, body, true AS mine, created_at, reply_to::text';

// « key » : un numéro choisi par la page. Si l'envoi arrive deux fois (réseau coupé), le message n'est écrit qu'une fois.
async function send(db, req, { body, reply, key }) {
  const thread = await resolveThread(db, req, true);
  if (thread.blocked) throw new HttpError(403, 'Envoi désactivé pour cette discussion.');
  const who = req.user.id;
  const conversation = thread.conversation ?? await createPrivate(db, thread.application, who, thread.peer);
  const scope = [conversation, who, thread.team?.id || null];
  if (key) {
    const existing = await one(db, `SELECT ${returning} FROM mercasport_v2.messages m
      WHERE conversation_id=$1 AND sender_account_id=$2 AND ${visible} AND client_id=$4`, [...scope, key]);
    if (existing) {
      if (existing.body !== body || existing.reply_to !== reply) throw new HttpError(409, 'Envoi déjà traité.');
      return messageData(existing);
    }
  }
  if (reply && !await one(db, `SELECT 1 FROM mercasport_v2.messages m
      WHERE conversation_id=$1 AND ${visible} AND id=$4 AND $2::bigint IS NOT NULL`, [...scope, reply])) {
    throw new HttpError(400, 'Message de référence indisponible.');
  }
  return messageData(await one(db, `INSERT INTO mercasport_v2.messages
    (conversation_id,sender_account_id,team_id,body,reply_to,client_id,created_at)
    VALUES ($1,$2,$3,$4,$5,$6,clock_timestamp()) RETURNING ${returning}`, [...scope, body, reply, key]));
}

// limits compte les envois : voir backend/limits.js.
module.exports = (pool, limits) => {
  const router = express.Router();
  const throttle = async user => {
    if (await limits.tooMany('chat', user.id)) throw new HttpError(429, 'Trop de messages. Réessaie dans une minute.');
  };

  // Les discussions privées, la plus récente en premier.
  router.get('/my/conversations', requireMember, async (req, res) => {
    const conversations = await all(pool, `SELECT a.application_id, a.title, a.sport_code, a.name,
      recent.body, recent.created_at, (
        SELECT count(*)::int FROM mercasport_v2.messages m WHERE m.conversation_id=a.conversation_id
          AND m.id>coalesce(cp.last_read_id,0) AND m.sender_account_id<>$1
      ) AS unread
      FROM mercasport_v2.recruitment_contacts a
      LEFT JOIN mercasport_v2.conversation_participants cp ON cp.conversation_id=a.conversation_id AND cp.account_id=$1
      LEFT JOIN LATERAL (SELECT m.body, m.created_at FROM mercasport_v2.messages m
                         WHERE m.conversation_id=a.conversation_id ORDER BY m.id DESC LIMIT 1) recent ON true
      WHERE a.account_id=$1 ORDER BY recent.created_at DESC NULLS LAST, a.application_id DESC`, [req.user.id]);
    res.json({ conversations });
  });

  // Lire une page de messages : les derniers, ceux d'avant (« before ») ou ceux arrivés depuis (« after »).
  router.get(PATHS, requireMember, async (req, res) => {
    const { before, after } = req.query;
    if (before !== undefined && after !== undefined) throw invalidId();
    const newer = after !== undefined;
    const cursor = before === undefined && !newer ? null : bigId(before ?? after);
    const thread = await resolveThread(pool, req);
    const flags = thread.blocked ? { blocked: true, blocked_by_me: Boolean(thread.mine) } : {};
    if (!thread.conversation) return res.json({ messages: [], has_more: false, ...flags });
    const rows = await all(pool, `SELECT m.id::text, m.body, m.sender_account_id=$2 AS mine, m.created_at,
          m.kind, m.event_id::text, parent.id::text AS reply_to,
          CASE WHEN $3::bigint IS NOT NULL THEN coalesce(u.first_name,c.name) END AS author
        FROM mercasport_v2.messages m
        LEFT JOIN public.players u ON u.user_id=m.sender_account_id
        LEFT JOIN public.clubs c ON c.user_id=m.sender_account_id
        LEFT JOIN mercasport_v2.messages parent ON parent.id=m.reply_to
          AND ($3::bigint IS NULL OR EXISTS (SELECT 1 FROM mercasport_v2.active_team_members a
            WHERE a.team_id=$3 AND a.account_id=$2 AND parent.created_at>=a.started_at))
        WHERE m.conversation_id=$1 AND ${visible} AND ($4::bigint IS NULL OR m.id ${newer ? '>' : '<'} $4)
        ORDER BY m.id ${newer ? 'ASC' : 'DESC'} LIMIT ${PAGE + 1}`,
    [thread.conversation, req.user.id, thread.team?.id || null, cursor]);
    const messages = rows.slice(0, PAGE).map(messageData);
    res.json({ messages: newer ? messages : messages.reverse(), has_more: rows.length > PAGE, ...flags });
  });

  router.post(PATHS, requireMember, async (req, res) => {
    const body = text(req.body, 'body', 'Message', { max: 2000 });
    if (body.includes('\0')) throw new HttpError(400, 'JSON invalide.', 'body');
    const reply = req.body.reply_to == null ? null : bigId(req.body.reply_to);
    const key = req.body.client_id ?? null;
    if (key !== null && (typeof key !== 'string' || !UUID.test(key))) throw invalidId();
    await throttle(req.user);
    const message = await transaction(pool, db => send(db, req, { body, reply, key }));
    res.status(201).json(message);
  });

  // « J'ai lu jusqu'à ce message » : ce qui reste après lui compte comme non lu.
  router.post(PATHS.map(path => path + '/read'), requireMember, async (req, res) => {
    const thread = await resolveThread(pool, req);
    const read = await one(pool, `INSERT INTO mercasport_v2.conversation_participants AS cp
        (conversation_id, account_id,last_read_id)
      SELECT m.conversation_id,$2,m.id FROM mercasport_v2.messages m
      WHERE m.conversation_id=$1 AND m.id=$4 AND ${visible}
      ON CONFLICT (conversation_id,account_id) DO UPDATE SET last_read_id=greatest(cp.last_read_id,excluded.last_read_id)
      RETURNING last_read_id`, [thread.conversation || null, req.user.id, thread.team?.id || null, bigId(req.body?.id)]);
    if (!read) throw unavailable();
    res.sendStatus(204);
  });

  // Bloquer ou débloquer l'autre personne : plus personne n'écrit dans la discussion.
  router.put(PRIVATE + '/block', requireMember, async (req, res) => {
    if (typeof req.body?.blocked !== 'boolean') throw new HttpError(400, 'JSON invalide.');
    await transaction(pool, async db => {
      const { peer } = await resolveThread(db, req, true);
      await db.query(req.body.blocked
        ? 'INSERT INTO mercasport_v2.private_blocks (blocker,blocked) VALUES ($1,$2) ON CONFLICT DO NOTHING'
        : 'DELETE FROM mercasport_v2.private_blocks WHERE blocker=$1 AND blocked=$2', [req.user.id, peer]);
    });
    res.sendStatus(204);
  });

  // Poster le calendrier de l'équipe dans son groupe.
  router.post('/teams/:teamId/share-calendar', requireMember, async (req, res) => {
    await throttle(req.user);
    await transaction(pool, async db => {
      const team = await teamAccess(db, req.user, req.params.teamId, { staff: true, lock: true });
      await shareTeamMessage(db, team.id, req.user.id, { kind: 'CALENDAR', eventId: null, body: team.name });
    });
    res.sendStatus(201);
  });

  return router;
};
