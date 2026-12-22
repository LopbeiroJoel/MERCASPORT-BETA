// Tests de l'API : « npm test ». Chaque lancement crée une base temporaire neuve.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { createApp } = require('../backend/app');

const read = name => fs.readFileSync(path.join(__dirname, '../database', name), 'utf8');
let db, server, base;
const people = {}; // le cookie de chaque compte de test

// Appelle l'API et renvoie { status, body }. « who » est le compte utilisé.
async function call(method, url, { who, body, raw } = {}) {
  const response = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(people[who] && { Cookie: people[who] }) },
    body: raw ?? (body && JSON.stringify(body)),
  });
  const cookie = response.headers.get('set-cookie');
  return { status: response.status, body: await response.json(), cookie: cookie?.split(';')[0], fullCookie: cookie };
}

const player = { role: 'player', email: 'Lea@test.fr', password: 'motdepasse1', first_name: 'Léa', last_name: 'Martin', city: 'Colmar' };
const club = { role: 'club', email: 'club@test.fr', password: 'motdepasse1', name: 'FC Test', city: 'Sélestat' };
const ad = { sport_code: 'football', position_code: 'BU', division: 'R2', title: 'Buteur pour la R2', description: 'Un texte assez long pour passer la limite de trente caractères.' };
const message = 'Bonjour, je suis disponible dès jeudi.';

before(async () => {
  db = new PGlite();
  await db.exec(read('schema.sql'));
  await db.exec(read('seed.sql'));
  server = await new Promise(resolve => { const s = createApp(db).listen(0, () => resolve(s)); });
  base = `http://localhost:${server.address().port}`;
  people.player = (await call('POST', '/auth/register', { body: player })).cookie;
  people.club = (await call('POST', '/auth/register', { body: club })).cookie;
  people.otherClub = (await call('POST', '/auth/login', { body: { email: 'vignes@mercasport.example', password: 'mercasport' } })).cookie;
});
after(async () => { server.closeAllConnections(); server.close(); await db.close(); });

test('les 3 requêtes SQL d’exemple fonctionnent', async () => {
  const results = await db.exec(read('queries.sql'));
  assert.equal(results.length, 3);
  assert.ok(results.every(result => result.rows.length > 0));
});

test('inscription : compte créé, mot de passe jamais en clair, cookie protégé', async () => {
  const me = await call('GET', '/auth/me', { who: 'player' });
  assert.equal(me.body.email, 'lea@test.fr');
  assert.equal(me.body.profile.first_name, 'Léa');
  assert.equal(JSON.stringify(me.body).includes('password'), false);
  const { rows } = await db.query("SELECT password_hash FROM users WHERE email = 'lea@test.fr'");
  assert.equal(rows[0].password_hash.includes('motdepasse1'), false);
  const login = await call('POST', '/auth/login', { body: player });
  assert.match(login.fullCookie, /HttpOnly/);
  assert.match(login.fullCookie, /SameSite=Strict/);
});

test('inscription refusée : champs invalides (400), e-mail déjà pris (409)', async () => {
  for (const change of [{ email: 'pasunmail' }, { password: 'court' }, { first_name: '  ' }, { role: 'admin' }]) {
    const result = await call('POST', '/auth/register', { body: { ...player, email: 'x@test.fr', ...change } });
    assert.equal(result.status, 400, JSON.stringify(change));
  }
  assert.equal((await call('POST', '/auth/register', { body: player })).status, 409);
});

test('connexion : mauvais mot de passe (401), puis blocage après 10 essais (429)', async () => {
  for (let i = 0; i < 10; i++) {
    assert.equal((await call('POST', '/auth/login', { body: { email: 'inconnu@test.fr', password: 'faux' } })).status, 401);
  }
  assert.equal((await call('POST', '/auth/login', { body: { email: 'inconnu@test.fr', password: 'faux' } })).status, 429);
});

test('déconnexion : l’ancien cookie ne marche plus', async () => {
  people.temp = (await call('POST', '/auth/login', { body: player })).cookie;
  assert.notEqual((await call('GET', '/auth/me', { who: 'temp' })).body, null);
  await call('POST', '/auth/logout', { who: 'temp' });
  assert.equal((await call('GET', '/auth/me', { who: 'temp' })).body, null);
});

