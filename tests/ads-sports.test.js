// Une seule base temporaire pour les deux sports du même club.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { createApp } = require('../backend/app');
const { createSession } = require('../backend/auth');
const { installSite } = require('../scripts/site-database');

test('annonces multisports : dossiers, quota par sport et échéance indépendante du retrait', async t => {
  const db = new PGlite();
  let server;
  t.after(async () => {
    server?.closeAllConnections();
    server?.close();
    await db.close();
  });
  await installSite(db);
  // Deux équipes de football ne doivent ni doubler les résultats ni doubler le quota.
  await db.exec(`
    INSERT INTO users (role, email, password_hash, email_verified_at, email_alerts) VALUES
      ('admin', 'admin@example.org', 'test', now(), false),
      ('club', 'club@example.org', 'test', now(), false);
    INSERT INTO mercasport_v2.verification_reviewers (account_id) SELECT id FROM users WHERE role='admin';
    INSERT INTO mercasport_v2.clubs (id, user_id, name, city, website)
      SELECT 4294967297, id, 'Omnisports', 'Colmar', 'https://club.example/' FROM users WHERE role='club';
    INSERT INTO mercasport_v2.club_memberships (club_id, account_id) SELECT id, user_id FROM clubs;
    INSERT INTO mercasport_v2.teams (club_id, sport_code, name) VALUES
      (4294967297, 'FOOTBALL', 'A'), (4294967297, 'FOOTBALL', 'B'), (4294967297, 'BASKET', 'A');
    SELECT mercasport_v2.submit_club_verification(id, 'FOOTBALL', user_id, 'AFFILIATION', 'FFF', '123') FROM clubs;
    SELECT mercasport_v2.submit_club_verification(id, 'BASKET', user_id, 'AFFILIATION', 'FFBB', '456') FROM clubs;
    INSERT INTO ads (club_id, sport_code, position_code, division, title, description)
      SELECT 4294967297, 'football', 'BU', 'R2', 'Buteur', 'Recrutement' FROM generate_series(1, 20);
  `);
  const cookies = {};
  for (const { id, role } of (await db.query('SELECT id, role FROM users')).rows) {
    cookies[role] = 'mercasport_session=' + (await createSession(db, id, 'fr')).token;
  }
  const app = createApp(db, { sendMail: async () => {} });
  server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  async function call(method, path, body, status = 200) {
    const role = path.startsWith('/admin/') ? 'admin' : 'club';
    const response = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method, headers: { Cookie: cookies[role], 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  }
  // Le formulaire doit proposer les deux sports, sans répéter celui des deux équipes de football.
  const sports = async () => (await call('GET', '/auth/me')).profile.ad_sports;
  assert.deepEqual(await sports(), ['basket', 'football']);
  const pending = await call('GET', '/admin/clubs?status=pending');
  assert.equal(pending.length, 2);
  const approve = (sport, expected) => call('PATCH', '/admin/clubs/4294967297', {
    name: 'Omnisports', website: 'https://club.example/', status: 'approved',
    verification_id: pending.find(item => item.sport_code === sport)?.verification_id,
  }, expected);
  const total = async () => (await call('GET', '/ads')).total;
  const ad = { title: 'Poste libre', description: 'Un entraînement le mardi et un match le dimanche.', division: 'R2', team_kind: 'men' };
  // Même masquées en attente de vérification, les 20 annonces de football comptent.
  assert.equal(await total(), 0);
  await call('POST', '/ads', { ...ad, sport_code: 'football', position_code: 'BU' }, 409);
  await call('POST', '/ads', { ...ad, sport_code: 'basket', position_code: 'PV' }, 201);
  await approve(null, 409);
  await approve('football');
  assert.equal(await total(), 20);
  await approve('basket');
  assert.equal(await total(), 21);

  const { id } = (await call('GET', '/ads?sport=football')).ads[0];
  const moderate = (is_open, expected) => call('PATCH', '/admin/ads/' + id, { is_open, reason: 'Essai de retrait.' }, expected);
  const change = is_open => call('PATCH', '/ads/' + id, { is_open });
  const expiry = async () => (await db.query('SELECT open_until FROM ads WHERE id=$1', [id])).rows[0].open_until;
  await moderate(false);
  const replacement = await call('POST', '/ads', { ...ad, sport_code: 'football', position_code: 'BU' }, 201);
  await moderate(true, 409);
  await call('PATCH', '/ads/' + replacement.id, { is_open: false });
  await db.query("UPDATE ads SET open_until=now() - interval '1 minute' WHERE id=$1", [id]);
  const expiredAt = await expiry();
  const restored = await moderate(true);
  assert.deepEqual([restored.is_open, restored.is_expired, restored.closed_by_admin], [false, true, false]);
  assert.deepEqual(await expiry(), expiredAt);
  assert.equal(await total(), 20);
  await change(true);
  const renewed = await expiry();
  assert.ok(Math.abs((renewed - Date.now()) / 86400000 - 60) < 0.01);
  assert.equal(await total(), 21);
  // Un deuxième clic et la levée d'une sanction ne prolongent jamais une annonce.
  await change(true);
  assert.deepEqual(await expiry(), renewed);
  await change(false);
  await moderate(false);
  const closed = await moderate(true);
  assert.deepEqual([closed.is_open, closed.is_expired, closed.closed_by_admin], [false, false, false]);
  assert.deepEqual(await expiry(), renewed);
  await db.query('UPDATE mercasport_v2.club_memberships SET revoked_at=now() WHERE club_id=4294967297');
  assert.deepEqual(await sports(), []);
  await call('POST', '/ads', { ...ad, sport_code: 'basket', position_code: 'PV' }, 403);
  await call('PUT', '/ads/' + id, { ...ad, position_code: 'GB' }, 403);
});
