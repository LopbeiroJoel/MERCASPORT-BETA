// Même application et mêmes migrations que le site, avec une base en mémoire
// et une boîte de réception locale. Aucun e-mail ne quitte le processus.
const { test, before, after } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { createApp } = require('../backend/app');
const { installSite } = require('../scripts/site-database');

const mail = new Map();
let db, server, base;

before(async () => {
  db = new PGlite();
  // tests/api.test.js part d'une base vide. Ici on met à niveau une base déjà peuplée.
  for (const migration of ['001_schema', '002_catalog', '003_email', '004_clubs', '005_handball']) {
    await db.exec(readFileSync(path.join(__dirname, '../database/v2', migration + '.sql'), 'utf8'));
  }
  await db.exec(`WITH original AS (
    INSERT INTO mercasport_v2.accounts(email, email_verified_at) VALUES ('avant@example.fr', now()) RETURNING id
  ) INSERT INTO mercasport_v2.player_profiles(account_id, sport_code, preferred_position_code)
      SELECT id, 'FOOTBALL', 'FORWARD' FROM original`);
  await installSite(db, { existingV2: true });
  const app = createApp(db, { sendMail: async message => mail.set(message.to, message.text) });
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

async function request(method, path, { cookie, body, status = 200 } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  assert.equal(response.status, status, method + ' ' + path + ' ' + JSON.stringify(data));
  return { data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

const password = 'un-mot-de-passe-de-test';
async function account(email, role = 'player') {
  await request('POST', '/auth/register', { body: { email }, status: 202 });
  const token = mail.get(email)?.match(/#([a-f0-9]{64})/)?.[1];
  assert.ok(token);
  await request('POST', '/auth/registration/check', { body: { token } });
  const { cookie } = await request('POST', '/auth/registration/finish', {
    body: { token, role, password }, status: 201,
  });
  assert.ok(cookie);
  return {
    get: async (query = '', status) => (await request('GET', '/onboarding' + query, { cookie, status })).data,
    save: async (body, status) => (await request('PUT', '/onboarding', { cookie, body, status })).data,
    remove: () => request('DELETE', '/account', { cookie, body: { password } }),
  };
}

test('la migration conserve une fiche V2 existante sans lui attribuer un accès au site', async () => {
  const { rows } = await db.query(`SELECT p.preferred_position_code, a.role, a.password_hash
    FROM mercasport_v2.accounts a JOIN mercasport_v2.player_profiles p ON p.account_id=a.id
    WHERE a.email='avant@example.fr'`);
  assert.deepEqual(rows, [{ preferred_position_code: 'FORWARD', role: null, password_hash: null }]);
  await request('POST', '/auth/register', { body: { email: 'avant@example.fr' }, status: 202 });
  assert.equal(mail.has('avant@example.fr'), false);
});

const player = {
  first_name: 'Alex', last_name: 'Martin', city: 'Colmar', adult: true,
  sport_code: 'football', position_code: 'BU', secondary_position: 'AG', foot: 'Droit',
  height_cm: 181, bio: 'Disponible en semaine.', division: 'R1', availability: 'now', radius_km: 0,
  seasons: [
    { year: 2025, club: 'FC Nord', division: 'R2', stats: { matches: 18, goals: 9, assists: 0 } },
    { year: 2025, club: 'FC Centre', division: null, stats: { matches: 4, goals: null } },
  ],
};

test('un compte garde quatre CV distincts, y compris deux clubs la même saison', async () => {
  const alex = await account('alex@example.fr');
  assert.deepEqual(await alex.get(), { role: 'player', profile: null, sports: [] });
  const { profile } = await alex.save(player);
  assert.equal(profile.adult, true);
  assert.equal(profile.secondary_position, 'AG');
  assert.equal(profile.radius_km, 0);
  assert.equal(profile.seasons[0].stats.assists, 0);
  assert.deepEqual(profile.seasons[1].stats, { matches: 4 });
  for (const [sport_code, position_code, stats] of [
    ['basket', 'PV', { points: 11, assists: 7 }],
    ['volley', 'LI', { sets: 3, receptions: 8, digs: 2 }],
    ['handball', 'GB', { saves: 21, shots_faced: 30 }],
  ]) {
    const cv = {
      ...player, sport_code, position_code, foot: null, hand: 'Droite', secondary_position: '', division: 'N2',
      seasons: [{ year: 2024, club: 'Club du Sud', stats }],
    };
    const saved = await alex.save(cv);
    assert.equal(saved.profile.position_code, position_code);
    assert.deepEqual(saved.profile.seasons[0].stats, stats);
  }
  const latest = await alex.get();
  assert.equal(latest.profile.sport_code, 'handball');
  assert.deepEqual(latest.sports, ['basket', 'football', 'handball', 'volley']);
  assert.deepEqual((await alex.get('?sport=football')).profile, profile);
  const updated = await alex.save({ ...profile, position_code: 'GB', seasons: [
    { year: 2025, club: 'FC Centre', stats: { saves: 12, goals_against: 0 } },
  ] });
  assert.equal(updated.profile.seasons.length, 1);
  assert.equal(updated.profile.seasons[0].stats.saves, 12);
  assert.deepEqual((await alex.get('?sport=handball')).profile, latest.profile);
  const beginner = await account('debutant@example.fr');
  assert.equal((await beginner.get('?sport=football')).profile, null);
  const result = await beginner.save({ ...player, seasons: [], position_code: 'GB' });
  assert.deepEqual(result.profile.seasons, []);
  const { rows: [alexAccount] } = await db.query("SELECT id FROM users WHERE email = 'alex@example.fr'");
  await alex.remove();
  await alex.get('', 401);
  const remaining = await db.query('SELECT 1 FROM mercasport_v2.player_seasons WHERE account_id = $1', [alexAccount.id]);
  assert.deepEqual(remaining.rows, []);
  assert.equal((await beginner.get()).profile.position_code, 'GB');
});

test('les validations et une erreur SQL préservent le CV déjà enregistré', async () => {
  await request('GET', '/onboarding', { status: 401 });
  const member = await account('parcours@example.fr');
  const initial = await member.save(player);
  await member.get('?sport=autre', 400);
  for (const change of [
    { adult: false }, { user_id: 1 }, { position_code: 'LI' }, { secondary_position: 'BU' },
    { hand: 'Droite' }, { position_code: 'GB' }, { radius_km: -1 }, { height_cm: 173.5 },
    { seasons: [{ year: 2025, club: 'A', stats: { goals: -1 } }] },
    { seasons: [{ year: 2025, club: 'A', stats: { matches: 0, goals: 2 } }] },
    { seasons: [{ year: 2025, club: 'A', stats: { saves: 2 } }] },
  ]) {
    await member.save({ ...player, ...change }, 400);
  }
  // Le doublon est détecté après l'écriture du profil et le remplacement des saisons.
  const duplicate = { ...player.seasons[0], club: '  fc   NORD ' };
  await member.save({ ...player, city: 'Autre ville', seasons: [player.seasons[0], duplicate] }, 400);
  assert.deepEqual(await member.get(), initial);
});

test('le club, son équipe et le mandat en attente sont créés ensemble, sans exposer la preuve', async () => {
  const club = {
    name: 'AS des Dunes', city: 'Nantes', contact_name: 'Alex Martin', contact_role: 'Président',
    website: 'www.club.fr', sport_code: 'basket', team_name: 'Seniors A', division: 'R2',
    credential_kind: 'AFFILIATION', credential_number: 'FA-01921',
  };
  const manager = await account('dunes@example.fr', 'club');
  await manager.save({ ...club, credential_number: '---' }, 400);
  await manager.save({ ...club, status: 'approved' }, 400);
  assert.equal((await manager.get()).profile, null);
  const saved = await manager.save(club);
  assert.equal(saved.profile.team_name, club.team_name);
  assert.equal(saved.profile.division, 'R2');
  assert.deepEqual(await manager.get(), saved);
  assert.doesNotMatch(JSON.stringify(saved), /01921|credential/);
  await manager.save({ ...club, name: 'Autre nom' }, 409);
  const other = await account('autre@example.fr', 'club');
  await other.save({ ...club, name: '  as DES    dunes ' }, 409);
  assert.equal((await other.get()).profile, null);
  const { rows } = await db.query(`
    SELECT c.status AS club, t.sport_code AS sport, m.approved_at, v.status AS verification,
           p.credential_number
    FROM mercasport_v2.clubs c
    JOIN mercasport_v2.teams t ON t.club_id = c.id
    JOIN mercasport_v2.club_memberships m ON m.club_id = c.id AND m.account_id = c.user_id
    JOIN mercasport_v2.club_verifications v ON v.club_id = c.id AND v.applicant_account_id = m.account_id
    JOIN mercasport_v2.verification_credentials p ON p.id = v.credential_id
  `);
  assert.deepEqual(rows, [{
    club: 'pending', sport: 'BASKET', approved_at: null, verification: 'PENDING', credential_number: 'FA01921',
  }]);
});
