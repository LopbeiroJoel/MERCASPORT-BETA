// Vérifier le point d'entrée exporté à Vercel, et non seulement la fabrique de l'application.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

const branch = 'codex/integration-mercasport-v2';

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
    const result = spawnSync(process.execPath, ['-e', 'require("./server")'], {
      cwd: require('node:path').resolve(__dirname, '..'),
      encoding: 'utf8',
      env: { ...process.env, VERCEL: '1', VERCEL_ENV: environment, VERCEL_GIT_COMMIT_REF: ref, DATABASE_URL_V2: '' },
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /DATABASE_URL_V2 est vide/);
  }
});

test('aperçu de la V2 : accueil, sports, connexion fictive et offres sans accès à Neon', async t => {
  Object.assign(process.env, {
    VERCEL: '1', VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: branch, LIMIT_SECRET: '',
    DATABASE_URL_V2: '', NODE_ENV: 'production', VERCEL_URL: '',
  });
  const app = require('../api/mercasport');
  assert.equal(app, require('../server'));
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = 'http://127.0.0.1:' + server.address().port;
  const post = (path, body) => fetch(url + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const site = await fetch(url + '/site');
  assert.equal(site.headers.get('x-powered-by'), null);
  assert.equal((await site.json()).preview, true);
  assert.match(await (await fetch(url)).text(), /Trouve ton prochain club/);
  assert.equal((await post('/auth/register', { email: 'demo@example.org' })).status, 403);
  assert.equal((await fetch(url + '/ads')).status, 401);
  const [sports, login] = await Promise.all([
    fetch(url + '/sports'), post('/auth/login', { email: 'thomas@mercasport.example', password: 'mercasport' }),
  ]);
  assert.equal((await sports.json()).length, 4);
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const offers = await fetch(url + '/ads', { headers: { cookie } });
  assert.equal((await offers.json()).ads.length, 20);
  assert.equal((await fetch(url + '/account', { method: 'DELETE', headers: { cookie } })).status, 403);
});