test('recherche : chaque filtre fonctionne', async () => {
  const all = (await call('GET', '/ads')).body;
  assert.ok(all.length >= 30);
  const strikers = (await call('GET', '/ads?sport=football&position=BU')).body;
  assert.ok(strikers.length > 0 && strikers.length < all.length);
  assert.ok(strikers.every(item => item.position_code === 'BU'));
  assert.ok((await call('GET', '/ads?division=R1&city=colm')).body.every(item => item.division === 'R1' && item.city === 'Colmar'));
  const pivots = (await call('GET', '/ads?sport=basket&position=PV')).body; // « PV » existe aussi au handball
  assert.ok(pivots.length > 0 && pivots.every(item => item.sport === 'Basket' && item.position === 'Pivot'));
  assert.ok((await call('GET', '/ads?q=cerf-volant')).body.length > 0);
  assert.deepEqual((await call('GET', '/ads?q=%25')).body, []); // « % » est cherché tel quel
  assert.deepEqual((await call('GET', "/ads?q=' OR 1=1 --")).body, []);
});

test('détail et annonces d’un club : 200, 400, 404', async () => {
  assert.equal((await call('GET', '/ads/1')).status, 200);
  assert.equal((await call('GET', '/ads/abc')).status, 400);
  assert.equal((await call('GET', '/ads/999999')).status, 404);
  const ads = await call('GET', '/clubs/1/ads');
  assert.equal(ads.status, 200);
  assert.ok(ads.body.every(item => item.club_id === 1));
  assert.equal((await call('GET', '/clubs/999999/ads')).status, 404);
});

test('publier : réservé aux clubs, champs vérifiés', async () => {
  assert.equal((await call('POST', '/ads', { body: ad })).status, 401);
  assert.equal((await call('POST', '/ads', { who: 'player', body: ad })).status, 403);
  for (const change of [{ sport_code: 'curling' }, { sport_code: '' }, { position_code: 'XX' }, { division: 'R9' }, { title: '' }, { description: 'court' }, { foot: 'Tête' }]) {
    assert.equal((await call('POST', '/ads', { who: 'club', body: { ...ad, ...change } })).status, 400, JSON.stringify(change));
  }
  assert.equal((await call('POST', '/ads', { who: 'club', raw: '{cassé' })).status, 400);
});

test('parcours complet : publier, postuler, répondre, clôturer', async () => {
  const created = await call('POST', '/ads', { who: 'club', body: ad });
  assert.equal(created.status, 201);
  const url = `/ads/${created.body.id}`;

  // Le joueur postule, une seule fois.
  assert.equal((await call('POST', `${url}/applications`, { body: { message } })).status, 401);
  assert.equal((await call('POST', `${url}/applications`, { who: 'club', body: { message } })).status, 403);
  assert.equal((await call('POST', `${url}/applications`, { who: 'player', body: { message: 'ok' } })).status, 400);
  const sent = await call('POST', `${url}/applications`, { who: 'player', body: { message } });
  assert.equal(sent.status, 201);
  assert.equal((await call('POST', `${url}/applications`, { who: 'player', body: { message } })).status, 409);
  assert.equal((await call('GET', url, { who: 'player' })).body.my_application, 'pending');
  assert.equal((await call('GET', url)).body.my_application, null);

  // Un autre club ne voit rien et ne peut rien changer.
  assert.equal((await call('GET', `${url}/applications`, { who: 'otherClub' })).status, 404);
  assert.equal((await call('PATCH', `/applications/${sent.body.id}`, { who: 'otherClub', body: { status: 'rejected' } })).status, 404);
  assert.equal((await call('PATCH', url, { who: 'otherClub', body: { is_open: false } })).status, 404);

  // Le bon club lit et accepte ; le joueur voit alors l'e-mail du club.
  const received = await call('GET', `${url}/applications`, { who: 'club' });
  assert.equal(received.body[0].email, 'lea@test.fr');
  assert.equal((await call('GET', '/my/applications', { who: 'player' })).body[0].club_email, null);
  assert.equal((await call('PATCH', `/applications/${sent.body.id}`, { who: 'club', body: { status: 'accepted' } })).status, 200);
  const mine = (await call('GET', '/my/applications', { who: 'player' })).body[0];
  assert.equal(mine.status, 'accepted');
  assert.equal(mine.club_email, 'club@test.fr');

  // Annonce clôturée : absente de la recherche, plus de candidature possible.
  assert.equal((await call('PATCH', url, { who: 'club', body: { is_open: false } })).status, 200);
  assert.ok((await call('GET', '/ads')).body.every(item => item.id !== created.body.id));
  people.second = (await call('POST', '/auth/login', { body: { email: 'joel@mercasport.example', password: 'mercasport' } })).cookie;
  assert.equal((await call('POST', `${url}/applications`, { who: 'second', body: { message } })).status, 409);
});

