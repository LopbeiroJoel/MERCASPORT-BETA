// Même application et mêmes migrations que le site, avec une base en mémoire
// et une boîte de réception locale. Aucun e-mail ne quitte le processus.
const { test, before, after } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { createApp } = require('../backend/app');
const { createAdmin } = require('../scripts/create-admin');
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
  for (const migration of ['v2/006_registration', 'schema', 'v2/007_sport_cv']) {
    await db.exec(readFileSync(path.join(__dirname, '../database', migration + '.sql'), 'utf8'));
  }
  await db.exec(`UPDATE mercasport_v2.player_profiles SET secondary_position_code = 'LEFT_WINGER'
    WHERE account_id = (SELECT id FROM mercasport_v2.accounts WHERE email = 'avant@example.fr')`);
  await installSite(db, { after007: true });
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

const password = 'Un-Mot-De-Passe-2026!';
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
    cookie,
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
  const { rows: migrated } = await db.query(`SELECT cv.secondary_position, cv.additional_positions,
      cv.available_days, cv.motivations, cv.honours
    FROM sports_cv cv JOIN mercasport_v2.accounts a ON a.id = cv.account_id
    WHERE a.email = 'avant@example.fr'`);
  assert.deepEqual(migrated, [{
    secondary_position: 'AG', additional_positions: ['AG'], available_days: [], motivations: [], honours: [],
  }]);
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
  const { profile } = await alex.save({ ...player, honours: [{ title: 'Champion régional' }] });
  assert.equal(profile.adult, true);
  assert.equal(profile.secondary_position, 'AG');
  assert.deepEqual(profile.additional_positions, ['AG']);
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
    assert.deepEqual(saved.profile.additional_positions, []);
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
  const positions = await db.query('SELECT 1 FROM mercasport_v2.player_additional_positions WHERE account_id = $1', [alexAccount.id]);
  assert.deepEqual(positions.rows, []);
  const honours = await db.query('SELECT 1 FROM mercasport_v2.player_honours WHERE account_id = $1', [alexAccount.id]);
  assert.deepEqual(honours.rows, []);
  assert.equal((await beginner.get()).profile.position_code, 'GB');
});

test('tous les postes du sport restent dans l’ordre choisi à la réouverture et dans l’export', async () => {
  const member = await account('polyvalence@example.fr');
  const { data: sports } = await request('GET', '/sports', { cookie: member.cookie });
  const expected = new Map();
  for (const sport of sports) {
    // Ordre volontairement différent de celui du catalogue.
    const [main, ...others] = sport.positions.map(item => item.code).reverse();
    const { profile } = await member.save({
      ...player, sport_code: sport.code, position_code: main, additional_positions: others,
      foot: null, division: null, seasons: [],
    });
    assert.equal(profile.position_code, main);
    assert.equal(profile.secondary_position, others[0]);
    assert.deepEqual(profile.additional_positions, others);
    expected.set(sport.code, profile);
  }
  assert.equal(expected.size, 4);
  assert.ok(expected.get('football').additional_positions.length > 2);
  for (const [sport, profile] of expected) {
    assert.deepEqual((await member.get('?sport=' + sport)).profile, profile);
  }
  const { data } = await request('GET', '/my/data', { cookie: member.cookie });
  assert.equal(data.sport_profiles.length, expected.size);
  for (const cv of data.sport_profiles) assert.deepEqual(cv, expected.get(cv.sport_code));
});

test('une nouvelle liste remplace les postes, un ancien formulaire préserve les suivants', async () => {
  const member = await account('remplacement@example.fr');
  const first = await member.save({ ...player, additional_positions: ['AD', 'MOC', 'DC', 'GB'] });
  assert.equal(first.profile.secondary_position, 'AD');
  const legacy = await member.save({ ...player, secondary_position: 'AG' });
  assert.deepEqual(legacy.profile.additional_positions, ['AG', 'MOC', 'DC', 'GB']);
  const next = await member.save({ ...legacy.profile, position_code: 'AG', additional_positions: ['DC', 'BU'] });
  assert.deepEqual(next.profile.additional_positions, ['DC', 'BU']);
  assert.equal(next.profile.secondary_position, 'DC');
  const cleared = await member.save({ ...next.profile, additional_positions: [] });
  assert.deepEqual(cleared.profile.additional_positions, []);
  assert.equal(cleared.profile.secondary_position, null);
  assert.deepEqual(await member.get(), cleared);
});

