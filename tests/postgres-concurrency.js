// Lancement explicite par npm run test:postgres. Ne lit aucune URL de base
// du projet, aucun volume partagé, aucun port accessible hors de la machine.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');
const { Pool } = require('pg');
const { createApp } = require('../backend/app');
const { createSession } = require('../backend/auth');
const { installSite } = require('../scripts/site-database');

test('PostgreSQL réel, plusieurs connexions, session du joueur, du club et du coach', { timeout: 120000 }, async t => {
  const password = randomUUID();
  const docker = (...args) => execFileSync('docker', args, {
    env: { ...process.env, POSTGRES_PASSWORD: password }, encoding: 'utf8', windowsHide: true, timeout: 30000,
  }).trim();
  const host = process.env.DOCKER_HOST || docker('context', 'inspect', '--format', '{{.Endpoints.docker.Host}}');
  assert.match(host, /^(npipe|unix):/, 'Utiliser un moteur Docker local.');
  const container = docker('run', '-d', '--rm', '--pull=never', '-e', 'POSTGRES_PASSWORD',
    '-p', '127.0.0.1::5432', 'postgres:18-alpine');
  assert.match(container, /^[0-9a-f]{64}$/);
  let pool, server;
  t.after(async () => {
    server?.closeAllConnections();
    server?.close();
    try { await pool?.end(); } finally { docker('stop', '-t', '3', container); }
  });
  const port = Number(docker('port', container, '5432/tcp').split(':').at(-1));
  assert.ok(port > 0);
  pool = new Pool({ host: '127.0.0.1', port, user: 'postgres', database: 'postgres', password,
    max: 10, ssl: false, connectionTimeoutMillis: 2500, statement_timeout: 15000 });
  for (let attempt = 0; ; attempt++) {
    try { await pool.query('SELECT 1'); break; } catch (error) {
      if (attempt === 40) throw error;
      await sleep(500);
    }
  }
  await installSite(pool);
  for (const file of ['seed.sql', 'demo-teams.sql']) await pool.query(readFileSync('database/' + file, 'utf8'));
  const mails = [];
  const app = createApp(pool, { sendMail: async mail => { mails.push(mail.to); } });
  server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const actor = async login => {
    const { rows: [user] } = await pool.query('SELECT id FROM users WHERE email=$1', [login + '@mercasport.example']);
    const { token } = await createSession(pool, user.id, 'fr');
    return (method, url, body) => fetch('http://127.0.0.1:' + server.address().port + url, {
      method, headers: { Cookie: 'mercasport_session=' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  };
  const [player, club, coach] = await Promise.all(['thomas', 'reveil', 'joel'].map(actor));
  const { conversations: [contact] } = await (await player('GET', '/my/conversations')).json();
  const path = '/applications/' + contact.application_id + '/messages';
  await t.test('deux premiers envois et huit retransmissions créent un seul fil et deux messages', async () => {
    const playerMsg = { body: 'oui', client_id: randomUUID() };
    const clubMsg = { body: 'demain ?', client_id: randomUUID() };
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) =>
      i % 2 ? club('POST', path, clubMsg) : player('POST', path, playerMsg)));
    for (const response of results) assert.equal(response.status, 201);
    assert.equal((await (await player('GET', path)).json()).messages.length, 2);
    assert.ok(pool.totalCount >= 2);
  });
  const { teams: [team] } = await (await coach('GET', '/my/teams')).json();
  const base = '/teams/' + team.id;
  const { events: [match, nextMatch] } = await (await coach('GET', base + '/events?kind=MATCH')).json();
  await t.test('une seule édition acceptée pour la même version du onze', async () => {
    const path = base + '/events/' + match.id + '/lineup';
    const { lineup } = await (await coach('GET', path)).json();
    const update = { ...lineup, formation: '4-4-2', publish: true };
    const results = await Promise.all([coach('PUT', path, update), club('PUT', path, update)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    const { messages } = await (await player('GET', base + '/messages')).json();
    assert.equal(messages.filter(m => m.kind === 'LINEUP').length, 2);
  });
  await t.test('deux envois simultanés de la même convocation : un seul est accepté, et le joueur reçoit un seul e-mail', async () => {
    const path = base + '/events/' + nextMatch.id + '/convocation';
    const { members } = await (await coach('GET', base)).json();
    const players = members.filter(member => member.role === 'PLAYER').map(member => member.membership_id);
    const meets_at = new Date(Date.parse(nextMatch.starts_at) - 60 * 60 * 1000).toISOString();
    const call = { revision: 0, send: true, players, meets_at, place: 'Stade A', message: '' };
    const results = await Promise.all([coach('PUT', path, call), club('PUT', path, call)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    assert.deepEqual((await (await player('GET', path)).json()).convocation.players.sort(), players.sort());
    assert.deepEqual(mails, ['thomas@mercasport.example']);     // les autres joueurs de la démo ont coupé leurs alertes
  });
  await t.test('les envois de groupe ne perdent aucun message et gardent le même fil', async () => {
    const url = base + '/messages';
    const actors = [coach, player, club];
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) =>
      actors[i % 3]('POST', url, { body: 'Envoi ' + i })));
    for (const response of results) assert.equal(response.status, 201);
    const { messages } = await (await player('GET', url)).json();
    assert.equal(new Set(messages.filter(m => m.body.startsWith('Envoi ')).map(m => m.body)).size, 12);
    assert.equal((await pool.query("SELECT id FROM mercasport_v2.conversations WHERE team_kind='GROUP'")).rowCount, 1);
  });
});
