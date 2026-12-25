// Vérifier le point d'entrée exporté à Vercel, et non seulement la fabrique de l'application.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const preview = require('../backend/preview');

const branch = 'codex/integration-mercasport-v2';
const host = 'ep-hidden-resonance-bhyqo39i-pooler.c-10.eu-central-1.aws.neon.tech';
const testURL = `postgresql://mercasport_chat_app:fictif%23test@${host}/mercasport_chat_test?sslmode=verify-full`;

test('la connexion de test est strictement limitée au pool Neon de la démo, sans repli', async t => {
  const pool = preview.createPreviewPool(testURL);
  t.after(() => pool.end());
  assert.equal(pool.totalCount, 0); // Pas de connexion ni de migration au démarrage.
  const config = pool.options;
  assert.equal(config.host, host);
  assert.equal(config.database, 'mercasport_chat_test');
  assert.equal(config.user, 'mercasport_chat_app');
  assert.equal(config.port, 5432);
  assert.equal(config.password, 'fictif#test');
  assert.equal(config.connectionString, undefined);
  assert.equal(config.ssl.rejectUnauthorized, true);
  assert.equal(config.enableChannelBinding, true);
  assert.ok(config.max <= 3);
  for (const url of [
    '', 'invalide-fictif', testURL.replace('postgresql:', 'http:'), testURL.replace(host, 'example.org'),
    testURL.replace(host, host + ':9999'), testURL.replace('chat_app', 'owner'),
    testURL.replace('fictif%23test', ''), testURL.replace('fictif%23test', '%fa'),
    testURL.replace('chat_test', 'neondb'), testURL.split('?')[0], testURL.replace('verify-full', 'disable'),
    testURL + '&host=example.org', testURL + '&sslmode=disable',
  ]) {
    assert.throws(() => preview.createPreviewPool(url), error => {
      assert.match(error.message, /MERCASPORT_PREVIEW_DATABASE_URL invalide/);
      assert.doesNotMatch(error.stack, /fictif/);
      return true;
    });
  }
});

test('la démo conserve le profil entre instances et le déconnecte au déploiement suivant', async () => {
  const { previewSessions } = require('../backend/preview');
  const { randomBytes } = require('node:crypto');
  const cookie = require('cookie');
  const key = randomBytes(32);
  const pool = { query: async (_, [id]) => ({ rows: [{ id, role: 'player' }] }) };
  let header;
  const res = {
    cookie(name, value, options) { header = cookie.serialize(name, value, options); },
    clearCookie() { header = ''; },
  };
  await previewSessions(key).openSession(pool, res, '27');
  assert.match(header, /HttpOnly/);
  assert.match(header, /Secure/);
  async function me(sessions) {
    const req = { headers: { cookie: header.split(';')[0] } };
    await sessions.readSession(pool)(req, res, () => {});
    return req.user;
  }
  assert.equal((await me(previewSessions(key))).id, '27');
  assert.equal(await me(previewSessions(randomBytes(32))), null);
  previewSessions(key).closeSession(pool, {}, res);
  assert.equal(await me(previewSessions(key)), null);
});

test('la production et les autres branches ne basculent jamais sur la base de démo', () => {
  for (const [environment, ref] of [['production', branch], ['preview', 'autre-branche']]) {
    const env = { ...process.env, VERCEL: '1', VERCEL_ENV: environment, VERCEL_GIT_COMMIT_REF: ref, DATABASE_URL_V2: '' };
    delete env.MERCASPORT_PREVIEW_DATABASE_URL;
    function start() { return spawnSync(process.execPath, ['-e', 'require("./server")'], {
      cwd: path.resolve(__dirname, '..'),
      encoding: 'utf8', env,
    }); }
    const result = start();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /DATABASE_URL_V2 est vide/);
    env.MERCASPORT_PREVIEW_DATABASE_URL = testURL;
    const blocked = start();
    assert.notEqual(blocked.status, 0);
    assert.match(blocked.stderr, /MERCASPORT_PREVIEW_DATABASE_URL est réservée/);
    assert.doesNotMatch(blocked.stderr, /fictif|DATABASE_URL_V2 est vide/);
  }
});

