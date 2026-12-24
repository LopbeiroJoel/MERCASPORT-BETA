// Une base éphémère, les migrations du site et de vraies sessions HTTP.
const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { createApp } = require('../backend/app');
const { createSession } = require('../backend/auth');
const { installSite } = require('../scripts/site-database');

let db, server, base, sequence = 0;
const one = async (sql, params) => (await db.query(sql, params)).rows[0];

before(async () => {
  db = new PGlite();
  await installSite(db);
  const app = createApp(db, { sendMail: async () => {} });
  server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  base = 'http://127.0.0.1:' + server.address().port;
});

after(async () => {
  server?.closeAllConnections();
  server?.close();
  await db?.close();
});

async function account(role) {
  const { id } = await one(`
    INSERT INTO users (role, email, password_hash, email_verified_at, email_alerts)
    VALUES ($1, $2, 'test', now(), false) RETURNING id`, [role, `m${++sequence}@example.org`]);
  const { token } = await createSession(db, id, 'fr');
  return { id, cookie: 'mercasport_session=' + token };
}

async function pair(status = 'accepted') {
  const player = await account('player');
  const club = await account('club');
  const person = await one(`INSERT INTO players (user_id, first_name, last_name, city, phone)
    VALUES ($1, 'Lou', 'Martin', 'Colmar', '0612345678') RETURNING id`, [player.id]);
  const owner = await one(`INSERT INTO clubs (user_id, name, city, status)
    VALUES ($1, $2, 'Colmar', 'approved') RETURNING id`, [club.id, 'Club ' + club.id]);
  const ad = await one(`INSERT INTO ads (club_id, sport_code, position_code, division, title, description)
    VALUES ($1, 'football', 'BU', 'R1', 'Buteur', 'Recrutement') RETURNING id`, [owner.id]);
  const { id } = await one(`INSERT INTO applications (ad_id, player_id, status, message)
    VALUES ($1, $2, $3, 'Ma candidature initiale') RETURNING id`, [ad.id, person.id, status]);
  return { id, player, club, clubId: owner.id, adId: ad.id };
}