test('profil : modification et vérification', async () => {
  const good = { first_name: 'Léa', last_name: 'Martin', city: 'Colmar', sport_code: 'football', position_code: 'MC', foot: 'Gauche', phone: '', bio: 'Milieu.' };
  const saved = await call('PATCH', '/profile', { who: 'player', body: good });
  assert.equal(saved.body.profile.position_code, 'MC');
  assert.equal((await call('PATCH', '/profile', { who: 'player', body: { ...good, position_code: 'XX' } })).status, 400);
  assert.equal((await call('PATCH', '/profile', { body: good })).status, 401);
  assert.equal((await call('PATCH', '/profile', { who: 'club', body: { name: 'FC Test 2', city: 'Sélestat' } })).body.profile.name, 'FC Test 2');
});

test('sports : les postes et les divisions restent dans leur sport', async () => {
  const sports = (await call('GET', '/sports')).body;
  assert.deepEqual(sports.map(sport => sport.code), ['football', 'basket', 'volley', 'handball']);
  for (const sport of sports) {
    const ads = (await call('GET', '/ads?sport=' + sport.code)).body;
    assert.equal(ads.length, sport.open_ads);
    assert.ok(sport.positions.length >= 5 && sport.divisions.length >= 5);
  }
  // Un pivot au football, une division de handball au basket : refusés.
  const basket = { ...ad, sport_code: 'basket', position_code: 'PV', division: 'PN' };
  assert.equal((await call('POST', '/ads', { who: 'club', body: { ...ad, position_code: 'PV' } })).status, 400);
  assert.equal((await call('POST', '/ads', { who: 'club', body: { ...basket, division: 'EXC' } })).status, 400);
  // Même en écrivant directement dans la base.
  await assert.rejects(db.query(`INSERT INTO ads (club_id, sport_code, position_code, division, title, description)
    VALUES (1, 'football', 'PV', 'R1', 'Titre', 'Texte')`));
  // Au basket, le pied fort n'a pas de sens : il est ignoré.
  const created = await call('POST', '/ads', { who: 'club', body: { ...basket, foot: 'Gauche' } });
  assert.equal(created.status, 201);
  assert.equal((await call('GET', '/ads/' + created.body.id)).body.foot, null);
  // Un joueur peut changer de sport, mais pas garder un poste sans sport.
  const lea = { first_name: 'Léa', last_name: 'Martin', city: 'Colmar' };
  const saved = await call('PATCH', '/profile', { who: 'player', body: { ...lea, sport_code: 'volley', position_code: 'LI', foot: 'Droit' } });
  assert.equal(saved.body.profile.sport_code, 'volley');
  assert.equal(saved.body.profile.foot, null);
  assert.equal((await call('PATCH', '/profile', { who: 'player', body: { ...lea, position_code: 'LI' } })).status, 400);
  assert.equal((await call('PATCH', '/profile', { who: 'player', body: lea })).body.profile.sport_code, null);
});

test('mode démo : le site le dit seulement en démo', async () => {
  // Le bas de page affiche « annonces fictives » seulement si /site répond demo: true.
  assert.deepEqual((await call('GET', '/site')).body, { demo: false });
  const demo = await new Promise(resolve => { const s = createApp(db, { demo: true }).listen(0, () => resolve(s)); });
  const response = await fetch(`http://localhost:${demo.address().port}/site`);
  assert.deepEqual(await response.json(), { demo: true });
  demo.closeAllConnections(); demo.close();
});

test('données de démo : aucun ancien nom de club de football', async () => {
  const { rows } = await db.query('SELECT name FROM clubs');
  const old = ['Hégenheim', 'Strasbourg SUC', 'Colmar', 'Saint-Louis', 'Robertsau', 'Ittenheim', 'Mulhouse',
    'Truchtersheim', 'Belfort', 'Hirsingue', 'Huningue', 'AS Thomas', 'Coteaux'];
  for (const { name } of rows) assert.ok(old.every(word => !name.includes(word)), name);
});

test('adresse inconnue : 404', async () => {
  assert.equal((await call('GET', '/nimporte-quoi')).status, 404);
});