const project = {
  available_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
  motivations: ['find_club', 'promotion', 'playing_time', 'return', 'competition', 'fun', 'trials', 'new_position'],
  honours: [
    { title: 'Vainqueur de la coupe', year: 2023, club: 'FC Centre' },
    { title: 'Montée en R1', year: 2025, club: 'FC Nord' },
  ],
};

test('le projet et le palmarès sont facultatifs par sport, même sans saison, et figurent dans l’export', async () => {
  const member = await account('projet@example.fr');
  const football = { ...player, seasons: [] };
  const { profile: initial } = await member.save(football);
  const { profile: complete } = await member.save({ ...football, ...project });
  assert.deepEqual(complete, { ...initial, ...project });
  const { profile: volley } = await member.save({
    ...football, sport_code: 'volley', position_code: 'LI', secondary_position: null, foot: null,
    division: null, available_days: ['wed'], motivations: ['fun'], honours: [{ title: '  Meilleur libéro  ' }],
  });
  assert.deepEqual(volley.available_days, ['wed']);
  assert.deepEqual(volley.motivations, ['fun']);
  assert.deepEqual(volley.honours, [{ title: 'Meilleur libéro', year: null, club: null }]);
  assert.deepEqual((await member.get('?sport=football')).profile, complete);
  const { data } = await request('GET', '/my/data', { cookie: member.cookie });
  assert.deepEqual(data.sport_profiles.find(cv => cv.sport_code === 'football'), complete);
  assert.deepEqual(data.sport_profiles.find(cv => cv.sport_code === 'volley'), volley);

  // Une ancienne version du formulaire omet les trois champs. Seul un tableau vide les efface.
  assert.deepEqual((await member.save(football)).profile, complete);
  const changed = await member.save({ ...football, available_days: ['sat'], motivations: [] });
  assert.deepEqual(changed.profile, { ...complete, available_days: ['sat'], motivations: [] });
  await member.save({ ...football, available_days: [], honours: [] });
  assert.deepEqual((await member.get('?sport=football')).profile, initial);
  assert.deepEqual((await member.get('?sport=volley')).profile, volley);
});

test('les choix inconnus, les doublons et les distinctions invalides ne remplacent pas le CV', async () => {
  const member = await account('validation-projet@example.fr');
  const initial = await member.save({ ...player, ...project });
  const award = project.honours[0];
  for (const change of [
    { available_days: 'mon' }, { available_days: ['mon', 'mon'] }, { available_days: ['lundi'] },
    { available_days: [1] }, { available_days: null },
    { motivations: 'trials' }, { motivations: ['fun', 'fun'] }, { motivations: ['other'] },
    { motivations: [null] }, { motivations: null },
    { honours: award }, { honours: null }, { honours: [null] }, { honours: [{ title: '   ' }] },
    { honours: [{ title: 'x'.repeat(121) }] }, { honours: [{ title: 3 }] },
    { honours: [{ ...award, club: 'x'.repeat(151) }] }, { honours: [{ ...award, club: [] }] },
    { honours: [{ ...award, year: '2025' }] }, { honours: [{ ...award, year: 1899 }] },
    { honours: [{ ...award, year: 2024.5 }] },
    { honours: [{ ...award, year: new Date().getUTCFullYear() + 2 }] },
    { honours: [award, { ...award, verified: true }] },
  ]) {
    await member.save({ ...player, ...change }, 400);
  }
  assert.deepEqual(await member.get(), initial);
});