async function request(id, actor, { body, query = '', status = body ? 201 : 200 } = {}) {
  const response = await fetch(`${base}/applications/${id}/messages${query}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(actor && { Cookie: actor.cookie }) },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  assert.equal(response.status, status, JSON.stringify(data));
  if (status >= 400) assert.equal(data.messages, undefined);
  return data;
}

async function denied(id, actor, status = 404) {
  await request(id, actor, { status });
  await request(id, actor, { status, body: { body: 'Essai' } });
}

test('boîte privée, renvoi réseau, réponses cloisonnées, lectures et blocage', async () => {
  const { id, player, club } = await pair();
  const other = await pair();
  const foreign = await request(other.id, other.player, { body: { body: 'Autre conversation' } });
  const url = '/applications/' + id + '/messages';
  const call = (actor, method, path, body) => fetch(base + path, {
    method, headers: { Cookie: actor.cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const inbox = async actor => (await (await call(actor, 'GET', '/my/conversations')).json()).conversations;
  const body = { body: 'Bien reçu', client_id: require('node:crypto').randomUUID() };
  const first = await request(id, player, { body });
  assert.deepEqual(await request(id, player, { body }), first);
  assert.equal((await inbox(club))[0].unread, 1);
  assert.doesNotMatch(JSON.stringify(await inbox(club)), /@|phone|mot de passe/);
  await request(id, club, { status: 400, body: { body: 'Erreur', reply_to: foreign.id } });
  const reply = await request(id, club, { body: { body: 'Merci', reply_to: first.id } });
  assert.equal(reply.reply_to, first.id);
  assert.equal((await call(club, 'POST', url + '/read', { id: first.id })).status, 204);
  assert.equal((await inbox(club))[0].unread, 0);
  assert.equal((await call(player, 'PUT', url + '/block', { blocked: true })).status, 204);
  const second = await one(`WITH other_ad AS (
      INSERT INTO ads(club_id,sport_code,position_code,division,title,description)
      SELECT id,'football','BU','R1','Renfort','Essai' FROM clubs WHERE user_id=$1 RETURNING id
    ) INSERT INTO applications(ad_id,player_id,status,message)
      SELECT other_ad.id,p.id,'accepted','Bonjour' FROM other_ad,players p WHERE p.user_id=$2 RETURNING id`, [club.id,player.id]);
  await request(second.id, club, { body: { body: 'Autre candidature' }, status: 403 });
  await request(id, club, { body: { body: 'Envoi interdit' }, status: 403 });
  assert.equal((await request(id, player)).blocked_by_me, true);
  assert.equal((await call(player, 'PUT', url + '/block', { blocked: false })).status, 204);
  assert.equal((await request(id, club)).messages.length, 2);
});

test('seuls le candidat et son club ont accès après acceptation, y compris au premier envoi', async () => {
  const { id, player, club, adId } = await pair('pending');
  const others = await pair();
  await denied(id, null, 401);
  await denied(id, player);
  await denied(id, club);
  await db.query("UPDATE applications SET status='accepted' WHERE id=$1", [id]);
  await denied(id, others.player);
  await denied(id, others.club);
  await denied(id, await account('admin'));
  assert.deepEqual(await request(id, player), { messages: [], has_more: false });
  assert.equal(await one('SELECT 1 FROM mercasport_v2.conversations WHERE site_application_id=$1', [id]), undefined);

  const sent = await Promise.all([
    request(id, club, { body: { body: '  Un essai mardi ?  ', sender_account_id: player.id } }),
    request(id, player, { body: { body: 'Disponible mardi.' } }),
  ]);
  assert.equal(sent[0].body, 'Un essai mardi ?');
  const read = await request(id, player);
  assert.equal(read.messages.length, 2);
  assert.deepEqual(read.messages.find(m => m.id === sent[0].id), { ...sent[0], mine: false });
  assert.deepEqual(read.messages.find(m => m.id === sent[1].id), sent[1]);
  assert.deepEqual(Object.keys(sent[0]).sort(), ['body', 'created_at', 'id', 'mine']);
  const received = await request(id, club);
  assert.deepEqual(received.messages, read.messages.map(m => ({ ...m, mine: !m.mine })));
  assert.equal((await one('SELECT message FROM applications WHERE id=$1', [id])).message, 'Ma candidature initiale');
  // Les coordonnées privées restent dans le compte et l'export ne contient
  // que les messages dont la personne connectée est l'auteur.
  const get = async (actor, path) => {
    const response = await fetch(base + path, { headers: { Cookie: actor.cookie } });
    assert.equal(response.status, 200);
    return response.json();
  };
  const [submitted] = await get(player, '/my/applications');
  const [applicant] = await get(club, `/ads/${adId}/applications`);
  assert.equal('club_email' in submitted, false);
  assert.equal('email' in applicant || 'phone' in applicant, false);
  for (const [actor, own] of [[club, sent[0]], [player, sent[1]]]) {
    const data = await get(actor, '/my/data');
    assert.deepEqual(data.messages, [{ application_id: id, body: own.body, created_at: own.created_at }]);
  }
  assert.deepEqual((await request(others.id, others.player)).messages, []);
  await denied(id, others.player);
  await denied(id, others.club);
});

test('chaque lecture et chaque envoi revérifient statut, blocage et retrait administratif', async () => {
  const { id, player, club, clubId, adId } = await pair();
  await request(id, player, { body: { body: 'Merci !' } });
  for (const status of ['rejected', 'pending']) {
    await db.query('UPDATE applications SET status=$2 WHERE id=$1', [id, status]);
    await denied(id, player);
    await denied(id, club);
  }
  await db.query("UPDATE applications SET status='accepted' WHERE id=$1", [id]);
  for (const [blocked, other] of [[club, player], [player, club]]) {
    await db.query('UPDATE users SET is_blocked=true WHERE id=$1', [blocked.id]);
    await denied(id, blocked, 401);
    await denied(id, other);
    await db.query('UPDATE users SET is_blocked=false WHERE id=$1', [blocked.id]);
  }
  await db.query("UPDATE clubs SET status='pending' WHERE id=$1", [clubId]);
  await denied(id, player);
  await denied(id, club);
  await db.query("UPDATE clubs SET status='approved' WHERE id=$1", [clubId]);
  await db.query('UPDATE ads SET is_open=false WHERE id=$1', [adId]);
  assert.equal((await request(id, club)).messages.length, 1);
  await db.query('UPDATE ads SET closed_by_admin=true WHERE id=$1', [adId]);
  await denied(id, player);
  await denied(id, club);
});

test('un mandat révoqué ou une vérification expirée coupe aussi l’accès du joueur', async () => {
  const { id, player, club, clubId } = await pair();
  const admin = await account('admin');
  await db.query('INSERT INTO mercasport_v2.verification_reviewers(account_id) VALUES ($1)', [admin.id]);
  await db.query(`INSERT INTO mercasport_v2.club_memberships (club_id, account_id, approved_at)
    VALUES ($1, $2, now())`, [clubId, club.id]);
  await db.query(`INSERT INTO mercasport_v2.teams (club_id, sport_code, name)
    VALUES ($1, 'FOOTBALL', 'Seniors')`, [clubId]);
  const proof = await one(`SELECT mercasport_v2.submit_club_verification(
    $1, 'FOOTBALL', $2, 'AFFILIATION', 'FFF', 'TEST123') AS id`, [clubId, club.id]);
  await denied(id, player);
  await db.query(`SELECT mercasport_v2.review_club_verification($1, $2, 'APPROVED', 'Validé')`, [proof.id, admin.id]);
  await request(id, player, { body: { body: 'Bonjour' } });
  await db.query("UPDATE ads SET sport_code='basket', position_code='PV', division='N2' WHERE club_id=$1", [clubId]);
  await denied(id, club);
  await denied(id, player);
  await db.query("UPDATE ads SET sport_code='football', position_code='BU', division='R1' WHERE club_id=$1", [clubId]);
  await db.query('UPDATE mercasport_v2.club_memberships SET revoked_at=now() WHERE club_id=$1', [clubId]);
  await denied(id, club);
  await denied(id, player);
  await db.query('UPDATE mercasport_v2.club_memberships SET revoked_at=NULL WHERE club_id=$1', [clubId]);
  await db.query("UPDATE mercasport_v2.club_verifications SET valid_until=now() - interval '1 day' WHERE id=$1", [proof.id]);
  await denied(id, club);
  await denied(id, player);
});

test('un même numéro de candidature V2 et un changement de représentant ne donnent aucun accès', async () => {
  const { id, player, club, clubId } = await pair();
  const author = await account('player');
  await db.query(`INSERT INTO mercasport_v2.player_profiles (account_id, sport_code, preferred_position_code)
    VALUES ($1, 'FOOTBALL', 'FORWARD'), ($2, 'FOOTBALL', 'FORWARD')`, [author.id, player.id]);
  const ad = await one(`INSERT INTO mercasport_v2.ads (publisher_kind, sport_code, author_account_id, title, area_code)
    VALUES ('PLAYER', 'FOOTBALL', $1, 'Autre annonce', '68') RETURNING id`, [author.id]);
  await db.query(`INSERT INTO mercasport_v2.applications (id, ad_id, applicant_account_id, sport_code)
    VALUES ($1, $2, $3, 'FOOTBALL')`, [id, ad.id, player.id]);
  const thread = await one('INSERT INTO mercasport_v2.conversations (application_id) VALUES ($1) RETURNING id', [id]);
  await db.query(`INSERT INTO mercasport_v2.conversation_participants (conversation_id, account_id)
    VALUES ($1, $2), ($1, $3)`, [thread.id, player.id, club.id]);
  await db.query(`INSERT INTO mercasport_v2.messages (conversation_id, sender_account_id, body)
    VALUES ($1, $2, 'Autre échange')`, [thread.id, player.id]);
  assert.deepEqual((await request(id, club)).messages, []);
  await request(id, player, { body: { body: 'Bonjour' } });
  assert.deepEqual((await request(id, club)).messages.map(m => m.body), ['Bonjour']);
  const replacement = await account('club');
  await db.query('UPDATE clubs SET user_id=$1 WHERE id=$2', [replacement.id, clubId]);
  await denied(id, replacement);
  await denied(id, player);
  await denied(id, club, 403);
});

test('validation et lecture paginée des messages dans leur ordre d’envoi', async () => {
  const { id, player, club } = await pair();
  for (const body of [' ', 'x'.repeat(2001), 'a\0b', 42]) await request(id, player, { body: { body }, status: 400 });
  for (const query of ['?before=0', '?after=9223372036854775808', '?before=1&after=3']) {
    await request(id, player, { query, status: 400 });
  }
  const first = await request(id, player, { body: { body: 'Début' } });
  await db.query(`INSERT INTO mercasport_v2.messages (conversation_id, sender_account_id, body)
    SELECT c.id, $2, i::text FROM mercasport_v2.conversations c CROSS JOIN generate_series(1,51) i
    WHERE c.site_application_id=$1`, [id, club.id]);
  const latest = await request(id, player);
  assert.equal(latest.messages.length, 50);
  assert.equal(latest.has_more, true);
  assert.equal(latest.messages[0].body, '2');
  const previous = await request(id, player, { query: '?before=' + latest.messages[0].id });
  assert.deepEqual(previous.messages.map(m => m.body), ['Début', '1']);
  assert.equal(previous.has_more, false);
  const next = await request(id, player, { query: '?after=' + first.id });
  assert.equal(next.messages.at(-1).body, '50');
  assert.equal(next.has_more, true);
  assert.deepEqual((await request(id, player, { query: '?after=' + latest.messages.at(-1).id })).messages, []);
});

test('la suppression de chaque compte efface le fil de la candidature et ses messages', async () => {
  for (const role of ['player', 'club']) {
    const people = await pair();
    await request(people.id, people.player, { body: { body: 'Premier message' } });
    await request(people.id, people.club, { body: { body: 'Réponse' } });
    const thread = await one('SELECT id FROM mercasport_v2.conversations WHERE site_application_id=$1', [people.id]);
    await db.query('DELETE FROM users WHERE id=$1', [people[role].id]);
    assert.equal(await one('SELECT 1 FROM mercasport_v2.conversations WHERE id=$1', [thread.id]), undefined);
    assert.equal(await one('SELECT 1 FROM mercasport_v2.messages WHERE conversation_id=$1', [thread.id]), undefined);
  }
});