async function startPreview(t, databaseURL) {
  const env = {
    VERCEL: '1', VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: branch, LIMIT_SECRET: '',
    DATABASE_URL: '', DATABASE_URL_V2: '', NODE_ENV: 'production', VERCEL_URL: '',
    MERCASPORT_PREVIEW_DATABASE_URL: databaseURL,
  };
  const before = { ...process.env };
  t.after(() => {
    for (const key of Object.keys(env)) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
    delete require.cache[require.resolve('../server')];
    delete require.cache[require.resolve('../api/mercasport')];
  });
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  const factory = t.mock.method(preview, 'createPreviewPool');
  const app = require('../api/mercasport');
  assert.equal(app, require('../server'));
  const pool = factory.mock.calls[0].result;
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = 'http://127.0.0.1:' + server.address().port;
  const post = (path, body) => fetch(url + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return { url, post, pool };
}

test('aperçu persistant : seules les données de démo sont exposées, inscription et accès protégés', async t => {
  const { url, post, pool } = await startPreview(t, testURL);
  t.after(() => pool.end());
  t.mock.method(pool, 'connect', () => assert.fail('Aucune connexion externe pendant les tests'));
  const site = await (await fetch(url + '/site')).json();
  assert.equal(site.preview, true);
  assert.equal(site.demo, true);
  assert.equal(site.previewPersistent, true);
  assert.doesNotMatch(JSON.stringify(site), /fictif|neon\.tech|postgresql/);
  for (const path of ['register', 'registration/check', 'registration/finish', 'forgot-password', 'reset-password', 'verify-email']) {
    assert.equal((await post('/auth/' + path, {})).status, 403);
  }
  for (const path of ['email', 'password']) {
    assert.equal((await fetch(url + '/auth/' + path, { method: 'PATCH' })).status, 403);
  }
  for (const [method, path] of [['DELETE', '/account'], ['PATCH', '/profile'], ['PUT', '/onboarding'], ['GET', '/my/data']]) {
    assert.equal((await fetch(url + path, { method })).status, 403);
  }
  assert.equal(pool.totalCount, 0);
});

test('aperçu de la V2 : accueil, sports, connexion fictive et offres sans accès à Neon', async t => {
  const { url, post, pool } = await startPreview(t);
  const site = await fetch(url + '/site');
  assert.equal(site.headers.get('x-powered-by'), null);
  const settings = await site.json();
  assert.equal(settings.preview, true);
  assert.equal(settings.previewPersistent, false);
  assert.match(await (await fetch(url)).text(), /Trouve ton prochain club/);
  assert.equal((await post('/auth/register', { email: 'demo@example.org' })).status, 403);
  assert.equal((await fetch(url + '/ads')).status, 401);
  // Deux demandes en même temps : la base en mémoire ne se prépare qu'une fois. Les sports demandent un compte.
  const [closed, login] = await Promise.all([
    fetch(url + '/sports'), post('/auth/login', { email: 'thomas@mercasport.example', password: 'mercasport' }),
  ]);
  assert.equal(closed.status, 401);
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await (await fetch(url + '/sports', { headers: { cookie } })).json()).length, 4);
  const offers = await fetch(url + '/ads', { headers: { cookie } });
  assert.equal((await offers.json()).ads.length, 20);
  const get = async (path, session = cookie) => {
    const response = await fetch(url + path, { headers: { cookie: session } });
    assert.equal(response.status, 200);
    return response.json();
  };
  const { teams: [team] } = await get('/my/teams');
  assert.equal(team.role, 'PLAYER');
  assert.equal(team.sport_code, 'FOOTBALL');
  const base = '/teams/' + team.id;
  const { events: [match] } = await get(base + '/events?kind=MATCH&active=1');
  const { lineup } = await get(base + '/events/' + match.id + '/lineup');
  assert.equal(lineup.formation, '4-3-3');
  assert.equal(lineup.published, true);
  assert.equal(lineup.starters.length, 11);
  assert.equal(lineup.starters[9], team.membership_id);
  assert.equal(lineup.bench.length, 1);
  const { messages } = await get(base + '/messages');
  assert.ok(messages.some(message => message.kind === 'LINEUP' && message.event_id === match.id));
  for (const [user, role] of [['reveil', 'MANAGER'], ['joel', 'COACH']]) {
    const loggedIn = await post('/auth/login', { email: user + '@mercasport.example', password: 'mercasport' });
    assert.equal(loggedIn.status, 200);
    const session = loggedIn.headers.get('set-cookie').split(';')[0];
    const data = await get(base, session);
    assert.equal(data.team.role, role);
    assert.equal(data.team.staff, true);
    assert.equal(data.members.filter(member => member.role === 'PLAYER').length, 12);
  }
  await t.test('le club multisport a une équipe de basket, de volley et de handball, avec une composition à modifier', async () => {
    const loggedIn = await post('/auth/login', { email: 'ill@mercasport.example', password: 'mercasport' });
    const session = loggedIn.headers.get('set-cookie').split(';')[0];
    const { teams } = await get('/my/teams', session);
    assert.deepEqual(teams.map(item => item.sport_code), ['BASKET', 'HANDBALL', 'VOLLEY']);
    for (const { id } of teams) {
      const { members } = await get('/teams/' + id, session);
      const { events } = await get(`/teams/${id}/events?kind=MATCH&active=1`, session);
      assert.equal(events.length, 1);
      const { formations: [formation], lineup } = await get(`/teams/${id}/events/${events[0].id}/lineup`, session);
      assert.equal(lineup.published, true);
      // Chaque titulaire est à son poste. Il y a des remplaçants, et des joueurs hors de la feuille.
      const position = player => members.find(member => member.membership_id === player)?.position;
      assert.deepEqual(lineup.starters.map(position), formation.slots.map(slot => slot.position));
      assert.equal(lineup.bench.length, 2);
      assert.equal(members.filter(member => member.role === 'PLAYER').length, lineup.starters.length + 4);
    }
    // Un club qui a une équipe ne montre que ses sports validés : ses annonces restent en ligne.
    const { profile } = await get('/auth/me', session);
    const { sports } = await get('/clubs/' + profile.id);
    assert.deepEqual(sports.map(sport => [sport.code, sport.open_ads]), [['basket', 2], ['volley', 2], ['handball', 3]]);
  });
  assert.equal((await fetch(url + '/account', { method: 'DELETE', headers: { cookie } })).status, 403);

  for (const [email, role] of [['autre@example.org', 'player'], ['admin@mercasport.example', 'admin']]) {
    await pool.query(`INSERT INTO users (email, password_hash, role, email_verified_at)
      SELECT $1, password_hash, $2, now() FROM users WHERE email = 'thomas@mercasport.example'`, [email, role]);
    const denied = await post('/auth/login', { email, password: 'mercasport' });
    assert.equal(denied.status, 401);
    assert.equal(denied.headers.get('set-cookie'), null);
  }

  const key = require('node:crypto').randomBytes(32);
  const first = preview.previewAuth(pool, key).limits;
  const second = preview.previewAuth(pool, key).limits;
  for (let i = 0; i < 10; i++) assert.equal(await first.tooMany('login', 'test'), false);
  assert.equal(await second.tooMany('login', 'test'), true);
});

// Vercel sert les pages à part et prépare le serveur sans le dossier frontend/ (excludeFiles, dans vercel.json).
// Un fichier de ce dossier que le serveur lit aussi doit donc être nommé dans includeFiles.
test('en ligne, le serveur garde les fichiers de frontend/ dont il se sert', () => {
  const { includeFiles } = require('../vercel.json').functions['api/mercasport.js'];
  const backend = path.join(__dirname, '../backend');
  const used = fs.readdirSync(backend, { recursive: true }).filter(name => name.endsWith('.js')).flatMap(name => {
    const text = fs.readFileSync(path.join(backend, name), 'utf8');
    return [...text.matchAll(/(?:import|require)\('(?:\.\.\/)+(frontend\/[^']+)'\)/g)].map(match => match[1]);
  });
  assert.ok(used.includes('frontend/js/password-rules.mjs'));   // les règles du mot de passe, les mêmes que sur la page
  for (const file of used) assert.ok(includeFiles.includes(file), `${file} manquerait au serveur en ligne`);
});
