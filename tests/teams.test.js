const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setupTeam } = require('./teams-helper');

test('invitation directe ou lien avec approbation, droits du staff et révocation', async t => {
  const { teamId, request, player, manager, coach, outsider, account } = await setupTeam(t);
  const path = '/teams/' + teamId;
  const invite = (who, body) => request(who, 'POST', path + '/invitations', body);
  const direct = { email: outsider.email, role: 'COACH' };
  assert.equal((await invite(coach, direct)).status, 403);
  assert.equal((await invite(player, { role: 'PLAYER', link: true })).status, 403);
  assert.equal((await invite(manager, direct)).status, 202);
  const { invitations } = await (await request(outsider, 'GET', '/my/teams')).json();
  const answer = '/team-invitations/' + invitations[0].id + '/answer';
  assert.equal((await request(player, 'POST', answer, { decision: 'ACCEPT' })).status, 404);
  assert.equal((await request(outsider, 'POST', answer, { decision: 'ACCEPT' })).status, 204);
  assert.equal((await request(outsider, 'POST', answer, { decision: 'ACCEPT' })).status, 404);
  const { token } = await (await invite(coach, { role: 'PLAYER', link: true })).json();
  const newPlayer = await account('Elise');
  const preview = await (await request(newPlayer, 'POST', '/team-invitations/preview', { token })).json();
  assert.deepEqual(preview, { name: 'A', club_name: 'Club', sport_code: 'FOOTBALL' });
  assert.deepEqual((await (await request(coach, 'GET', path)).json()).requests, []);
  assert.equal((await request(newPlayer, 'POST', '/team-requests', { token })).status, 202);
  assert.equal((await request(newPlayer, 'GET', path)).status, 404);
  const { requests, links } = await (await request(coach, 'GET', path)).json();
  assert.equal(requests.length, 1);
  const decision = path + '/requests/' + links[0].id + '/' + newPlayer.id;
  assert.equal((await request(player, 'POST', decision, { decision: 'ACCEPT' })).status, 403);
  assert.equal((await request(coach, 'POST', decision, { decision: 'ACCEPT' })).status, 204);
  assert.equal((await request(newPlayer, 'GET', path)).status, 200);
  assert.equal((await request(coach, 'DELETE', path + '/invitations/' + links[0].id)).status, 204);
  assert.equal((await request(newPlayer, 'POST', '/team-invitations/preview', { token })).status, 404);
  assert.equal((await request(await account('Jean'), 'POST', '/team-requests', { token })).status, 404);
});

test('un groupe privé reste lié à son équipe, au mandat et à la période de présence', async t => {
  const { teamId, request, db, manager, coach, player, outsider } = await setupTeam(t);
  const path = '/teams/' + teamId;
  assert.equal((await request(null, 'GET', path)).status, 401);
  assert.equal((await request(outsider, 'GET', path)).status, 404);
  for (const [actor, role] of [[manager, 'MANAGER'], [coach, 'COACH'], [player, 'PLAYER']]) {
    const data = await (await request(actor, 'GET', path)).json();
    assert.equal(data.team.role, role);
    assert.equal(data.members.length, 2);
    assert.doesNotMatch(JSON.stringify(data), /@|password|phone/);
  }
  const chat = path + '/messages';
  assert.equal((await request(coach, 'POST', chat, { body: 'Bonjour' })).status, 201);
  const unread = async actor => (await (await request(actor, 'GET', '/my/teams')).json()).teams[0].unread;
  assert.equal(await unread(coach), 0);
  assert.equal(await unread(player), 1);
  assert.equal((await request(outsider, 'GET', chat)).status, 404);
  assert.equal((await (await request(player, 'GET', chat)).json()).messages.length, 1);
  assert.equal((await request(coach, 'DELETE', path + '/members/' + player.membership_id)).status, 204);
  assert.equal((await request(player, 'GET', chat)).status, 404);
  assert.equal((await request(player, 'POST', chat, { body: 'Retour' })).status, 404);
  await db.query(`INSERT INTO mercasport_v2.team_memberships (team_id,account_id,sport_code,role)
    VALUES ($1,$2,'FOOTBALL','PLAYER')`, [teamId, player.id]);
  const [previous] = (await (await request(coach, 'GET', chat)).json()).messages;
  assert.deepEqual((await (await request(player, 'GET', chat)).json()).messages, []);
  assert.equal(await unread(player), 0);
  assert.equal((await request(player, 'POST', chat, { body: 'Test', reply_to: previous.id })).status, 400);
  assert.equal((await request(coach, 'POST', chat, { body: 'Bienvenue', reply_to: previous.id })).status, 201);
  const [welcome] = (await (await request(player, 'GET', chat)).json()).messages;
  assert.equal(welcome.body, 'Bienvenue');
  assert.equal(welcome.reply_to, undefined);
  const data = await (await request(player, 'GET', '/my/data')).json();
  assert.deepEqual(data.group_messages, []);
  assert.equal(data.team_memberships.length, 2);
  await db.query('UPDATE mercasport_v2.club_memberships SET revoked_at=now()');
  assert.equal((await request(coach, 'GET', chat)).status, 404);
  assert.equal((await request(manager, 'GET', path)).status, 404);
});