test('les validations et une erreur SQL préservent le CV déjà enregistré', async () => {
  await request('GET', '/onboarding', { status: 401 });
  const member = await account('parcours@example.fr');
  const initial = await member.save({ ...player, ...project, additional_positions: ['AG', 'AD', 'MOC'] });
  await member.get('?sport=autre', 400);
  for (const change of [
    { adult: false }, { user_id: 1 }, { position_code: 'LI' }, { secondary_position: 'BU' },
    { additional_positions: ['AD', 'AD'] }, { additional_positions: ['BU'] }, { additional_positions: ['LI'] },
    { additional_positions: ['XYZ'] }, { additional_positions: [null] }, { additional_positions: 'AG' },
    { additional_positions: null }, { additional_positions: ['GB'], seasons: [{ year: 2025, club: 'A', stats: { saves: 2 } }] },
    { hand: 'Droite' }, { position_code: 'GB' }, { radius_km: -1 }, { height_cm: 173.5 },
    { seasons: [{ year: 2025, club: 'A', stats: { goals: -1 } }] },
    { seasons: [{ year: 2025, club: 'A', stats: { matches: 0, goals: 2 } }] },
    { seasons: [{ year: 2025, club: 'A', stats: { saves: 2 } }] },
  ]) {
    await member.save({ ...player, ...change }, 400);
  }
  // Le doublon est détecté après l'écriture du profil et le remplacement des saisons.
  const duplicate = { ...player.seasons[0], club: '  fc   NORD ' };
  await member.save({
    ...player, city: 'Autre ville', additional_positions: ['GB'], seasons: [player.seasons[0], duplicate],
    available_days: [], motivations: [], honours: [],
  }, 400);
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
    WHERE c.name = 'AS des Dunes'
  `);
  assert.deepEqual(rows, [{
    club: 'pending', sport: 'BASKET', approved_at: null, verification: 'PENDING', credential_number: 'FA01921',
  }]);
});

test('la candidature montre au club les libellés complets dans l’ordre du CV de son sport', async () => {
  const member = await account('candidature@example.fr');
  await member.save({ ...player, ...project, additional_positions: ['AG', 'DC', 'MOC'] });
  await member.save({
    ...player, sport_code: 'handball', position_code: 'DC', additional_positions: ['PV', 'ARG'],
    foot: null, division: null, seasons: [], available_days: ['fri'], motivations: ['return'],
    honours: [{ title: 'Coupe de handball' }],
  });
  const manager = await account('lecture@example.fr', 'club');
  await manager.save({
    name: 'FC de la Côte', city: 'Nantes', contact_name: 'Marie Test', contact_role: 'Présidente',
    website: 'www.club.fr', sport_code: 'football', team_name: 'Seniors A', division: 'R2',
    credential_kind: 'AFFILIATION', credential_number: 'FC-0024',
  });
  const email = 'admin-candidature@example.fr';
  const token = (await createAdmin(db, email)).split('#')[1];
  await request('POST', '/auth/reset-password', { body: { token, password } });
  const { cookie } = await request('POST', '/auth/login', { body: { email, password } });
  const { data: pending } = await request('GET', '/admin/clubs?status=pending', { cookie });
  const club = pending.find(item => item.email === 'lecture@example.fr');
  await request('PATCH', '/admin/clubs/' + club.id, {
    cookie, body: { name: club.name, website: club.website, status: 'approved' },
  });
  const { data: ad } = await request('POST', '/ads', { cookie: manager.cookie, status: 201, body: {
    sport_code: 'football', position_code: 'DC', division: 'R2', team_kind: 'men', title: 'Défenseur central',
    description: 'Notre équipe senior cherche un défenseur central.',
  } });
  const path = '/ads/' + ad.id + '/applications';
  await request('POST', path, { cookie: member.cookie, body: { message: 'Disponible dès le prochain match.' }, status: 201 });
  const { data: [person] } = await request('GET', path, { cookie: manager.cookie });
  assert.equal(person.position, 'Buteur');
  assert.equal(person.cv.secondary_position, 'Ailier gauche');
  assert.deepEqual(person.cv.additional_positions, ['Ailier gauche', 'Défenseur central', 'Milieu offensif']);
  assert.deepEqual(person.cv.available_days, project.available_days);
  assert.deepEqual(person.cv.motivations, project.motivations);
  assert.deepEqual(person.cv.honours, project.honours);
  // Avant de postuler, le joueur lit son CV sur la page de l'annonce : il doit y trouver ce que le club recevra.
  const { profile: mine } = await member.get('?sport=football');
  for (const key of ['first_name', 'last_name', 'city', 'foot', 'bio']) assert.equal(mine[key], person[key], key);
  const { secondary_position: _, additional_positions: codes, ...same } = person.cv;
  assert.deepEqual(codes.length, mine.additional_positions.length);
  for (const [key, value] of Object.entries(same)) assert.deepEqual(mine[key], value, key);
});
