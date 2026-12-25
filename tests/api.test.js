// Tests de l'API : « npm test ». Chaque lancement crée une base temporaire neuve.
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

// Isoler la configuration avant de charger le serveur, y compris si le terminal sert au déploiement.
function clearMailConfig() {
  for (const key of ['BREVO_API_KEY', 'MAIL_FROM', 'APP_URL', 'REGISTRATION_MAIL_PROVIDER',
    'GMAIL_FROM', 'GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN', 'VERCEL', 'PORT']) {
    delete process.env[key];
  }
  process.env.NODE_ENV = 'test';
}
clearMailConfig();

const { createApp } = require('../backend/app');
const { createAdmin } = require('../scripts/create-admin');
const { createMailer } = require('../backend/mail');
const { createLimits, network } = require('../backend/limits');
const { SECURITY_HEADERS } = require('../backend/headers');
const { cleanupInactive } = require('../backend/privacy');

const read = name => fs.readFileSync(path.join(__dirname, '../database', name), 'utf8');
let db, server, base;
const people = {}; // le cookie de chaque compte de test

const sent = []; // les e-mails que le site aurait envoyés

// Le jeton du dernier e-mail reçu par cette adresse : il est placé après le « # » du lien.
function lastToken(to) {
  return sent.findLast(message => message.to === to)?.text.match(/#([a-f0-9]{64})/)?.[1];
}

// Appelle l'API et renvoie { status, body }. « who » est le compte utilisé.
async function call(method, url, { who, body, raw, lang } = {}) {
  const response = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(people[who] && { Cookie: people[who] }), ...(lang && { 'Accept-Language': lang }) },
    body: raw ?? (body && JSON.stringify(body)),
  });
  const cookie = response.headers.get('set-cookie');
  return { status: response.status, body: await response.json(), cookie: cookie?.split(';')[0], fullCookie: cookie };
}

// Lit une page d'annonces avec un compte : sans compte, le serveur les refuse.
const view = url => call('GET', url, { who: 'otherClub' });
// Toutes les annonces d'une recherche, vues par le club « Union des Vignes » : la liste arrive par pages de 20,
// et il faut être connecté pour la lire.
async function search(url, who = 'otherClub') {
  const ads = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const { body } = await call('GET', `${url}${url.includes('?') ? '&' : '?'}page=${page}`, { who });
    ads.push(...body.ads);
    pages = body.pages;
  }
  return ads;
}

const requestLink = (email, lang, retour) => call('POST', '/auth/register', { body: { email, retour }, lang });
const checkLink = token => call('POST', '/auth/registration/check', { body: { token } });
const finish = (token, role = 'player', password = player.password, lang) =>
  call('POST', '/auth/registration/finish', { body: { token, role, password }, lang });
const saveProfile = (who, body) => call('PUT', '/onboarding', { who, body });

// Seul le choix du mot de passe ouvre une session. Le profil peut être rempli plus tard.
async function createAccount(who, { email, role = 'player', password = player.password }, lang) {
  const request = await requestLink(email, lang);
  assert.equal(request.status, 202, JSON.stringify(request.body));
  const result = await finish(lastToken(email.trim().toLowerCase()), role, password, lang);
  assert.equal(result.status, 201, JSON.stringify(result.body));
  assert.deepEqual(result.body, { role });
  people[who] = result.cookie;
}

let affiliation = 1000;
const clubForm = () => ({ ...clubProfile, credential_number: 'FA-' + ++affiliation });

async function signUp(who, changes, lang) {
  const { role, email, password, ...profile } = { ...(changes.role === 'club' ? clubForm() : playerProfile), ...changes };
  await createAccount(who, { role, email, password }, lang);
  const saved = await saveProfile(who, profile);
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
}
const verify = token => call('POST', '/auth/verify-email', { body: { token } });
const login = (email, password) => call('POST', '/auth/login', { body: { email, password } });
// Combien d'heures il reste à ce lien, d'après la base.
async function hoursLeft(email) {
  const { rows } = await db.query(`SELECT extract(epoch FROM tokens.expires_at - now())::float / 3600 AS hours
    FROM tokens JOIN users ON users.id = tokens.user_id WHERE users.email = $1`, [email]);
  return rows.map(row => row.hours);
}
const expire = email => db.query(`UPDATE tokens SET expires_at = now() - INTERVAL '1 minute'
  WHERE user_id = (SELECT id FROM users WHERE email = $1)`, [email]);

const player = { role: 'player', email: 'Lea@test.fr', password: 'Motdepasse1!' };
const playerProfile = {
  first_name: 'Léa', last_name: 'Martin', city: 'Colmar', adult: true,
  sport_code: 'football', position_code: 'BU', foot: 'Droit', division: 'R1', availability: 'now',
  seasons: [{ year: 2025, club: 'FC Nord', division: 'R2', stats: { matches: 18, goals: 9 } }],
};
const club = { role: 'club', email: 'club@test.fr', password: 'Motdepasse1!' };
const clubProfile = {
  name: 'FC Test', city: 'Sélestat', contact_name: 'Ana Test', contact_role: 'Présidente', website: 'www.fc-test.fr',
  sport_code: 'football', team_name: 'Seniors A', division: 'R2', credential_kind: 'AFFILIATION',
};
const ad = { sport_code: 'football', position_code: 'BU', division: 'R2', team_kind: 'men', title: 'Buteur pour la R2', description: 'Un texte assez long pour passer la limite de trente caractères.' };
// Ce que le serveur refuse dans une annonce, à la publication comme à la modification.
const badContent = [{ position_code: 'XX' }, { division: 'R9' }, { title: '' }, { description: 'court' }, { foot: 'Tête' }, { team_kind: '' }, { team_kind: 'autre' }];
const message = 'Bonjour, je suis disponible dès jeudi.';

// L'admin traite la fiche d'un club, telle qu'il la voit dans sa liste.
async function review(email, status, changes) {
  for (const list of ['pending', 'approved', 'rejected']) {
    const found = (await call('GET', '/admin/clubs?status=' + list, { who: 'admin' })).body.find(item => item.email === email);
    if (found) return call('PATCH', '/admin/clubs/' + found.id, { who: 'admin', body: { status, name: found.name, website: found.website, note: 'Site introuvable.', ...changes } });
  }
}

before(async () => {
  db = new PGlite();
  await require('../scripts/site-database').installSite(db);
  await db.exec(read('seed.sql'));
  const sendMail = async message => { sent.push(message); };
  server = await new Promise(resolve => { const s = createApp(db, { sendMail }).listen(0, () => resolve(s)); });
  base = `http://localhost:${server.address().port}`;
  await signUp('player', player);
  await signUp('club', club);
  // Le compte admin vient de la commande « npm run admin:create » : elle donne un lien pour choisir le mot de passe.
  const token = (await createAdmin(db, 'Admin@test.fr')).split('#')[1];
  await call('POST', '/auth/reset-password', { body: { token, password: 'Motdepasse1!' } });
  people.admin = (await login('admin@test.fr', 'Motdepasse1!')).cookie;
  assert.equal((await review('club@test.fr', 'approved')).status, 200);
  people.otherClub = (await call('POST', '/auth/login', { body: { email: 'vignes@mercasport.example', password: 'mercasport' } })).cookie;
});
beforeEach(() => db.query('DELETE FROM mercasport_v2.registration_limits'));
after(async () => { server?.closeAllConnections(); server?.close(); await db.close(); });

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
  assert.equal(rows[0].password_hash.includes('Motdepasse1!'), false);
  const login = await call('POST', '/auth/login', { body: player });
  assert.match(login.fullCookie, /HttpOnly/);
  assert.match(login.fullCookie, /SameSite=Strict/);
});

test('inscription : adresse seule, aucune création directe ni divulgation d’un compte existant', async () => {
  for (const body of [{ email: 'pasunmail' }, { ...player, email: 'x@test.fr' }, { email: 'x@test.fr', role: 'admin' },
    { email: 'x@test.fr', password: player.password }, { email: 'x@test.fr', first_name: 'Léa' }]) {
    const result = await call('POST', '/auth/register', { body });
    assert.equal(result.status, 400, JSON.stringify(body));
  }
  assert.equal(await userIdOf('x@test.fr'), undefined);
  const count = sent.length;
  const duplicate = await requestLink(' LEA@test.fr ');
  assert.equal(duplicate.status, 202);
  assert.deepEqual(duplicate.body, { ok: true });
  assert.equal(duplicate.cookie, undefined);
  assert.equal(sent.length, count);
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
  const all = await search('/ads');
  assert.ok(all.length >= 30);
  const strikers = await search('/ads?sport=football&position=BU');
  assert.ok(strikers.length > 0 && strikers.length < all.length);
  assert.ok(strikers.every(item => item.position_code === 'BU'));
  for (const kind of ['women', 'men', 'mixed']) {
    const found = await search('/ads?team=' + kind);
    assert.ok(found.length > 0 && found.length < all.length && found.every(item => item.team_kind === kind), kind);
  }
  assert.deepEqual(await search('/ads?team=autre'), []);
  // Une annonce d'avant cette question n'a pas de réponse : elle reste dans la liste, mais dans aucun des trois filtres.
  const { id, team_kind: kind } = all[0];
  await db.query('UPDATE ads SET team_kind = NULL WHERE id = $1', [id]);
  assert.equal((await search('/ads')).find(item => item.id === id).team_kind, null);
  assert.ok((await search('/ads?team=' + kind)).every(item => item.id !== id));
  await db.query('UPDATE ads SET team_kind = $1 WHERE id = $2', [kind, id]);
  assert.ok((await search('/ads?division=R1&city=colm')).every(item => item.division === 'R1' && item.city === 'Colmar'));
  const pivots = await search('/ads?sport=basket&position=PV'); // « PV » existe aussi au handball
  assert.ok(pivots.length > 0 && pivots.every(item => item.sport === 'Basket' && item.position === 'Pivot'));
  assert.ok((await search('/ads?q=cerf-volant')).length > 0);
  assert.deepEqual(await search('/ads?q=%25'), []); // « % » est cherché tel quel
  assert.deepEqual(await search("/ads?q=' OR 1=1 --"), []);
});

// Les seules adresses qui répondent sans compte : s'inscrire, se connecter, retrouver son mot de passe.
const OPEN_ROUTES = [
  'POST /auth/register', 'POST /auth/registration/check', 'POST /auth/registration/finish',
  'POST /auth/login', 'POST /auth/logout', 'GET /auth/me',
  'POST /auth/verify-email', 'POST /auth/forgot-password', 'POST /auth/reset-password',
];

test('site fermé : sans compte, toutes les autres adresses du serveur refusent', async () => {
  // Les adresses sont lues dans les routeurs d'Express : une nouvelle route oubliée fait échouer ce test.
  const folder = path.join(__dirname, '../backend/routes');
  const routes = fs.readdirSync(folder).flatMap(file => {
    const router = require(path.join(folder, file))(db, async () => {}, {}, {});
    return router.stack.filter(layer => layer.route).flatMap(({ route }) =>
      Object.keys(route.methods).flatMap(method => [route.path].flat()
        .map(url => [method.toUpperCase(), (file === 'admin.js' ? '/admin' : '') + url])));
  });
  const names = routes.map(route => route.join(' '));
  assert.ok(names.length > 60);
  for (const name of ['GET /teams/:teamId/messages', 'PUT /teams/:teamId/events/:eventId/score', 'DELETE /applications/:id', 'PATCH /admin/ads/:id']) {
    assert.ok(names.includes(name), name);
  }
  assert.deepEqual(OPEN_ROUTES.filter(name => !names.includes(name)), []);
  for (const [method, url] of routes) {
    if (OPEN_ROUTES.includes(`${method} ${url}`)) continue;
    const { status, body } = await call(method, url.replace(/:\w+/g, '1'));
    assert.deepEqual([status, body], [401, { error: 'Connecte-toi pour continuer.' }], `${method} ${url}`);
  }
  // Même avec des filtres, ou pour une annonce qui n'existe pas : la réponse n'apprend rien.
  for (const url of ['/ads?sport=football', '/ads?ids=1', '/ads/999999', '/ads/by-position?sport=football']) {
    assert.equal((await call('GET', url)).status, 401, url);
  }
  // Un compte suffit pour lire les offres, même avant d'avoir rempli son profil.
  await signUp('newcomer', { email: 'pas-encore-confirme@test.fr' });
  for (const url of ['/sports', '/ads', '/ads/1']) assert.equal((await call('GET', url, { who: 'newcomer' })).status, 200, url);
});

test('détail et annonces d’un club : 200, 400, 404', async () => {
  assert.equal((await view('/ads/1')).status, 200);
  assert.equal((await view('/ads/abc')).status, 400);
  assert.equal((await view('/ads/999999')).status, 404);
  const ads = await view('/clubs/1/ads');
  assert.equal(ads.status, 200);
  assert.ok(ads.body.every(item => String(item.club_id) === '1'));
  assert.equal((await view('/clubs/999999/ads')).status, 404);
});

test('publier : réservé aux clubs, champs vérifiés', async () => {
  assert.equal((await call('POST', '/ads', { body: ad })).status, 401);
  assert.equal((await call('POST', '/ads', { who: 'player', body: ad })).status, 403);
  for (const change of [{ sport_code: 'curling' }, { sport_code: '' }, ...badContent]) {
    assert.equal((await call('POST', '/ads', { who: 'club', body: { ...ad, ...change } })).status, 400, JSON.stringify(change));
  }
  assert.equal((await call('POST', '/ads', { who: 'club', raw: '{cassé' })).status, 400);
});

test('modifier une annonce : son club seulement, avec les mêmes règles que pour publier', async () => {
  const url = '/ads/' + (await call('POST', '/ads', { who: 'club', body: ad })).body.id;
  assert.equal((await call('PUT', url, { body: ad })).status, 401);
  assert.equal((await call('PUT', url, { who: 'player', body: ad })).status, 403);
  assert.equal((await call('PUT', url, { who: 'admin', body: ad })).status, 403);
  assert.equal((await call('PUT', url, { who: 'otherClub', body: ad })).status, 404);
  assert.equal((await call('PUT', '/ads/999999', { who: 'club', body: ad })).status, 404);
  assert.equal((await call('PUT', '/ads/abc', { who: 'club', body: ad })).status, 400);
  for (const change of badContent) {
    assert.equal((await call('PUT', url, { who: 'club', body: { ...ad, ...change } })).status, 400, JSON.stringify(change));
  }
  assert.equal((await call('PUT', url, { who: 'club' })).status, 400);
  // Rien n'a changé, et enregistrer le même texte ne compte pas comme une modification.
  assert.equal((await call('PUT', url, { who: 'club', body: ad })).status, 200);
  const { title, edited_at } = (await view(url)).body;
  assert.deepEqual([title, edited_at], [ad.title, null]);
});

test('modifier une annonce : le contenu change, pas le sport, les dates ni les candidatures', async () => {
  const adId = (await call('POST', '/ads', { who: 'club', body: ad })).body.id;
  const url = '/ads/' + adId;
  const edit = body => call('PUT', url, { who: 'club', body });
  const dates = async () => (await db.query('SELECT created_at, open_until, sport_code FROM ads WHERE id = $1', [adId])).rows[0];
  const applied = async who => (await call('GET', '/my/applications', { who })).body.find(item => item.ad_id === adId);
  const report = async () => (await call('GET', '/admin/reports', { who: 'admin' })).body.find(item => item.ad_id === adId);
  await call('POST', url + '/applications', { who: 'player', body: { message } });
  await call('POST', url + '/reports', { who: 'player', body: { reason: 'fake' } });
  assert.deepEqual([(await applied('player')).edited_since, (await report()).edited_since], [false, false]);

  const before = await dates();
  const changes = { position_code: 'GB', division: 'R3', team_kind: 'women', foot: 'Gauche', title: 'Gardienne pour la R3', description: 'Un nouveau texte, lui aussi assez long pour être accepté.' };
  // Un autre sport dans la demande est ignoré : c'est celui de l'annonce qui compte.
  assert.equal((await edit({ ...changes, sport_code: 'basket' })).status, 200);
  assert.equal((await edit({ ...changes, sport_code: 'basket', position_code: 'MJ' })).status, 400);
  const detail = (await view(url)).body;
  for (const [name, value] of Object.entries(changes)) assert.equal(detail[name], value, name);
  assert.deepEqual([detail.position, detail.division_label], ['Gardien', 'Régional 3']);
  assert.ok(detail.edited_at);
  assert.deepEqual(await dates(), before);
  assert.ok((await search('/ads?team=women&division=R3&position=GB')).some(item => item.id === adId));

  // La candidature reste en place. Le joueur qui avait postulé et l'admin savent que l'annonce a changé.
  assert.equal((await call('GET', url + '/applications', { who: 'club' })).body.length, 1);
  const mine = await applied('player');
  assert.deepEqual([mine.status, mine.title, mine.edited_since], ['pending', changes.title, true]);
  assert.equal((await report()).edited_since, true);
  await signUp('afterEdit', { email: 'apres-modif@test.fr' });
  await call('POST', url + '/applications', { who: 'afterEdit', body: { message } });
  assert.equal((await applied('afterEdit')).edited_since, false);

  // Clôturée ou trop vieille : on peut la corriger avant de la rouvrir, mais la modifier ne la rouvre pas.
  const state = async () => { const { is_open, is_expired } = (await view(url)).body; return { is_open, is_expired }; };
  await call('PATCH', url, { who: 'club', body: { is_open: false } });
  assert.equal((await edit(ad)).status, 200);
  assert.deepEqual(await state(), { is_open: false, is_expired: false });
  await call('PATCH', url, { who: 'club', body: { is_open: true } });
  await db.query("UPDATE ads SET open_until = now() - INTERVAL '1 minute' WHERE id = $1", [adId]);
  assert.equal((await edit(changes)).status, 200);
  assert.deepEqual(await state(), { is_open: false, is_expired: true });

  // Retirée par un admin : le club ne peut plus y toucher.
  await call('PATCH', '/admin/ads/' + adId, { who: 'admin', body: { is_open: false, reason: 'Essai de retrait.' } });
  assert.equal((await edit(ad)).status, 403);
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
  assert.equal((await view(url)).body.my_application, null);

  // Un autre club ne voit rien et ne peut rien changer.
  assert.equal((await call('GET', `${url}/applications`, { who: 'otherClub' })).status, 404);
  assert.equal((await call('PATCH', `/applications/${sent.body.id}`, { who: 'otherClub', body: { status: 'rejected' } })).status, 404);
  assert.equal((await call('PATCH', url, { who: 'otherClub', body: { is_open: false } })).status, 404);

  // Le contact passe par la messagerie après acceptation. Les coordonnées restent privées.
  const received = await call('GET', `${url}/applications`, { who: 'club' });
  assert.ok(!('email' in received.body[0]) && !('phone' in received.body[0]));
  assert.equal((await call('GET', '/my/applications', { who: 'player' })).body[0].club_email, undefined);
  assert.equal((await call('PATCH', `/applications/${sent.body.id}`, { who: 'club', body: { status: 'accepted' } })).status, 200);
  const mine = (await call('GET', '/my/applications', { who: 'player' })).body[0];
  assert.equal(mine.status, 'accepted');
  assert.ok(!('club_email' in mine));

  // Les listes écrivent la division et le poste en entier, pas seulement leur sigle (R2, BU), et disent quelle équipe recrute.
  const full = { division_label: 'Régional 2', position: 'Buteur', team_kind: 'men' };
  const pick = item => ({ division_label: item.division_label, position: item.position, team_kind: item.team_kind });
  assert.deepEqual(pick(mine), full);
  assert.deepEqual(pick((await call('GET', '/my/ads', { who: 'club' })).body.find(item => item.id === created.body.id)), full);
  assert.deepEqual(pick((await search('/ads')).find(item => item.id === created.body.id)), full);

  // Annonce clôturée : absente de la recherche, plus de candidature possible.
  assert.equal((await call('PATCH', url, { who: 'club', body: { is_open: false } })).status, 200);
  assert.ok((await search('/ads')).every(item => item.id !== created.body.id));
  people.second = (await call('POST', '/auth/login', { body: { email: 'joel@mercasport.example', password: 'mercasport' } })).cookie;
  assert.equal((await call('POST', `${url}/applications`, { who: 'second', body: { message } })).status, 409);
});

test('profil : les coordonnées changent sans remplacer le CV sportif', async () => {
  const midfield = { ...playerProfile, position_code: 'MC', foot: 'Gauche', bio: 'Milieu.' };
  const saved = await saveProfile('player', midfield);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.profile.position_code, 'MC');
  assert.equal((await saveProfile('player', { ...midfield, position_code: 'XX' })).status, 400);
  const contact = { first_name: 'Léa', last_name: 'Martin', city: 'Colmar', phone: '0612345678' };
  const changed = await call('PATCH', '/profile', { who: 'player', body: { ...contact, sport_code: 'basket', position_code: 'PV', bio: 'Ancien formulaire' } });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.profile.phone, contact.phone);
  assert.equal(changed.body.profile.position_code, 'MC');
  assert.equal(changed.body.profile.bio, 'Milieu.');
  const cv = await call('GET', '/onboarding?sport=football', { who: 'player' });
  assert.deepEqual(cv.body.profile, saved.body.profile);
  assert.equal((await call('PATCH', '/profile', { body: contact })).status, 401);
  const renamed = await call('PATCH', '/profile', { who: 'club', body: { ...clubProfile, description: 'Un club sympa.' } });
  assert.equal(renamed.body.profile.description, 'Un club sympa.');
  assert.equal(renamed.body.profile.status, 'approved');   // ni le nom ni le site n'ont changé
});

test('sports : les postes et les divisions restent dans leur sport', async () => {
  const sports = (await call('GET', '/sports', { who: 'player' })).body;
  assert.deepEqual(sports.map(sport => sport.code), ['football', 'basket', 'volley', 'handball']);
  for (const sport of sports) {
    const ads = await search('/ads?sport=' + sport.code);
    assert.equal(ads.length, sport.open_ads);
    assert.ok(sport.positions.length >= 5 && sport.divisions.length >= 5);
  }
  // Un pivot au football, une division de handball au basket : refusés.
  const basket = { ...ad, sport_code: 'basket', position_code: 'PV', division: 'PN' };
  await signUp('basketClub', { ...club, email: 'basket@test.fr', name: 'AS du Parc Ouest', sport_code: 'basket', division: 'R2' });
  assert.equal((await review('basket@test.fr', 'approved')).status, 200);
  assert.equal((await call('POST', '/ads', { who: 'club', body: basket })).status, 403);
  assert.equal((await call('POST', '/ads', { who: 'club', body: { ...ad, position_code: 'PV' } })).status, 400);
  assert.equal((await call('POST', '/ads', { who: 'basketClub', body: { ...basket, division: 'EXC' } })).status, 400);
  // Même en écrivant directement dans la base.
  await assert.rejects(db.query(`INSERT INTO ads (club_id, sport_code, position_code, division, title, description)
    VALUES (1, 'football', 'PV', 'R1', 'Titre', 'Texte')`));
  // Au basket, le pied fort n'a pas de sens : il est ignoré.
  const created = await call('POST', '/ads', { who: 'basketClub', body: { ...basket, foot: 'Gauche' } });
  assert.equal(created.status, 201);
  assert.equal((await view('/ads/' + created.body.id)).body.foot, null);
  assert.equal((await call('POST', `/ads/${created.body.id}/applications`, { who: 'player', body: { message } })).status, 409);
  // Le nouveau CV de volley n'efface ni le poste ni les saisons au football.
  const original = (await call('GET', '/onboarding?sport=football', { who: 'player' })).body.profile;
  const { body: { profile: before } } = await saveProfile('player', { ...original, additional_positions: ['AG', 'AD', 'MOC'] });
  assert.deepEqual(before.additional_positions, ['AG', 'AD', 'MOC']);
  const volley = { ...playerProfile, sport_code: 'volley', position_code: 'LI', hand: 'Droite', foot: undefined,
    bio: 'Présentation de volley', seasons: [{ year: 2025, club: 'Volley du Rhin', division: 'R1', stats: { matches: 4 } }] };
  assert.equal((await saveProfile('player', { ...volley, sport_code: undefined })).status, 400);
  assert.equal((await saveProfile('player', { ...volley, foot: 'Droit' })).status, 400);
  const saved = await saveProfile('player', volley);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.profile.sport_code, 'volley');
  assert.equal(saved.body.profile.foot, null);
  assert.deepEqual(saved.body.sports, ['football', 'volley']);
  const football = (await call('GET', '/onboarding?sport=football', { who: 'player' })).body.profile;
  assert.deepEqual(football, before);
  // Le club de foot ne reçoit pas le dernier CV saisi si c'était un autre sport.
  const otherAd = await call('POST', '/ads', { who: 'club', body: ad });
  const url = `/ads/${otherAd.body.id}/applications`;
  assert.equal((await call('POST', url, { who: 'player', body: { message } })).status, 201);
  const [application] = (await call('GET', url, { who: 'club' })).body;
  assert.equal(application.sport_code, 'football');
  assert.deepEqual(application.cv.additional_positions, ['Ailier gauche', 'Ailier droit', 'Milieu offensif']);
  assert.deepEqual(application.cv.seasons, playerProfile.seasons);
  assert.doesNotMatch(JSON.stringify(application), /Volley du Rhin|Présentation de volley/);
});

test('mode démo : le site le dit seulement en démo', async () => {
  // Le bas de page affiche « annonces fictives » seulement si /site répond demo: true.
  assert.equal((await call('GET', '/site')).body.demo, false);
  const demo = await new Promise(resolve => { const s = createApp(db, { demo: true }).listen(0, () => resolve(s)); });
  const response = await fetch(`http://localhost:${demo.address().port}/site`);
  assert.equal((await response.json()).demo, true);
  demo.closeAllConnections(); demo.close();
});

test('données de démo : aucun ancien nom de club de football', async () => {
  const { rows } = await db.query('SELECT name FROM clubs');
  const old = ['Hégenheim', 'Strasbourg SUC', 'Colmar', 'Saint-Louis', 'Robertsau', 'Ittenheim', 'Mulhouse',
    'Truchtersheim', 'Belfort', 'Hirsingue', 'Huningue', 'AS Thomas', 'Coteaux'];
  for (const { name } of rows) assert.ok(old.every(word => !name.includes(word)), name);
});

async function accountCount(email) {
  const { rows } = await db.query('SELECT count(*)::int AS n FROM mercasport_v2.accounts WHERE email = $1', [email]);
  return rows[0].n;
}

test('inscription : lien de 30 minutes, adresse seule en attente, ouverture sans consommation', async () => {
  const email = 'nouveau@test.fr';
  const request = await requestLink(' Nouveau@test.fr ', 'fr', 'offre.html?id=1');
  assert.equal(request.status, 202);
  assert.deepEqual(request.body, { ok: true });
  assert.equal(request.cookie, undefined);
  const mail = sent.findLast(item => item.to === email);
  assert.match(mail.subject, /confirme/i);
  assert.match(mail.text, /30 minutes/);
  assert.match(mail.text, /\/verifier-email\.html\?inscription=1&retour=offre\.html%3Fid%3D1#[a-f0-9]{64}/);
  const token = lastToken(email);
  const { rows } = await db.query(`SELECT encode(token_digest, 'hex') AS digest,
    extract(epoch FROM expires_at - requested_at)::int AS seconds
    FROM mercasport_v2.pending_email_registrations WHERE email = $1`, [email]);
  assert.deepEqual(rows, [{ digest: createHash('sha256').update(token).digest('hex'), seconds: 1800 }]);
  assert.equal((await verify(token)).status, 400); // réservé au changement d'adresse
  for (let i = 0; i < 2; i++) {
    const checked = await checkLink(token);
    assert.equal(checked.status, 200);
    assert.deepEqual(checked.body, { email });
    assert.equal(checked.cookie, undefined);
  }
  assert.equal(await accountCount(email), 0);
  assert.equal((await login(email, player.password)).status, 401);
});

test('inscription : seul le dernier lien non expiré permet de choisir le mot de passe, une seule fois', async () => {
  const email = 'verif@test.fr';
  assert.equal((await checkLink('abc')).status, 400);
  assert.equal((await finish(undefined)).status, 400);
  assert.equal((await requestLink(email, 'en', 'https://exemple.fr')).status, 202);
  assert.match(sent.at(-1).subject, /confirm your email/i);
  assert.match(sent.at(-1).text, /verifier-email\.html\?inscription=1#/);
  assert.doesNotMatch(sent.at(-1).text, /exemple\.fr/);
  const first = lastToken(email);
  assert.equal((await requestLink(email)).status, 202);
  const second = lastToken(email);
  assert.notEqual(second, first);
  assert.equal((await checkLink(first)).status, 400);
  assert.equal((await finish(first)).status, 400);
  await db.query(`UPDATE mercasport_v2.pending_email_registrations
    SET requested_at = now() - interval '31 minutes', expires_at = now() - interval '1 minute'
    WHERE email = $1`, [email]);
  assert.equal((await checkLink(second)).status, 400);
  assert.equal((await finish(second)).status, 400);
  assert.equal(await accountCount(email), 0);

  assert.equal((await requestLink(email)).status, 202);
  const token = lastToken(email);
  assert.equal((await finish(token, 'admin')).status, 400);
  for (const password of [null, 'A1!bcdefg', ' '.repeat(10), 'A1!' + 'a'.repeat(198),
    'uniquement1!', 'UNIQUEMENT1!', 'SansChiffre!', 'SansSymbole1', 'Sans Symbole1', 'MotDePasse1\t']) {
    const invalid = await finish(token, 'player', password);
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.field, 'password');
  }
  assert.equal(await accountCount(email), 0);
  const done = await finish(token);
  assert.equal(done.status, 201);
  assert.match(done.fullCookie, /HttpOnly/);
  assert.match(done.fullCookie, /SameSite=Strict/);
  assert.equal((await checkLink(token)).status, 400);
  const replay = await finish(token, 'club');
  assert.equal(replay.status, 400);
  assert.equal(replay.cookie, undefined);
  assert.equal(await accountCount(email), 1);
});

test('mot de passe : accents, symboles et longueur sans troncature à la connexion', async () => {
  const email = 'longueur@test.fr';
  const secret = 'Été1!' + '🏀'.repeat(195);
  await createAccount('longueur', { email, password: secret });
  assert.equal((await login(email, secret)).status, 200);
  assert.equal((await login(email, secret + 'a')).status, 401);
  const result = await call('PATCH', '/auth/password', { who: 'longueur',
    body: { current_password: secret, password: 'Équipe2026!' } });
  assert.equal(result.status, 200);
  // Les comptes antérieurs continuent de fonctionner.
  assert.equal((await login('thomas@mercasport.example', 'mercasport')).status, 200);
});

test('inscription : si la session échoue, aucun compte créé et le lien reste utilisable', async t => {
  const email = 'reprise@test.fr';
  assert.equal((await requestLink(email)).status, 202);
  const token = lastToken(email);
  // Simule une panne après création du compte, avant la validation de la transaction.
  const log = t.mock.method(console, 'error', () => {});
  await db.exec('ALTER TABLE sessions ADD CONSTRAINT panne_session CHECK (false) NOT VALID');
  try {
    const failed = await finish(token);
    assert.equal(failed.status, 500);
    assert.equal(failed.cookie, undefined);
    assert.ok(log.mock.calls.some(entry => entry.arguments.includes('23514')));
  } finally {
    await db.exec('ALTER TABLE sessions DROP CONSTRAINT panne_session');
  }
  assert.equal(await accountCount(email), 0);
  assert.equal((await checkLink(token)).status, 200);
  assert.equal((await finish(token)).status, 201);
  assert.equal(await accountCount(email), 1);
});

test('profil incomplet : connexion possible, candidature et publication après la saisie de la fiche', async () => {
  assert.equal((await saveProfile(undefined, playerProfile)).status, 401);
  assert.equal((await saveProfile('admin', playerProfile)).status, 403);
  for (const role of ['player', 'club']) {
    const email = role + '-incomplet@test.fr';
    const who = role + 'Incomplete';
    await createAccount(who, { email, role });
    const me = (await call('GET', '/auth/me', { who })).body;
    assert.equal(me.role, role);
    assert.equal(me.verified, true);
    assert.equal(me.incomplete, true);
    assert.equal(me.profile, null);
    const back = await login(email, player.password);
    assert.equal(back.status, 200);
    people[who] = back.cookie;
    assert.equal((await call('GET', '/onboarding', { who })).body.profile, null);
  }
  const apply = () => call('POST', '/ads/1/applications', { who: 'playerIncomplete', body: { message } });
  const publish = () => call('POST', '/ads', { who: 'clubIncomplete', body: ad });
  assert.equal((await call('GET', '/ads/1', { who: 'playerIncomplete' })).status, 200);
  assert.equal((await apply()).status, 403);
  assert.equal((await publish()).status, 403);
  assert.equal((await saveProfile('playerIncomplete', { ...playerProfile, first_name: ' ' })).status, 400);
  assert.equal((await saveProfile('playerIncomplete', playerProfile)).status, 200);
  assert.equal((await saveProfile('clubIncomplete', { ...clubForm(), name: 'FC de la Plaine' })).status, 200);
  const me = (await call('GET', '/auth/me', { who: 'clubIncomplete' })).body;
  assert.equal(me.incomplete, false);
  assert.equal(me.profile.status, 'pending');
  assert.equal((await apply()).status, 201);
  assert.equal((await publish()).status, 201);
});

test('mot de passe oublié : même réponse, lien d’1 h, une seule fois, sessions fermées', async () => {
  await signUp('forgot', { email: 'oubli@test.fr' });
  const count = sent.length;
  const unknown = await call('POST', '/auth/forgot-password', { body: { email: 'personne@test.fr' } });
  const known = await call('POST', '/auth/forgot-password', { body: { email: ' Oubli@test.fr ' } });
  assert.equal(unknown.status, 200);
  assert.deepEqual(unknown.body, known.body);           // rien ne dit si le compte existe
  assert.equal(sent.length, count + 1);                 // seul le vrai compte reçoit un e-mail
  assert.match(sent.at(-1).text, /\/nouveau-mot-de-passe\.html#[a-f0-9]{64}/);
  const token = lastToken('oubli@test.fr');
  const hours = await hoursLeft('oubli@test.fr');
  assert.ok(hours.some(value => value > 0.9 && value <= 1), String(hours));

  const reset = password => call('POST', '/auth/reset-password', { body: { token, password } });
  assert.equal((await reset('court')).status, 400);     // refusé, mais le lien reste valable
  assert.equal((await reset('SansSymbole1')).status, 400);
  assert.equal((await reset('Nouveau-secret1')).status, 200);
  assert.equal((await reset('Encore-un-autre2')).status, 400);                 // déjà utilisé
  assert.equal((await call('GET', '/auth/me', { who: 'forgot' })).body, null); // sessions fermées
  assert.equal((await login('oubli@test.fr', player.password)).status, 401);
  assert.equal((await login('oubli@test.fr', 'Nouveau-secret1')).status, 200);

  // Un lien expiré est refusé.
  await call('POST', '/auth/forgot-password', { body: { email: 'oubli@test.fr' } });
  await expire('oubli@test.fr');
  const late = await call('POST', '/auth/reset-password', { body: { token: lastToken('oubli@test.fr'), password: 'Trop-tard-1234' } });
  assert.equal(late.status, 400);
  assert.equal((await call('POST', '/auth/forgot-password', { body: { email: 'pasunmail' } })).status, 400);
});

test('changer de mot de passe : l’ancien est demandé, les autres sessions sont fermées', async () => {
  await signUp('here', { email: 'change@test.fr' });
  people.elsewhere = (await login('change@test.fr', player.password)).cookie;
  await call('POST', '/auth/forgot-password', { body: { email: 'change@test.fr' } });
  const pendingReset = lastToken('change@test.fr');

  const change = (who, body) => call('PATCH', '/auth/password', { who, body });
  assert.equal((await change(undefined, { current_password: player.password, password: 'Nouveau-secret1' })).status, 401);
  const wrong = await change('here', { current_password: 'pas-le-bon-mot', password: 'Nouveau-secret1' });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.field, 'current_password');
  assert.equal((await change('here', { current_password: player.password, password: 'court' })).status, 400);
  assert.equal((await change('here', { current_password: player.password, password: 'sansmajuscule1!' })).status, 400);
  assert.equal((await change('here', { current_password: player.password, password: 'Nouveau-secret1' })).status, 200);

  assert.notEqual((await call('GET', '/auth/me', { who: 'here' })).body, null);     // celle-ci reste ouverte
  assert.equal((await call('GET', '/auth/me', { who: 'elsewhere' })).body, null);   // les autres sont fermées
  assert.equal((await login('change@test.fr', 'Nouveau-secret1')).status, 200);
  // Un lien « mot de passe oublié » demandé avant ne sert plus.
  const old = await call('POST', '/auth/reset-password', { body: { token: pendingReset, password: 'Autre-secret-1' } });
  assert.equal(old.status, 400);
});

test('changer d’e-mail : la nouvelle adresse est vérifiée avant de remplacer l’ancienne', async () => {
  await signUp('mover', { email: 'ancien@test.fr' });
  const change = (who, body) => call('PATCH', '/auth/email', { who, body });
  assert.equal((await change(undefined, { email: 'x@test.fr', password: player.password })).status, 401);
  assert.equal((await change('mover', { email: 'x@test.fr', password: 'pas-le-bon-mot' })).status, 400);
  assert.equal((await change('mover', { email: 'club@test.fr', password: player.password })).status, 409);
  assert.equal((await change('mover', { email: 'ancien@test.fr', password: player.password })).status, 400);
  assert.equal((await change('mover', { email: 'Nouveau-Mail@test.fr', password: player.password })).status, 200);

  assert.equal(sent.at(-1).to, 'nouveau-mail@test.fr');
  assert.equal((await call('GET', '/auth/me', { who: 'mover' })).body.email, 'ancien@test.fr');   // pas encore
  const token = lastToken('nouveau-mail@test.fr');
  assert.equal((await checkLink(token)).status, 400);
  assert.equal((await verify(token)).status, 200);
  assert.equal((await verify(token)).status, 400);
  assert.equal((await verify('abc')).status, 400);
  assert.equal((await call('POST', '/auth/verify-email', { body: {} })).status, 400);
  const me = (await call('GET', '/auth/me', { who: 'mover' })).body;
  assert.equal(me.email, 'nouveau-mail@test.fr');
  assert.equal(me.verified, true);
  assert.equal((await login('nouveau-mail@test.fr', player.password)).status, 200);
  assert.equal((await login('ancien@test.fr', player.password)).status, 401);
});

// Le client ne contacte que le serveur local. Les appels du transport peuvent ainsi être simulés séparément.
const localFetch = globalThis.fetch;
async function registerWithTransport(email, options, retour) {
  const app = await new Promise(resolve => {
    const s = createApp(db, options).listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const response = await localFetch(`http://127.0.0.1:${app.address().port}/auth/register`, {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', 'Accept-Language': 'fr' },
      body: JSON.stringify({ email, retour }),
    });
    await response.json();
    return response.status;
  } finally {
    app.closeAllConnections(); app.close();
  }
}

test('e-mails : lien dans le terminal en local, échec explicite et réessai possible en cas de panne', async () => {
  const printed = [];
  const { log, error } = console;
  console.log = console.error = (...args) => printed.push(args.join(' '));
  try {
    assert.equal(await registerWithTransport('terminal@test.fr'), 202);
    assert.equal(await registerWithTransport('panne@test.fr', { sendMail: async () => { throw new Error('Brevo injoignable'); } }), 503);
  } finally {
    Object.assign(console, { log, error });
  }
  assert.ok(printed.some(line => line.includes('terminal@test.fr') && /verifier-email\.html\?inscription=1#/.test(line)), printed.join('\n'));
  assert.ok(printed.some(line => line.startsWith('E-mail non envoyé')));
  assert.doesNotMatch(printed.join('\n'), /Brevo injoignable|panne@test\.fr/);
  assert.equal(await userIdOf('panne@test.fr'), undefined);
  assert.equal((await requestLink('panne@test.fr')).status, 202);
  assert.equal((await checkLink(lastToken('panne@test.fr'))).status, 200);
});

test('Gmail simulé : refus, renvoi, lien de 30 minutes et choix du mot de passe', async t => {
  t.after(clearMailConfig);
  Object.assign(process.env, {
    REGISTRATION_MAIL_PROVIDER: 'gmail', APP_URL: 'https://test.example',
    GMAIL_FROM: 'mercasport.contact@gmail.com', GMAIL_CLIENT_ID: 'client-fictif',
    GMAIL_CLIENT_SECRET: 'secret-fictif', GMAIL_REFRESH_TOKEN: 'renouvellement-fictif',
  });
  const messages = [];
  const gmail = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.method, 'POST');
    if (String(url) === 'https://oauth2.googleapis.com/token') {
      return Response.json({ access_token: 'fictif', token_type: 'Bearer', expires_in: 3600 });
    }
    assert.equal(String(url), 'https://gmail.googleapis.com/gmail/v1/users/mercasport.contact%40gmail.com/messages/send');
    const mime = Buffer.from(JSON.parse(options.body).raw, 'base64url').toString('utf8');
    const [headers, body] = mime.split(/\r?\n\r?\n/);
    messages.push({ headers, text: Buffer.from(body, 'base64').toString('utf8') });
    if (messages.length === 1) return Response.json({ error: 'refus-fictif' }, { status: 403 });
    return Response.json({ id: 'fake' });
  });
  const errors = t.mock.method(console, 'error', () => {});
  const terminal = t.mock.method(console, 'log', () => {});
  const email = 'inscription-gmail@example.org';
  assert.equal(await registerWithTransport(email), 503);
  assert.equal(await accountCount(email), 0);
  assert.equal(messages.length, 1);
  assert.equal(await registerWithTransport(email, {}, 'offre.html?id=1'), 202);
  assert.equal(messages.length, 2);
  assert.equal(terminal.mock.callCount(), 0);
  const logs = errors.mock.calls.map(entry => entry.arguments.join(' ')).join('\n');
  assert.match(logs, /^E-mail non envoyé/);
  assert.doesNotMatch(logs, /fictif|example\.org|verifier-email|[a-f0-9]{64}/);

  // La démo doit rester sans réseau, même si toutes les variables de Gmail sont présentes.
  const calls = gmail.mock.callCount();
  assert.equal(await registerWithTransport('demo-gmail@example.org', { demo: true }), 202);
  assert.equal(gmail.mock.callCount(), calls);
  assert.ok(terminal.mock.calls.some(entry => entry.arguments.join(' ').includes('http://localhost:3000/verifier-email.html?inscription=1#')));
  gmail.mock.restore();

  const { headers, text } = messages[1];
  assert.match(headers, /^From: .*mercasport\.contact@gmail\.com/m);
  assert.match(headers, /^To: <?inscription-gmail@example\.org>?$/m);
  assert.match(text, /30 minutes/);
  assert.match(text, /Choisis ensuite ton mot de passe/);
  const token = text.match(/https:\/\/test\.example\/verifier-email\.html\?inscription=1&retour=offre\.html%3Fid%3D1#([a-f0-9]{64})/)?.[1];
  assert.ok(token);
  const { rows } = await db.query(`SELECT extract(epoch FROM expires_at - requested_at)::int AS seconds
    FROM mercasport_v2.pending_email_registrations WHERE email = $1`, [email]);
  assert.equal(rows[0].seconds, 1800);
  assert.equal((await checkLink(messages[0].text.split('#')[1].slice(0, 64))).status, 400);
  const checked = await checkLink(token);
  assert.deepEqual(checked.body, { email });
  assert.equal(checked.cookie, undefined);
  assert.equal(await accountCount(email), 0);
  const completed = await finish(token);
  assert.equal(completed.status, 201);
  assert.ok(completed.cookie);
  assert.equal(await accountCount(email), 1);
  assert.equal((await checkLink(token)).status, 400);
});

test('Brevo reçoit le bon destinataire et le lien de 30 minutes sans exposer la clé', async t => {
  const capture = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 201 }));
  try {
    process.env.APP_URL = 'https://test.example/';
    process.env.MAIL_FROM = 'contact@test.example';
    process.env.BREVO_API_KEY = 'cle-fictive-du-test';
    const token = 'a'.repeat(64);
    const send = createMailer();
    assert.equal(await send('registration', 'joueur@example.org', token, 'fr'), true);
    assert.equal(capture.mock.callCount(), 1);
    const [url, options] = capture.mock.calls[0].arguments;
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['api-key'], process.env.BREVO_API_KEY);
    const message = JSON.parse(options.body);
    assert.equal(message.sender.email, 'contact@test.example');
    assert.deepEqual(message.to, [{ email: 'joueur@example.org' }]);
    assert.match(message.textContent, /30 minutes/);
    assert.ok(message.textContent.includes('https://test.example/verifier-email.html?inscription=1#' + token));
    assert.ok(!options.body.includes(process.env.BREVO_API_KEY));
  } finally {
    clearMailConfig();
  }
});

test('e-mails : envoyés dans la langue de la page', async () => {
  await signUp('langue', { email: 'langue@test.fr' });
  for (const [lang, subject] of [['en', 'Choose a new password'], ['fr', 'Choisis un nouveau mot de passe'], ['de', 'Choisis un nouveau mot de passe']]) {
    await call('POST', '/auth/forgot-password', { body: { email: 'langue@test.fr' }, lang });
    assert.equal(sent.at(-1).subject, subject);
    assert.match(sent.at(-1).text, /nouveau-mot-de-passe\.html#[a-f0-9]{64}/);
  }
});

// ----- Étape 3 : clubs vérifiés, espace admin, signalements, blocage -----

// Les endroits du site où cette annonce apparaît : recherche, page du club, détail, compteur du sport.
async function placesOf(adId, clubId) {
  const count = async () => (await call('GET', '/sports', { who: 'player' })).body.find(sport => sport.code === 'volley').open_ads;
  return {
    search: (await search('/ads')).some(item => item.id === adId),
    club: (await view(`/clubs/${clubId}/ads`)).status,
    detail: (await view('/ads/' + adId)).status,
    count: await count(),
  };
}
const volleyAd = { sport_code: 'volley', position_code: 'LI', division: 'R1', team_kind: 'women', title: 'Libéro pour la R1', description: ad.description };

test('club en attente : il prépare ses annonces, mais personne ne les voit avant sa validation', async () => {
  await signUp('newClub', { ...club, email: 'attente@test.fr', name: 'Volley Attente', sport_code: 'volley', division: 'R1' });
  const me = (await call('GET', '/auth/me', { who: 'newClub' })).body;
  assert.equal(me.profile.status, 'pending');
  assert.equal(me.profile.website, 'https://www.fc-test.fr/');
  const before = await placesOf(0, 0);

  const adId = (await call('POST', '/ads', { who: 'newClub', body: volleyAd })).body.id;
  assert.deepEqual(await placesOf(adId, me.profile.id), { search: false, club: 404, detail: 404, count: before.count });
  assert.equal((await call('GET', '/ads/' + adId, { who: 'player' })).status, 404);
  assert.equal((await call('GET', '/ads/' + adId, { who: 'otherClub' })).status, 404);
  assert.equal((await call('POST', `/ads/${adId}/applications`, { who: 'player', body: { message } })).status, 404);
  assert.equal((await call('POST', `/ads/${adId}/reports`, { who: 'player', body: { reason: 'fake' } })).status, 404);
  // Lui la relit, et l'admin aussi.
  const own = await call('GET', '/ads/' + adId, { who: 'newClub' });
  assert.equal(own.status, 200);
  assert.equal(own.body.is_visible, false);
  assert.equal((await call('GET', '/ads/' + adId, { who: 'admin' })).status, 200);

  // Refusé : toujours invisible, et le club lit la raison. Elle est obligatoire.
  assert.equal((await review('attente@test.fr', 'rejected', { note: '' })).status, 400);
  assert.equal((await review('attente@test.fr', 'rejected')).status, 200);
  assert.equal((await call('GET', '/auth/me', { who: 'newClub' })).body.profile.review_note, 'Site introuvable.');
  assert.equal((await view('/ads/' + adId)).status, 404);

  // Il corrige sa fiche : nouvelle demande. Validé : l'annonce apparaît partout.
  const fixed = { ...clubProfile, name: 'Volley Attente', website: 'https://volley-attente.fr' };
  assert.equal((await call('PATCH', '/profile', { who: 'newClub', body: fixed })).body.profile.status, 'pending');
  assert.equal((await review('attente@test.fr', 'approved')).status, 200);
  assert.deepEqual(await placesOf(adId, me.profile.id), { search: true, club: 200, detail: 200, count: before.count + 1 });

  // Il prend le nom d'un autre club : retour en vérification, l'annonce disparaît.
  const stolen = await call('PATCH', '/profile', { who: 'newClub', body: { ...fixed, name: 'Racing des Quais' } });
  assert.equal(stolen.body.profile.status, 'pending');
  assert.equal((await view('/ads/' + adId)).status, 404);
});

test('validation : refusée si la fiche a changé depuis que l’admin l’a lue', async () => {
  await signUp('fast', { ...club, email: 'rapide@test.fr', name: 'Nom Honnête' });
  assert.equal((await review('rapide@test.fr', 'approved', { name: 'Ancien nom' })).status, 409);
  assert.equal((await call('GET', '/auth/me', { who: 'fast' })).body.profile.status, 'pending');
});

test('inscription d’un club : contact et site demandés, liens dangereux refusés', async () => {
  await createAccount('clubCheck', { role: 'club', email: 'autre-club@test.fr' });
  const firstProfile = { ...clubForm(), name: 'Autre club' };
  const register = changes => saveProfile('clubCheck', { ...firstProfile, ...changes });
  for (const changes of [{ contact_name: '' }, { contact_role: '' }, { website: '' }, { website: 'monclub' },
    { website: 'javascript:alert(1)' }, { website: 'ftp://club.fr' }, { website: 'https://moi:secret@club.fr' }]) {
    assert.equal((await register(changes)).status, 400, JSON.stringify(changes));
  }
  // On ne choisit ni son statut ni son rôle.
  assert.equal((await register({ status: 'approved', is_blocked: false })).status, 400);
  assert.equal((await register({ role: 'admin' })).status, 400);
  assert.equal((await register({})).status, 200);
  const { rows } = await db.query("SELECT clubs.status, users.role FROM clubs JOIN users ON users.id = clubs.user_id WHERE users.email = 'autre-club@test.fr'");
  assert.deepEqual(rows, [{ status: 'pending', role: 'club' }]);
});

test('espace admin : fermé aux visiteurs, aux joueurs et aux clubs', async () => {
  const routes = [['GET', '/clubs?status=pending'], ['PATCH', '/clubs/1', { status: 'approved', name: 'x', website: 'x' }],
    ['GET', '/reports'], ['PATCH', '/reports/1', { is_handled: true }], ['PATCH', '/ads/1', { is_open: false }],
    ['GET', '/accounts'], ['PATCH', '/accounts/1', { is_blocked: true }]];
  for (const [method, route, body] of routes) {
    assert.equal((await call(method, '/admin' + route, { body })).status, 401, route);
    assert.equal((await call(method, '/admin' + route, { who: 'player', body })).status, 403, route);
    assert.equal((await call(method, '/admin' + route, { who: 'club', body })).status, 403, route);
  }
  assert.equal((await call('GET', '/admin/reports', { who: 'admin' })).status, 200);
  // Un admin ne publie pas et ne postule pas.
  assert.equal((await call('POST', '/ads', { who: 'admin', body: ad })).status, 403);
  assert.equal((await call('POST', '/ads/1/applications', { who: 'admin', body: { message } })).status, 403);
});

test('commande admin:create : un compte joueur ne devient pas admin, la relancer redonne un lien', async () => {
  await assert.rejects(createAdmin(db, 'lea@test.fr'), /déjà un compte/);
  await assert.rejects(createAdmin(db, 'pasunmail'));
  assert.match(await createAdmin(db, 'admin@test.fr'), /nouveau-mot-de-passe\.html#[a-f0-9]{64}$/);
  const { rows } = await db.query("SELECT count(*)::int AS admins FROM users WHERE role = 'admin'");
  assert.equal(rows[0].admins, 1);
});

test('signaler, puis retirer l’annonce : le club ne peut pas la rouvrir', async () => {
  const adId = (await call('POST', '/ads', { who: 'club', body: ad })).body.id;
  const report = (who, body) => call('POST', `/ads/${adId}/reports`, { who, body });
  assert.equal((await report(undefined, { reason: 'fake' })).status, 401);
  assert.equal((await report('player', { reason: 'nimporte' })).status, 400);
  assert.equal((await report('player', { reason: 'scam', details: 'On m’a demandé de l’argent.' })).status, 201);
  assert.equal((await report('player', { reason: 'scam' })).status, 409);
  const listed = (await call('GET', '/admin/reports', { who: 'admin' })).body.find(item => item.ad_id === adId);
  assert.equal(listed.reporter, 'lea@test.fr');
  assert.equal(listed.club, 'FC Test');

  assert.equal((await call('PATCH', '/admin/ads/' + adId, { who: 'admin', body: { is_open: false, reason: 'Essai de retrait.' } })).status, 200);
  assert.ok((await search('/ads')).every(item => item.id !== adId));
  assert.equal((await call('PATCH', '/ads/' + adId, { who: 'club', body: { is_open: true } })).status, 403);
  assert.ok((await call('GET', '/admin/reports', { who: 'admin' })).body.every(item => item.ad_id !== adId)); // classé
  assert.equal((await call('PATCH', '/admin/ads/' + adId, { who: 'admin', body: { is_open: true } })).status, 200);
  assert.ok((await search('/ads')).some(item => item.id === adId));
});

// ----- La page d'un club, et « Signaler ce club » -----

const demoClub = async name => (await db.query('SELECT id::text FROM clubs WHERE name = $1', [name])).rows[0].id;
const clubReports = async clubId => (await call('GET', '/admin/reports', { who: 'admin' })).body.filter(item => String(item.club_id) === clubId);

test('page d’un club : nom, ville, présentation et sports, mais jamais le contact ni le site', async () => {
  const ill = await demoClub('Omnisports de l\'Ill');
  const { status, body } = await call('GET', '/clubs/' + ill, { who: 'player' });
  assert.equal(status, 200);
  // La liste exacte : une information de vérification ajoutée par erreur ferait échouer ce test.
  assert.deepEqual(Object.keys(body).sort(), ['city', 'description', 'id', 'is_mine', 'is_visible', 'name', 'sports']);
  assert.deepEqual([body.name, body.city, body.is_visible, body.is_mine], ['Omnisports de l\'Ill', 'Strasbourg', true, false]);
  // Dans l'ordre des onglets, et sans le football : ce club n'y a ni équipe ni annonce.
  assert.deepEqual(body.sports, [
    { code: 'basket', label: 'Basket', open_ads: 2 }, { code: 'volley', label: 'Volley', open_ads: 2 }, { code: 'handball', label: 'Handball', open_ads: 3 },
  ]);
  assert.equal((await view('/clubs/abc')).status, 400);
  assert.equal((await view('/clubs/999999')).status, 404);
});

test('page d’un club en attente : lui et l’admin la voient, les autres non ; un sport sans annonce y est', async () => {
  await signUp('pageClub', { ...club, email: 'page-club@test.fr', name: 'Volley Page', sport_code: 'volley', division: 'R1' });
  const { profile } = (await call('GET', '/auth/me', { who: 'pageClub' })).body;
  const page = async who => (await call('GET', '/clubs/' + profile.id, { who }));
  const seen = async () => Promise.all(['player', 'otherClub', 'pageClub', 'admin'].map(async who => (await page(who)).status));
  assert.deepEqual(await seen(), [404, 404, 200, 200]);
  const own = (await page('pageClub')).body;
  assert.deepEqual([own.is_visible, own.is_mine], [false, true]);
  assert.deepEqual(own.sports, [{ code: 'volley', label: 'Volley', open_ads: 0 }]);
  assert.equal((await call('POST', `/clubs/${profile.id}/reports`, { who: 'player', body: { reason: 'fake' } })).status, 404);

  assert.equal((await review('page-club@test.fr', 'approved')).status, 200);
  assert.deepEqual(await seen(), [200, 200, 200, 200]);
  assert.deepEqual((await page('player')).body.sports, own.sports);

  // Bloqué : la page disparaît, sauf pour l'admin.
  await db.query("UPDATE users SET is_blocked = true WHERE email = 'page-club@test.fr'");
  assert.deepEqual([(await page('player')).status, (await page('admin')).status], [404, 200]);
});

test('signaler un club : une fois tant que l’admin n’a pas répondu, et de nouveau ensuite', async () => {
  const clubId = await demoClub('Volley des Remparts');
  const report = (who, body) => call('POST', `/clubs/${clubId}/reports`, { who, body });
  assert.equal((await report(undefined, { reason: 'fake' })).status, 401);
  assert.equal((await report('admin', { reason: 'fake' })).status, 403);
  assert.equal((await report('player', { reason: 'nimporte' })).status, 400);
  assert.equal((await call('POST', '/clubs/999999/reports', { who: 'player', body: { reason: 'fake' } })).status, 404);
  assert.equal((await report('player', { reason: 'scam', details: 'La présentation demande de l’argent.' })).status, 201);
  assert.equal((await report('player', { reason: 'fake' })).status, 409);

  const [listed, ...others] = await clubReports(clubId);
  assert.equal(others.length, 0);
  assert.deepEqual([listed.club, listed.reason, listed.reporter, listed.ad_id], ['Volley des Remparts', 'scam', 'lea@test.fr', null]);
  const dismiss = is_handled => call('PATCH', '/admin/reports/' + listed.id, { who: 'admin', body: { is_handled } });
  assert.equal((await dismiss(true)).status, 200);
  assert.deepEqual(await clubReports(clubId), []);

  // Un club reste des années sur le site : sa présentation peut poser problème plus tard.
  assert.equal((await report('player', { reason: 'abusive' })).status, 201);
  assert.equal((await dismiss(false)).status, 409);          // l'ancien ne revient pas à côté du nouveau
  assert.equal((await clubReports(clubId)).length, 1);
});

test('effacer la présentation d’un club : l’admin seulement, et seulement le texte qu’il a lu', async () => {
  const clubId = await demoClub('Handball de la Bruche');
  await db.query('UPDATE clubs SET description = $1 WHERE id = $2', ['Texte insultant.', clubId]);
  const erase = (who, description) => call('DELETE', `/admin/clubs/${clubId}/description`, { who, body: { description, reason: 'Contenu insultant.' } });
  const shown = async () => (await view('/clubs/' + clubId)).body.description;
  await call('POST', `/clubs/${clubId}/reports`, { who: 'player', body: { reason: 'abusive' } });
  assert.equal((await clubReports(clubId))[0].description, 'Texte insultant.');

  assert.equal((await erase('player', 'Texte insultant.')).status, 403);
  assert.equal((await erase('club', 'Texte insultant.')).status, 403);
  assert.equal((await erase('admin', 'Un ancien texte.')).status, 409);
  assert.equal((await erase('admin')).status, 409);
  assert.equal(await shown(), 'Texte insultant.');
  assert.equal((await erase('admin', 'Texte insultant.')).status, 200);
  assert.equal(await shown(), '');
  // Le signalement reste à traiter : un faux club n'est pas réglé parce que son texte est effacé.
  assert.equal((await clubReports(clubId))[0].description, '');
});

test('signaler un club : dans l’export, sans commentaire après la suppression du compte, effacé avec le club', async () => {
  await signUp('reporter', { email: 'signaleur@test.fr' });
  await signUp('reported', { ...club, email: 'signale@test.fr', name: 'Club Signalé' });
  await review('signale@test.fr', 'approved');
  const clubId = await demoClub('Club Signalé');
  await call('POST', `/clubs/${clubId}/reports`, { who: 'reporter', body: { reason: 'fake', details: 'Appelez Temoinunique.' } });
  const [exported] = (await call('GET', '/my/data', { who: 'reporter' })).body.reports;
  assert.deepEqual([exported.club, exported.ad_title, exported.details], ['Club Signalé', null, 'Appelez Temoinunique.']);
  // Le club ne sait pas qui l'a signalé, ni même qu'il l'a été.
  assert.ok(!JSON.stringify((await call('GET', '/my/data', { who: 'reported' })).body).includes('Temoinunique'));

  await call('DELETE', '/account', { who: 'reporter', body: { password: player.password } });
  const kept = async () => (await db.query('SELECT user_id, reason, details FROM reports WHERE club_id = $1', [clubId])).rows;
  assert.deepEqual(await kept(), [{ user_id: null, reason: 'fake', details: '' }]);
  assert.equal((await call('DELETE', '/account', { who: 'reported', body: { password: club.password } })).status, 200);
  assert.deepEqual(await kept(), []);
});

test('signalement : l’admin lit le texte tel qu’il a été signalé, même si le club l’a changé ou si l’admin l’a effacé', async () => {
  const before = { ...ad, title: 'Envoie 80 euros', description: 'Il faut payer 80 euros au trésorier avant de venir à l’essai.' };
  const after = { ...ad, title: 'Essai gratuit', description: 'Viens faire un essai avec nous, c’est gratuit pour tout le monde.' };
  const adId = (await call('POST', '/ads', { who: 'club', body: before })).body.id;
  const seen = async () => (await call('GET', '/admin/reports', { who: 'admin' })).body.filter(item => item.ad_id === adId)
    .map(item => [item.reported_title, item.reported_text, item.title, item.description, item.edited_since]);
  await call('POST', `/ads/${adId}/reports`, { who: 'player', body: { reason: 'scam' } });
  assert.deepEqual(await seen(), [[before.title, before.description, before.title, before.description, false]]);
  assert.equal((await call('PUT', '/ads/' + adId, { who: 'club', body: after })).status, 200);
  await call('POST', `/ads/${adId}/reports`, { who: 'otherClub', body: { reason: 'other' } });
  // Chaque signalement garde le texte que la personne avait sous les yeux.
  assert.deepEqual(await seen(), [
    [before.title, before.description, after.title, after.description, true],
    [after.title, after.description, after.title, after.description, false],
  ]);

  const clubId = await demoClub('Basket Club du Ried');
  const write = description => db.query('UPDATE clubs SET description = $1 WHERE id = $2', [description, clubId]);
  const texts = async () => { const [item] = await clubReports(clubId); return [item.reported_title, item.reported_text, item.description]; };
  await write('Texte signalé.');
  await call('POST', `/clubs/${clubId}/reports`, { who: 'player', body: { reason: 'abusive' } });
  await write('Texte corrigé.');
  assert.deepEqual(await texts(), [null, 'Texte signalé.', 'Texte corrigé.']);
  await call('DELETE', `/admin/clubs/${clubId}/description`, { who: 'admin', body: { description: 'Texte corrigé.', reason: 'Contenu insultant.' } });
  assert.deepEqual(await texts(), [null, 'Texte signalé.', '']);
});

test('un signalement vise une annonce ou un club, jamais les deux ni aucun', async () => {
  const insert = (ad, clubId) => db.query("INSERT INTO reports (ad_id, club_id, reason) VALUES ($1, $2, 'fake')", [ad, clubId]);
  await assert.rejects(insert(null, null), { code: '23514' });
  await assert.rejects(insert(1, await demoClub('Racing des Quais')), { code: '23514' });
});

test('candidatures : le numéro du club est donné, pour ouvrir sa page', async () => {
  const adId = (await call('POST', '/ads', { who: 'club', body: ad })).body.id;
  await call('POST', `/ads/${adId}/applications`, { who: 'player', body: { message } });
  const mine = (await call('GET', '/my/applications', { who: 'player' })).body.find(item => item.ad_id === adId);
  assert.equal((await call('GET', '/clubs/' + mine.club_id, { who: 'player' })).body.name, 'FC Test');
});

test('compte bloqué : déconnecté tout de suite, plus de connexion, annonces et candidatures masquées', async () => {
  const block = async (email, is_blocked) => {
    const found = (await call('GET', '/admin/accounts?q=' + email, { who: 'admin' })).body.find(item => item.email === email);
    return call('PATCH', '/admin/accounts/' + found.id, { who: 'admin', body: { is_blocked } });
  };
  const adId = (await call('POST', '/ads', { who: 'club', body: ad })).body.id;
  await signUp('troll', { email: 'troll@test.fr' });
  await call('POST', `/ads/${adId}/applications`, { who: 'troll', body: { message } });
  const received = async () => (await call('GET', `/ads/${adId}/applications`, { who: 'club' })).body.length;
  const counted = async () => (await call('GET', '/my/ads', { who: 'club' })).body.find(item => item.id === adId).total;
  assert.deepEqual([await received(), await counted()], [1, 1]);

  // Le joueur.
  assert.equal((await block('troll@test.fr', true)).status, 200);
  assert.equal((await call('GET', '/auth/me', { who: 'troll' })).body, null);
  assert.equal((await login('troll@test.fr', player.password)).status, 403);
  assert.equal((await login('troll@test.fr', 'mauvais-mot')).status, 401);   // ne révèle rien sans le bon mot de passe
  assert.deepEqual([await received(), await counted()], [0, 0]);

  // Le club : ses annonces disparaissent, puis reviennent quand on le débloque.
  assert.equal((await block('club@test.fr', true)).status, 200);
  assert.equal((await call('GET', '/auth/me', { who: 'club' })).body, null);
  assert.equal((await view('/ads/' + adId)).status, 404);
  assert.ok((await search('/ads')).every(item => item.club !== 'FC Test'));
  assert.equal((await block('club@test.fr', false)).status, 200);
  assert.equal((await view('/ads/' + adId)).status, 200);
  people.club = (await login('club@test.fr', club.password)).cookie;
  assert.notEqual((await call('GET', '/auth/me', { who: 'club' })).body, null);

  // Un admin ne peut pas être bloqué, même par lui-même.
  assert.equal((await block('admin@test.fr', true)).status, 404);
});

// ----- Étape 4 : données personnelles -----

// Tout le contenu de la base, en un seul texte : pour vérifier qu'une donnée n'y est plus nulle part.
async function wholeDatabase() {
  const { rows } = await db.query(`SELECT table_schema, table_name FROM information_schema.tables
    WHERE table_schema IN ('public', 'mercasport_v2') AND table_type = 'BASE TABLE'`);
  let dump = '';
  for (const { table_schema, table_name } of rows) {
    dump += JSON.stringify((await db.query(`SELECT * FROM "${table_schema}"."${table_name}"`)).rows);
  }
  return dump;
}
const userIdOf = async email => (await db.query('SELECT id FROM users WHERE email = $1', [email])).rows[0]?.id;

test('inscription joueur : la case « 18 ans ou plus » est obligatoire, et vérifiée par le serveur', async () => {
  await createAccount('adultCheck', { email: 'mineur@test.fr' });
  const register = changes => saveProfile('adultCheck', { ...playerProfile, ...changes });
  for (const adult of [undefined, false, 'true', 'on', 1]) {
    const refused = await register({ adult });
    assert.equal(refused.status, 400, String(adult));
    assert.equal(refused.body.field, 'adult');
  }
  assert.equal((await register({ adult: true })).status, 200);
  // Un club n'a pas cette case : c'est la personne qui le représente qui s'inscrit.
  await signUp('clubNoAge', { ...club, email: 'club-sans-case@test.fr', name: 'Club de la Vallée' });
  // On ne garde aucune date de naissance.
  const { rows } = await db.query("SELECT column_name FROM information_schema.columns WHERE table_schema IN ('public', 'mercasport_v2')");
  assert.deepEqual(rows.filter(row => /birth|naissance|^age$|_age$/.test(row.column_name)), []);
});

test('télécharger mes données : seulement celles de la personne connectée', async () => {
  assert.equal((await call('GET', '/my/data')).status, 401);
  await signUp('exporter', { email: 'export@test.fr', first_name: 'Exportine' });
  const adId = (await call('POST', '/ads', { who: 'club', body: ad })).body.id;
  await call('POST', `/ads/${adId}/applications`, { who: 'exporter', body: { message: 'Message de la personne qui exporte.' } });
  await call('POST', `/ads/${adId}/applications`, { who: 'player', body: { message: 'Message de Léa, à ne pas montrer.' } });
  await call('POST', `/ads/${adId}/reports`, { who: 'exporter', body: { reason: 'other', details: 'Détail du signalement exporté.' } });

  const response = await fetch(base + '/my/data', { headers: { Cookie: people.exporter } });
  assert.match(response.headers.get('content-disposition'), /^attachment; filename="?mercasport-mes-donnees-.*\.json/);
  const data = await response.json();
  assert.equal(data.account.email, 'export@test.fr');
  assert.equal(data.profile.first_name, 'Exportine');
  assert.deepEqual(data.sport_profiles.map(cv => cv.sport_code), ['football']);
  assert.deepEqual(data.sport_profiles[0].seasons, playerProfile.seasons);
  assert.deepEqual(data.applications.map(item => item.message), ['Message de la personne qui exporte.']);
  assert.deepEqual(data.reports.map(item => item.details), ['Détail du signalement exporté.']);
  const text = JSON.stringify(data);
  for (const secret of ['password_hash', 'token_hash', 'lea@test.fr', 'club@test.fr', 'Message de Léa']) {
    assert.ok(!text.includes(secret), secret);
  }

  // Un club reçoit sa fiche et ses annonces, mais pas les candidatures des joueurs : ce sont leurs données.
  const clubData = await (await fetch(base + '/my/data', { headers: { Cookie: people.club } })).json();
  assert.equal(clubData.profile.contact_name, 'Ana Test');
  assert.deepEqual(clubData.teams, [{ sport_code: 'football', name: 'Seniors A', division: 'R2' }]);
  assert.ok(clubData.verifications.length);
  assert.ok(!JSON.stringify(clubData).includes('credential_number'));
  assert.ok(clubData.ads.some(item => item.id === adId));
  const clubText = JSON.stringify(clubData);
  for (const other of ['export@test.fr', 'lea@test.fr', 'Exportine', 'Message de la personne', 'Détail du signalement']) {
    assert.ok(!clubText.includes(other), other);
  }
});

test('supprimer son compte joueur : plus aucune donnée personnelle dans la base', async () => {
  const person = { email: 'efface@test.fr', first_name: 'Prénomunique', last_name: 'Nomunique', city: 'Villeunique',
    bio: 'Biographieunique', seasons: [{ year: 2025, club: 'Saisonunique', division: 'R2', stats: { matches: 3 } }] };
  await signUp('leaving', person);
  const contact = { first_name: person.first_name, last_name: person.last_name, city: person.city, phone: '0611223344' };
  assert.equal((await call('PATCH', '/profile', { who: 'leaving', body: contact })).status, 200);
  const adId = (await call('POST', '/ads', { who: 'club', body: ad })).body.id;
  await call('POST', `/ads/${adId}/applications`, { who: 'leaving', body: { message: 'Candidatureunique, je suis motivé.' } });
  await call('POST', `/ads/${adId}/reports`, { who: 'leaving', body: { reason: 'scam', details: 'Appelez Signaleurunique au 0699887766.' } });
  await call('POST', '/auth/forgot-password', { body: { email: 'efface@test.fr' } });     // un lien e-mail en attente
  const userId = await userIdOf('efface@test.fr');

  assert.equal((await call('DELETE', '/account', { body: { password: player.password } })).status, 401);
  const wrong = await call('DELETE', '/account', { who: 'leaving', body: { password: 'pas-le-bon-mot' } });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.field, 'password');
  const deleted = await call('DELETE', '/account', { who: 'leaving', body: { password: player.password } });
  assert.equal(deleted.status, 200);
  assert.match(deleted.fullCookie, /mercasport_session=;/);                  // le cookie est effacé
  assert.equal((await call('GET', '/auth/me', { who: 'leaving' })).body, null);
  assert.equal((await login('efface@test.fr', player.password)).status, 401);

  const dump = await wholeDatabase();
  for (const value of ['efface@test.fr', 'Prénomunique', 'Nomunique', 'Villeunique', '0611223344', 'Biographieunique', 'Saisonunique', 'Candidatureunique']) {
    assert.ok(!dump.includes(value), value);
  }
  for (const table of ['sessions', 'tokens', 'players']) {
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM ${table} WHERE user_id = $1`, [userId])).rows[0].n, 0, table);
  }
  // Le signalement reste, pour l'admin : motif, date et annonce. Mais sans lien avec la personne,
  // et sans son commentaire, qui pouvait contenir un nom ou un téléphone.
  const kept = (await db.query('SELECT user_id, reason, details, created_at FROM reports WHERE ad_id = $1', [adId])).rows;
  assert.equal(kept.length, 1);
  assert.deepEqual([kept[0].user_id, kept[0].reason, kept[0].details], [null, 'scam', '']);
  assert.ok(kept[0].created_at);
  for (const value of ['Signaleurunique', '0699887766']) assert.ok(!dump.includes(value), value);
});

test('supprimer son compte club : fiche, contact, annonces et candidatures reçues effacés', async () => {
  const leavingClub = { ...club, email: 'club-efface@test.fr', name: 'Clubunique', contact_name: 'Contactunique', website: 'www.clubunique.fr',
    team_name: 'Equipeunique', credential_kind: 'PERSONAL_LICENSE', credential_number: 'LIC-909YK' };
  await signUp('leavingClub', leavingClub);
  await review('club-efface@test.fr', 'approved');
  const adId = (await call('POST', '/ads', { who: 'leavingClub', body: { ...ad, title: 'Annonceunique du club' } })).body.id;
  assert.equal((await call('POST', `/ads/${adId}/applications`, { who: 'player', body: { message } })).status, 201);

  assert.equal((await call('DELETE', '/account', { who: 'leavingClub', body: { password: club.password } })).status, 200);
  const dump = await wholeDatabase();
  for (const value of ['club-efface@test.fr', 'Clubunique', 'Contactunique', 'clubunique.fr', 'Annonceunique', 'Equipeunique', 'LIC909YK']) {
    assert.ok(!dump.includes(value), value);
  }
  assert.equal((await db.query('SELECT count(*)::int AS n FROM applications WHERE ad_id = $1', [adId])).rows[0].n, 0);
  // Le joueur garde son compte ; sa candidature a disparu avec l'annonce.
  assert.ok((await call('GET', '/my/applications', { who: 'player' })).body.every(item => item.ad_id !== adId));
});

test('le dernier compte admin ne peut pas être supprimé', async () => {
  const token = (await createAdmin(db, 'admin2@test.fr')).split('#')[1];
  await call('POST', '/auth/reset-password', { body: { token, password: 'Motdepasse1!' } });
  people.admin2 = (await login('admin2@test.fr', 'Motdepasse1!')).cookie;
  assert.equal((await call('DELETE', '/account', { who: 'admin2', body: { password: 'Motdepasse1!' } })).status, 200);
  const last = await call('DELETE', '/account', { who: 'admin', body: { password: 'Motdepasse1!' } });
  assert.equal(last.status, 409);
  assert.notEqual((await call('GET', '/auth/me', { who: 'admin' })).body, null);
});

test('comptes inactifs : avertis 30 jours avant, supprimés après 2 ans sans connexion', async () => {
  const mails = [];
  const mailer = createMailer(async item => { mails.push(item); });
  const age = (email, lastSeen, warned = null) => db.query(`UPDATE users SET last_seen_at = now() - $2::interval,
    inactivity_warned_at = now() - $3::interval WHERE email = $1`, [email, lastSeen, warned]);
  await signUp('sleepy', { email: 'dormeur@test.fr' });
  await signUp('awake', { email: 'reveille@test.fr' });
  await signUp('english', { email: 'english@test.fr' }, 'en');
  // Une nouvelle inscription compte comme une connexion.
  assert.ok((await db.query("SELECT last_seen_at > now() - INTERVAL '1 minute' AS fresh FROM users WHERE email = 'dormeur@test.fr'")).rows[0].fresh);

  await age('dormeur@test.fr', '710 days');      // 2 ans moins 20 jours : à prévenir
  await age('english@test.fr', '710 days');
  await age('reveille@test.fr', '690 days');     // encore trop tôt
  await age('admin@test.fr', '3 years');         // un admin n'est jamais supprimé automatiquement
  assert.deepEqual(await cleanupInactive(db, mailer), { warned: 2, deleted: 0 });
  const warning = to => mails.find(item => item.to === to);
  assert.match(warning('dormeur@test.fr').subject, /supprimé/);
  assert.match(warning('english@test.fr').subject, /deleted/);
  assert.match(warning('dormeur@test.fr').text, /\/connexion\.html/);
  assert.equal(warning('reveille@test.fr'), undefined);
  // Relancer la commande n'envoie pas un deuxième e-mail.
  assert.deepEqual(await cleanupInactive(db, mailer), { warned: 0, deleted: 0 });
  // Se reconnecter annule l'avertissement.
  await login('english@test.fr', player.password);
  assert.equal((await db.query("SELECT inactivity_warned_at FROM users WHERE email = 'english@test.fr'")).rows[0].inactivity_warned_at, null);

  // 2 ans sans connexion et averti depuis plus de 30 jours : supprimé. Averti il y a 10 jours : pas encore.
  await age('dormeur@test.fr', '731 days', '31 days');
  await age('reveille@test.fr', '731 days', '10 days');
  // Un compte bloqué ne peut pas se reconnecter : pas d'avertissement, supprimé après 2 ans.
  await signUp('blockedSleeper', { email: 'bloque-inactif@test.fr' });
  await db.query("UPDATE users SET is_blocked = true WHERE email = 'bloque-inactif@test.fr'");
  await age('bloque-inactif@test.fr', '731 days');
  // Le commentaire d'un signalement disparaît aussi avec un compte supprimé pour inactivité.
  const reportedAd = (await search('/ads'))[0].id;
  await db.query(`INSERT INTO reports (ad_id, user_id, reason, details) SELECT $1, id, 'fake', 'Je suis Dormeurunique, 0611002200.'
    FROM users WHERE email = 'dormeur@test.fr'`, [reportedAd]);
  const before = mails.length;
  assert.deepEqual(await cleanupInactive(db, mailer), { warned: 0, deleted: 2 });
  assert.equal(mails.length, before);
  assert.equal(await userIdOf('dormeur@test.fr'), undefined);
  const sleeperReport = (await db.query("SELECT user_id, reason, details FROM reports WHERE reason = 'fake' AND ad_id = $1", [reportedAd])).rows;
  assert.deepEqual(sleeperReport, [{ user_id: null, reason: 'fake', details: '' }]);
  assert.equal(await userIdOf('bloque-inactif@test.fr'), undefined);
  assert.notEqual(await userIdOf('reveille@test.fr'), undefined);
  assert.notEqual(await userIdOf('admin@test.fr'), undefined);

  // Si l'e-mail ne part pas, le compte n'est pas marqué « averti » : il ne sera pas supprimé sans avertissement.
  await signUp('unlucky', { email: 'sans-email@test.fr' });
  await age('sans-email@test.fr', '710 days');
  const { error } = console;
  console.error = () => {};
  try {
    assert.deepEqual(await cleanupInactive(db, createMailer(async () => { throw new Error('panne'); })), { warned: 0, deleted: 0 });
  } finally {
    console.error = error;
  }
  assert.equal((await db.query("SELECT inactivity_warned_at FROM users WHERE email = 'sans-email@test.fr'")).rows[0].inactivity_warned_at, null);
});

test('adresse de contact : donnée par /site, écrite à un seul endroit du code', async () => {
  const contact = 'mercasport.contact@gmail.com';
  assert.equal((await call('GET', '/site')).body.contact, contact);
  // Elle changera avec le nom de domaine : une seule ligne à modifier.
  const root = path.join(__dirname, '..');
  const files = ['backend', 'frontend', 'scripts', 'database'].flatMap(folder =>
    fs.readdirSync(path.join(root, folder), { recursive: true }).map(name => path.join(folder, name)))
    .filter(name => /\.(js|html|css|sql)$/.test(name) && !name.includes('node_modules'));
  const found = files.filter(name => fs.readFileSync(path.join(root, name), 'utf8').includes(contact));
  assert.deepEqual(found, [path.join('backend', 'mail.js')]);
});

test('formulaires : ceux qui envoient des données sont en method="post", jamais dans l’adresse', () => {
  // Sans method="post", un formulaire envoyé avant que le JavaScript soit prêt mettrait
  // l'e-mail et le mot de passe dans l'adresse de la page (historique, journaux du serveur).
  // Seuls les formulaires de recherche (role="search") restent dans l'adresse : c'est voulu.
  const front = path.join(__dirname, '../frontend');
  const read = name => fs.readFileSync(path.join(front, name), 'utf8');
  const forms = [
    ...fs.readdirSync(front).filter(name => name.endsWith('.html'))
      .flatMap(name => [...read(name).matchAll(/<form\b[^>]*>/g)].map(([tag]) => ({ where: name, tag }))),
    ...fs.readdirSync(path.join(front, 'js')).filter(name => /\.m?js$/.test(name))
      .flatMap(name => [...read('js/' + name).matchAll(/el\("form", \{[^}]*\}/g)].map(([tag]) => ({ where: 'js/' + name, tag }))),
  ];
  const sending = forms.filter(({ tag }) => !/role(="|: ")search"/.test(tag));
  assert.ok(sending.length >= 16, `${sending.length} formulaires trouvés : la recherche ne marche plus`);
  assert.deepEqual(sending.filter(({ tag }) => !/method(="|: ")post"/.test(tag)), []);
});

test('aucun traceur : rien n’est chargé depuis un autre site, un seul cookie', async () => {
  const front = path.join(__dirname, '../frontend');
  const files = fs.readdirSync(front, { recursive: true }).filter(name => /\.(html|js|css)$/.test(name));
  const outside = files.filter(name => /(src=|import\s|url\(|fetch\()\s*["'(]?https?:/i.test(fs.readFileSync(path.join(front, name), 'utf8')));
  assert.deepEqual(outside, []);
  const response = await fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'lea@test.fr', password: player.password }) });
  assert.deepEqual(response.headers.getSetCookie().map(cookie => cookie.split('=')[0]), ['mercasport_session']);
});

// ----- Étape 5 : alertes par e-mail -----

// Les e-mails partis pendant « action » : pour vérifier qu'il y en a un seul, et à la bonne personne.
async function mailsDuring(action) {
  const start = sent.length;
  await action();
  return sent.slice(start);
}

test('annonce retirée ou présentation effacée : le club reçoit un e-mail, même s’il a coupé ses alertes', async () => {
  await signUp('moderated', { ...club, email: 'modere@test.fr', name: 'Club Modéré' });
  await review('modere@test.fr', 'approved');
  const adId = (await call('POST', '/ads', { who: 'moderated', body: { ...ad, title: 'Annonce à retirer' } })).body.id;
  await call('POST', `/ads/${adId}/reports`, { who: 'player', body: { reason: 'scam', details: 'Commentaire secret.' } });
  assert.equal((await call('PATCH', '/auth/alerts', { who: 'moderated', body: { email_alerts: false } })).status, 200);
  const remove = is_open => mailsDuring(async () => assert.equal((await call('PATCH', '/admin/ads/' + adId, { who: 'admin', body: { is_open, reason: 'Le texte demande de l’argent.' } })).status, 200));

  // Sans raison, rien ne se passe : ni retrait, ni e-mail.
  assert.equal((await mailsDuring(async () => {
    for (const reason of [undefined, '   ', 'a'.repeat(501)]) {
      const refused = await call('PATCH', '/admin/ads/' + adId, { who: 'admin', body: { is_open: false, reason } });
      assert.deepEqual([refused.status, refused.body.field], [400, 'reason']);
    }
  })).length, 0);
  assert.equal((await view('/ads/' + adId)).body.is_open, true);

  let [mail, ...others] = await remove(false);
  assert.deepEqual([mail.to, others.length], ['modere@test.fr', 0]);
  assert.match(mail.subject, /retirée/);
  for (const part of ['« Annonce à retirer »', 'Raison : Le texte demande de l’argent.', '/club.html', 'mercasport.contact@gmail.com']) assert.ok(mail.text.includes(part), part);
  // Le club ne sait pas qu'on l'a signalé, ni qui l'a fait.
  for (const secret of ['lea@test.fr', 'Léa', 'secret', 'signal']) assert.ok(!mail.text.includes(secret), secret);
  assert.equal((await remove(false)).length, 0);             // déjà retirée : pas de deuxième e-mail
  assert.equal((await remove(true)).length, 0);
  assert.equal((await call('PATCH', '/admin/ads/' + adId, { who: 'admin', body: { is_open: true } })).status, 200);   // rétablir : sans raison

  const clubId = await demoClub('Club Modéré');
  const erase = (description, reason = 'Contenu insultant.') =>
    mailsDuring(() => call('DELETE', `/admin/clubs/${clubId}/description`, { who: 'admin', body: { description, reason } }));
  assert.equal((await erase('Un autre texte.')).length, 0);  // refusé : rien n'a été effacé
  await db.query('UPDATE clubs SET description = $1 WHERE id = $2', ['Texte à effacer.', clubId]);
  assert.equal((await erase('Texte à effacer.', '')).length, 0);
  assert.equal((await view('/clubs/' + clubId)).body.description, 'Texte à effacer.');   // sans raison : toujours là
  [mail, ...others] = await erase('Texte à effacer.');
  assert.deepEqual([mail.to, others.length], ['modere@test.fr', 0]);
  assert.match(mail.text, /présentation de Club Modéré/);
  assert.match(mail.text, /Raison : Contenu insultant\./);
  assert.match(mail.text, /\/profil\.html#description/);
  assert.equal((await erase('')).length, 0);                 // il n'y avait plus rien à effacer

  await db.query("UPDATE users SET lang = 'en' WHERE email = 'modere@test.fr'");
  [mail] = await remove(false);
  assert.match(mail.subject, /removed/);
  assert.match(mail.text, /Reason: Le texte demande de l’argent\./);
  await remove(true);
  await db.query("UPDATE users SET is_blocked = true WHERE email = 'modere@test.fr'");
  assert.equal((await remove(false)).length, 0);             // compte bloqué : aucun e-mail
});

test('alertes : une candidature prévient le club, une réponse prévient le joueur, un e-mail à chaque fois', async () => {
  await signUp('alertPlayer', { email: 'alerte-joueur@test.fr' });
  await call('PATCH', '/profile', { who: 'alertPlayer', body: { first_name: 'Alertine', last_name: 'Joueuse', city: 'Colmar', phone: '0655443322' } });
  const adId = (await call('POST', '/ads', { who: 'club', body: { ...ad, title: 'Annonce pour les alertes' } })).body.id;

  // Le joueur postule : un e-mail, au club, sans les coordonnées du joueur.
  let mails = await mailsDuring(() => call('POST', `/ads/${adId}/applications`, { who: 'alertPlayer', body: { message } }));
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'club@test.fr');
  assert.match(mails[0].text, /Annonce pour les alertes/);
  assert.match(mails[0].text, /\/club\.html/);
  assert.match(mails[0].text, /\/profil\.html/);                     // où couper les alertes
  for (const secret of ['alerte-joueur@test.fr', '0655443322', 'Alertine', 'Joueuse', message]) assert.ok(!mails[0].text.includes(secret), secret);

  // Le club accepte : un e-mail, au joueur, sans l'adresse du club.
  const appId = (await call('GET', `/ads/${adId}/applications`, { who: 'club' })).body.find(item => item.first_name === 'Alertine').id;
  const answer = status => mailsDuring(() => call('PATCH', `/applications/${appId}`, { who: 'club', body: { status } }));
  mails = await answer('accepted');
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'alerte-joueur@test.fr');
  assert.match(mails[0].text, /accepté/);
  assert.match(mails[0].text, /FC Test/);
  assert.match(mails[0].text, /\/candidatures\.html/);
  assert.ok(!mails[0].text.includes('club@test.fr'));
  // La même réponse une deuxième fois, ou « remettre en attente » : pas d'e-mail. Refuser ensuite : un e-mail.
  assert.equal((await answer('accepted')).length, 0);
  assert.equal((await answer('pending')).length, 0);
  mails = await answer('rejected');
  assert.equal(mails.length, 1);
  assert.match(mails[0].text, /pas retenu/);
});

// ----- Retirer sa candidature -----

test('retirer sa candidature : la sienne seulement, et le club ne la voit plus', async () => {
  const adId = (await call('POST', '/ads', { who: 'club', body: { ...ad, title: 'Annonce pour un retrait' } })).body.id;
  await signUp('undecided', { email: 'indecis@test.fr' });
  const apply = () => call('POST', `/ads/${adId}/applications`, { who: 'undecided', body: { message } });
  const { id: appId } = (await apply()).body;
  const withdraw = who => call('DELETE', '/applications/' + appId, { who });
  const mine = async () => (await call('GET', '/my/applications', { who: 'undecided' })).body.filter(item => item.ad_id === adId);
  const received = async () => (await call('GET', `/ads/${adId}/applications`, { who: 'club' })).body;
  const counts = async () => (({ total, pending }) => [total, pending])((await call('GET', '/my/ads', { who: 'club' })).body.find(item => item.id === adId));

  assert.equal((await withdraw('club')).status, 403);
  assert.equal((await withdraw('admin')).status, 403);
  assert.equal((await withdraw('player')).status, 404);              // la candidature d'un autre joueur
  assert.equal((await call('DELETE', '/applications/abc', { who: 'undecided' })).status, 400);
  assert.deepEqual(await counts(), [1, 1]);

  // Sans réponse du club : elle disparaît partout, et aucun e-mail ne part.
  const mails = await mailsDuring(async () => assert.equal((await withdraw('undecided')).status, 200));
  assert.equal(mails.length, 0);
  assert.deepEqual([await mine(), await received(), await counts()], [[], [], [0, 0]]);
  assert.equal((await call('GET', '/ads/' + adId, { who: 'undecided' })).body.my_application, null);
  assert.equal((await db.query('SELECT 1 FROM applications WHERE id = $1', [appId])).rows.length, 0);
  // Une deuxième fois, ou un club qui répond trop tard : elle n'existe plus.
  assert.equal((await withdraw('undecided')).status, 404);
  const late = await call('PATCH', '/applications/' + appId, { who: 'club', body: { status: 'accepted' } });
  assert.equal(late.status, 404);
  assert.match(late.body.error, /retirée/);

  // Le joueur change d'avis : il postule de nouveau. Il peut aussi retirer sa candidature d'une annonce clôturée.
  const again = await apply();
  assert.equal(again.status, 201);
  assert.equal((await mine()).length, 1);
  await call('PATCH', '/ads/' + adId, { who: 'club', body: { is_open: false } });
  assert.equal((await call('DELETE', '/applications/' + again.body.id, { who: 'undecided' })).status, 200);
  assert.deepEqual(await counts(), [0, 0]);
});

test('retirer une candidature acceptée : le club est prévenu, et la discussion est effacée', async () => {
  const adId = (await call('POST', '/ads', { who: 'club', body: { ...ad, title: 'Annonce acceptée puis retirée' } })).body.id;
  const applyAccepted = async () => {
    const { id } = (await call('POST', `/ads/${adId}/applications`, { who: 'undecided', body: { message } })).body;
    assert.equal((await call('PATCH', '/applications/' + id, { who: 'club', body: { status: 'accepted' } })).status, 200);
    return id;
  };
  const appId = await applyAccepted();
  const chat = (who, id, body, reply_to) => call(body ? 'POST' : 'GET', `/applications/${id}/messages`, { who, body: body && { body, reply_to } });
  const inbox = async who => (await call('GET', '/my/conversations', { who })).body.conversations.filter(item => item.application_id === appId);
  // Chacun répond à l'autre : les messages se citent dans les deux sens.
  const first = await chat('club', appId, 'Rendez-vous mardi à 19 h.');
  assert.equal(first.status, 201);
  const answer = await chat('undecided', appId, 'Entendu, à mardi.', first.body.id);
  assert.equal(answer.status, 201);
  assert.equal((await chat('club', appId, 'Parfait.', answer.body.id)).status, 201);
  for (const who of ['club', 'undecided']) assert.equal((await inbox(who)).length, 1);
  const threads = async () => (await db.query(`SELECT count(DISTINCT c.id)::int AS threads, count(m.id)::int AS messages
    FROM mercasport_v2.conversations c LEFT JOIN mercasport_v2.messages m ON m.conversation_id = c.id
    WHERE c.site_application_id = $1`, [appId])).rows[0];
  assert.deepEqual(await threads(), { threads: 1, messages: 3 });

  const mails = await mailsDuring(async () => assert.equal((await call('DELETE', '/applications/' + appId, { who: 'undecided' })).status, 200));
  assert.deepEqual(mails.map(mail => mail.to), ['club@test.fr']);
  assert.match(mails[0].subject, /retiré/);
  assert.match(mails[0].text, /Annonce acceptée puis retirée/);
  assert.match(mails[0].text, /\/club\.html/);
  for (const secret of ['indecis@test.fr', 'Léa', 'Martin', message, 'mardi']) assert.ok(!mails[0].text.includes(secret), secret);

  assert.deepEqual(await threads(), { threads: 0, messages: 0 });
  for (const who of ['undecided', 'club']) {
    assert.deepEqual(await inbox(who), []);
    assert.equal((await chat(who, appId)).status, 404);
    assert.equal((await chat(who, appId, 'Tu es là ?')).status, 404);
  }
  // Une nouvelle candidature acceptée ouvre une discussion vide : l'ancienne ne revient pas.
  assert.deepEqual((await chat('club', await applyAccepted())).body.messages, []);
  await call('PATCH', '/ads/' + adId, { who: 'club', body: { is_open: false } });
});

test('retirer une candidature refusée : impossible, sinon on pourrait postuler encore et encore', async () => {
  const adId = (await call('POST', '/ads', { who: 'club', body: ad })).body.id;
  const apply = () => call('POST', `/ads/${adId}/applications`, { who: 'undecided', body: { message } });
  const { id: appId } = (await apply()).body;
  const answer = status => call('PATCH', '/applications/' + appId, { who: 'club', body: { status } });
  const withdraw = () => call('DELETE', '/applications/' + appId, { who: 'undecided' });
  await answer('rejected');
  const refused = await withdraw();
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /refusé/);
  assert.equal((await apply()).status, 409);
  // Le club annule sa réponse : la candidature est de nouveau en attente, le joueur peut la retirer.
  await answer('pending');
  assert.equal((await withdraw()).status, 200);
  await call('PATCH', '/ads/' + adId, { who: 'club', body: { is_open: false } });
});

test('alertes : retirer et renvoyer sa candidature ne remplit pas la boîte du club', async () => {
  const adId = (await call('POST', '/ads', { who: 'club', body: ad })).body.id;
  const applyThenWithdraw = async who => {
    const { id } = (await call('POST', `/ads/${adId}/applications`, { who, body: { message } })).body;
    assert.equal((await call('DELETE', '/applications/' + id, { who })).status, 200);
  };
  let mails = await mailsDuring(async () => { for (let i = 0; i < 5; i++) await applyThenWithdraw('undecided'); });
  assert.equal(mails.length, 2);                                     // deux e-mails par jour, pour ce joueur sur cette annonce
  mails = await mailsDuring(() => applyThenWithdraw('player'));
  assert.equal(mails.length, 1);                                     // un autre joueur : le club est prévenu
  await call('PATCH', '/ads/' + adId, { who: 'club', body: { is_open: false } });
});

test('alertes : le club est prévenu quand il est validé ou refusé, dans sa langue', async () => {
  await signUp('clubAlert', { ...club, email: 'club-alerte@test.fr', name: 'Club Alerte' }, 'en');
  let mails = await mailsDuring(() => review('club-alerte@test.fr', 'rejected', { note: 'Le site ne parle pas de ce club.' }));
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'club-alerte@test.fr');
  assert.match(mails[0].subject, /not approved/);
  assert.match(mails[0].text, /Le site ne parle pas de ce club\./);   // la raison, écrite par l'admin
  assert.match(mails[0].text, /\/profil\.html/);
  mails = await mailsDuring(() => review('club-alerte@test.fr', 'approved'));
  assert.equal(mails.length, 1);
  assert.match(mails[0].subject, /approved/);
  assert.match(mails[0].text, /Club Alerte/);
  // Valider un club déjà validé n'envoie rien.
  assert.equal((await mailsDuring(() => review('club-alerte@test.fr', 'approved'))).length, 0);
});

test('alertes coupées : plus d’alertes, mais les e-mails de sécurité partent toujours', async () => {
  const setAlerts = (who, email_alerts) => call('PATCH', '/auth/alerts', { who, body: { email_alerts } });
  assert.equal((await setAlerts(undefined, false)).status, 401);
  assert.equal((await setAlerts('admin', false)).status, 403);       // un admin ne reçoit pas d'alertes
  assert.equal((await setAlerts('club', 'non')).status, 400);
  assert.equal((await call('GET', '/auth/me', { who: 'club' })).body.email_alerts, true);  // actives au départ
  assert.equal((await setAlerts('club', false)).status, 200);
  assert.equal((await call('GET', '/auth/me', { who: 'club' })).body.email_alerts, false);
  const data = await (await fetch(base + '/my/data', { headers: { Cookie: people.club } })).json();
  assert.equal(data.account.email_alerts, false);                    // le réglage est dans « Télécharger mes données »

  const adId = (await call('POST', '/ads', { who: 'club', body: ad })).body.id;
  await signUp('quietPlayer', { email: 'calme@test.fr' });
  assert.equal((await mailsDuring(() => call('POST', `/ads/${adId}/applications`, { who: 'quietPlayer', body: { message } }))).length, 0);
  const mails = await mailsDuring(() => call('POST', '/auth/forgot-password', { body: { email: 'club@test.fr' } }));
  assert.deepEqual(mails.map(item => item.to), ['club@test.fr']);
  assert.equal((await setAlerts('club', true)).status, 200);
});

test('alertes : si l’envoi échoue, la candidature réussit quand même et l’erreur est notée', async () => {
  const broken = await new Promise(resolve => {
    const s = createApp(db, { sendMail: async () => { throw new Error('Brevo en panne'); } }).listen(0, () => resolve(s));
  });
  const adId = (await call('POST', '/ads', { who: 'club', body: ad })).body.id;
  const printed = [];
  const { error } = console;
  console.error = (...args) => printed.push(args.join(' '));
  try {
    const response = await fetch(`http://localhost:${broken.address().port}/ads/${adId}/applications`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: people.alertPlayer }, body: JSON.stringify({ message }) });
    assert.equal(response.status, 201);
  } finally {
    console.error = error;
    broken.closeAllConnections(); broken.close();
  }
  assert.ok(printed.some(line => line.startsWith('E-mail non envoyé')));
  assert.doesNotMatch(printed.join('\n'), /Brevo en panne/);
});

// ----- Limites -----

const LOGIN = { email: 'inconnu@test.fr', password: 'faux' };
const attempts = async () => (await db.query('SELECT bucket AS key_hash, attempts AS count, expires_at FROM mercasport_v2.registration_limits')).rows;
// Répète une demande n fois et renvoie les codes de réponse, sans doublon : [201] ou [201, 429].
async function repeat(times, action) {
  const codes = [];
  for (let i = 0; i < times; i++) codes.push((await action(i)).status);
  return codes;
}

test('limites : comptées dans la base, donc communes à plusieurs serveurs, même au même moment', async () => {
  // Sans clé dans .env, chaque serveur en tire une au hasard. Avec la même clé, ils partagent le même compte.
  process.env.LIMIT_SECRET = 'une-cle-de-test-assez-longue-pour-passer';
  const shared = await Promise.all([1, 2].map(() => new Promise(resolve => {
    const s = createApp(db, { sendMail: async () => {} }).listen(0, () => resolve(s));
  })));
  try {
    const tryOn = s => fetch(`http://localhost:${s.address().port}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(LOGIN) }).then(response => response.status);
    // 14 essais lancés ensemble, la moitié sur chaque serveur : 10 passent, pas un de plus.
    const codes = await Promise.all(Array.from({ length: 14 }, (_, i) => tryOn(shared[i % 2])));
    assert.equal(codes.filter(code => code === 401).length, 10);
    assert.equal(codes.filter(code => code === 429).length, 4);
  } finally {
    delete process.env.LIMIT_SECRET;
    for (const s of shared) { s.closeAllConnections(); s.close(); }
  }
});

test('limites : l’adresse IP et l’e-mail ne sont jamais lisibles dans la base, et tout est effacé après usage', async () => {
  await call('POST', '/auth/login', { body: LOGIN });
  await call('POST', '/auth/forgot-password', { body: { email: 'inconnu@test.fr' } });
  const rows = await attempts();
  assert.equal(rows.length, 4);
  for (const row of rows) {
    assert.match(row.key_hash, /^[a-f0-9]{64}$/);
    assert.ok(row.expires_at - Date.now() <= 60 * 60 * 1000);        // une adresse IP sert 1 heure au plus
  }
  // Passé ce délai, le prochain essai de n'importe qui efface les anciennes lignes.
  await db.query("UPDATE mercasport_v2.registration_limits SET expires_at = now() - INTERVAL '1 minute'");
  await call('POST', '/auth/login', { body: { ...LOGIN, email: 'quelquun-dautre@test.fr' } });
  assert.equal((await attempts()).length, 2);
  // Et la commande de chaque jour aussi, même si personne n'essaie rien.
  await db.query("UPDATE mercasport_v2.registration_limits SET expires_at = now() - INTERVAL '1 minute'");
  await cleanupInactive(db, async () => true);
  assert.equal((await attempts()).length, 0);
});

test('limites : après la pause, on peut réessayer ; un bon mot de passe remet le compte à zéro', async () => {
  assert.deepEqual(new Set(await repeat(10, () => login('inconnu@test.fr', 'faux'))), new Set([401]));
  assert.equal((await login('inconnu@test.fr', 'faux')).status, 429);
  await db.query("UPDATE mercasport_v2.registration_limits SET expires_at = now() - INTERVAL '1 second'");
  assert.equal((await login('inconnu@test.fr', 'faux')).status, 401);

  await repeat(9, () => login('lea@test.fr', 'faux'));
  assert.equal((await login('lea@test.fr', player.password)).status, 200);
  assert.equal((await login('lea@test.fr', 'faux')).status, 401);    // et non 429 : le compte est reparti de zéro
  // Bloqué, même le bon mot de passe est refusé : sinon la limite ne servirait à rien.
  await repeat(9, () => login('lea@test.fr', 'faux'));
  assert.equal((await login('lea@test.fr', player.password)).status, 429);
});

test('limites : une adresse IP qui essaie beaucoup d’e-mails différents est arrêtée (50)', async () => {
  const codes = await repeat(51, i => call('POST', '/auth/login', { body: { email: `cible${i}@test.fr`, password: 'faux' } }));
  assert.deepEqual([codes.slice(0, 50).every(code => code === 401), codes[50]], [true, 429]);
});

test('limites : une adresse invalide ne consomme aucun essai d’inscription', async () => {
  assert.deepEqual(await repeat(5, () => requestLink('pasunmail')), [400, 400, 400, 400, 400]);
  assert.deepEqual(await attempts(), []);
});

test('limites : mot de passe oublié, 3 par heure pour un e-mail, que le compte existe ou non', async () => {
  const forgot = email => call('POST', '/auth/forgot-password', { body: { email } });
  const before = sent.length;
  assert.deepEqual(await repeat(4, () => forgot('lea@test.fr')), [200, 200, 200, 429]);
  assert.equal(sent.length - before, 3);
  assert.deepEqual(await repeat(4, () => forgot('jamais-inscrit@test.fr')), [200, 200, 200, 429]);
  // Et 10 par heure pour une adresse IP : 8 demandes sont déjà passées.
  assert.deepEqual(await repeat(3, i => forgot(`autre${i}@test.fr`)), [200, 200, 429]);
});

test('limites : changement d’adresse (5 liens par heure) et mot de passe actuel (10 essais)', async () => {
  await signUp('insistent', { email: 'insiste@test.fr' });
  const codes = await repeat(6, () => call('PATCH', '/auth/email', { who: 'insistent', body: { email: 'autre-insiste@test.fr', password: player.password } }));
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
  const change = current_password => call('PATCH', '/auth/password', { who: 'insistent', body: { current_password, password: 'Nouveau-mot-1' } });
  assert.deepEqual(new Set(await repeat(10, () => change('faux'))), new Set([400]));
  assert.equal((await change(player.password)).status, 429);
});

test('limites : 20 candidatures et 10 signalements en 24 heures', async () => {
  await signUp('eager', { email: 'presse@test.fr' });
  const ads = await search('/ads?sport=football');
  assert.ok(ads.length > 21);
  const apply = i => call('POST', `/ads/${ads[i].id}/applications`, { who: 'eager', body: { message } });
  assert.deepEqual(new Set(await repeat(20, apply)), new Set([201]));
  assert.equal((await apply(20)).status, 429);
  const reportAd = i => call('POST', `/ads/${ads[i].id}/reports`, { who: 'eager', body: { reason: 'other' } });
  assert.deepEqual(new Set(await repeat(10, reportAd)), new Set([201]));
  assert.equal((await reportAd(10)).status, 429);
  // Les clubs comptent dans la même limite.
  assert.equal((await call('POST', `/clubs/${ads[10].club_id}/reports`, { who: 'eager', body: { reason: 'other' } })).status, 429);
  await call('DELETE', '/account', { who: 'eager', body: { password: player.password } });
});

test('limites : la clé est obligatoire en ligne, et assez longue', () => {
  const { VERCEL, LIMIT_SECRET } = process.env;
  try {
    process.env.VERCEL = '1';
    delete process.env.LIMIT_SECRET;
    assert.throws(() => createLimits(db), /LIMIT_SECRET est vide/);
    process.env.LIMIT_SECRET = 'trop-court';
    assert.throws(() => createLimits(db), /trop court/);
  } finally {
    for (const [name, value] of Object.entries({ VERCEL, LIMIT_SECRET })) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
  assert.match(fs.readFileSync(path.join(__dirname, '../.env.example'), 'utf8'), /^LIMIT_SECRET=$/m);   // le nom, sans valeur
});

test('limites : en IPv6, toutes les adresses d’une même box comptent ensemble', () => {
  assert.equal(network('203.0.113.7'), '203.0.113.7');
  assert.equal(network('::ffff:203.0.113.7'), '203.0.113.7');
  assert.equal(network('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), '2001:db8:1:2');
  assert.equal(network('2001:0db8:0001:0002::1'), '2001:db8:1:2');
  assert.equal(network('2001:db8::1'), '2001:db8:0:0');
  assert.equal(network('::1'), '0:0:0:0');
});

// ----- Volume -----

test('annonce de plus de 60 jours : elle disparaît du site, et le club peut la rouvrir', async () => {
  const adId = (await call('POST', '/ads', { who: 'club', body: { ...ad, position_code: 'MOC', title: 'Annonce qui vieillit' } })).body.id;
  await call('POST', `/ads/${adId}/applications`, { who: 'player', body: { message } });
  const position = async () => (await call('GET', '/sports', { who: 'player' })).body[0].positions.find(item => item.code === 'MOC').open_ads;
  const mine = async () => (await call('GET', '/my/ads', { who: 'club' })).body.find(item => item.id === adId);
  const { rows } = await db.query('SELECT extract(epoch FROM open_until - now())::float / 86400 AS days FROM ads WHERE id = $1', [adId]);
  assert.ok(rows[0].days > 59.9 && rows[0].days <= 60);
  assert.deepEqual([(await mine()).is_open, (await mine()).is_expired], [true, false]);
  const open = await position();
  // La bulle du terrain : c'est la seule annonce de ce club pour un milieu offensif.
  const inBubble = async () => (await view('/ads/by-position?sport=football')).body.some(item => item.position_code === 'MOC' && item.club === 'FC Test');
  assert.ok(await inBubble());

  await db.query("UPDATE ads SET open_until = now() - INTERVAL '1 minute' WHERE id = $1", [adId]);
  assert.ok((await search('/ads')).every(item => item.id !== adId));
  assert.ok(!await inBubble());
  assert.equal(await position(), open - 1);
  const detail = (await view('/ads/' + adId)).body;           // le lien direct marche encore, et dit qu'elle est fermée
  assert.deepEqual([detail.is_open, detail.is_expired], [false, true]);
  assert.deepEqual([(await mine()).is_open, (await mine()).is_expired], [false, true]);
  await signUp('late', { email: 'en-retard@test.fr' });
  const refused = await call('POST', `/ads/${adId}/applications`, { who: 'late', body: { message } });
  assert.deepEqual([refused.status, refused.body.error], [409, 'Cette annonce a été fermée après 60 jours.']);
  // Le club répond toujours aux candidatures déjà reçues.
  assert.equal((await call('GET', `/ads/${adId}/applications`, { who: 'club' })).body.length, 1);

  const reopened = await call('PATCH', '/ads/' + adId, { who: 'club', body: { is_open: true } });
  assert.deepEqual([reopened.status, reopened.body.is_open], [200, true]);
  assert.ok((await search('/ads')).some(item => item.id === adId));
  // Retirée par un admin puis trop vieille : le club ne peut pas la rouvrir.
  await call('PATCH', '/admin/ads/' + adId, { who: 'admin', body: { is_open: false, reason: 'Essai de retrait.' } });
  await db.query("UPDATE ads SET open_until = now() - INTERVAL '1 minute' WHERE id = $1", [adId]);
  assert.equal((await call('PATCH', '/ads/' + adId, { who: 'club', body: { is_open: true } })).status, 403);
});

test('20 annonces ouvertes par club et sport : publier, rouvrir et rétablir respectent la limite', async () => {
  await signUp('busyClub', { ...club, email: 'club-actif@test.fr', name: 'Club Actif' });
  await review('club-actif@test.fr', 'approved');
  const publish = () => call('POST', '/ads', { who: 'busyClub', body: ad });
  const setOpen = (adId, is_open) => call('PATCH', '/ads/' + adId, { who: 'busyClub', body: { is_open } });
  // 25 annonces lancées en même temps : 20 passent, pas une de plus.
  const results = await Promise.all(Array.from({ length: 25 }, publish));
  const ids = results.filter(result => result.status === 201).map(result => result.body.id);
  assert.equal(ids.length, 20);
  assert.match(results.find(result => result.status !== 201).body.error, /20 annonces ouvertes/);
  assert.equal((await publish()).status, 409);
  // Corriger une des 20 ne compte pas comme une annonce de plus.
  assert.equal((await call('PUT', '/ads/' + ids[0], { who: 'busyClub', body: { ...ad, title: 'Buteur, texte corrigé' } })).status, 200);

  // Clôturer libère une place. Elle est prise : l'ancienne ne peut plus rouvrir.
  assert.equal((await setOpen(ids[0], false)).status, 200);
  assert.equal((await publish()).status, 201);
  assert.equal((await setOpen(ids[0], true)).status, 409);
  // Une annonce de plus de 60 jours ne compte plus, mais la rouvrir compte.
  await db.query("UPDATE ads SET open_until = now() - INTERVAL '1 minute' WHERE id = $1", [ids[1]]);
  assert.equal((await setOpen(ids[0], true)).status, 200);
  assert.equal((await setOpen(ids[1], true)).status, 409);
  // Un admin ne peut pas non plus la dépasser en rétablissant une annonce.
  assert.equal((await call('PATCH', '/admin/ads/' + ids[2], { who: 'admin', body: { is_open: false, reason: 'Essai de retrait.' } })).status, 200);
  assert.equal((await setOpen(ids[1], true)).status, 200);
  assert.equal((await call('PATCH', '/admin/ads/' + ids[2], { who: 'admin', body: { is_open: true } })).status, 409);
  await call('DELETE', '/account', { who: 'busyClub', body: { password: player.password } });
});

test('offres : 20 par page, avec le total, sans doublon ni oubli', async () => {
  const { rows } = await db.query('SELECT count(*)::int AS total FROM ads JOIN visible_club_sports c ON c.id = ads.club_id AND c.sport_code = ads.sport_code WHERE ads.is_open AND NOT ads.closed_by_admin AND ads.open_until > now()');
  const first = (await view('/ads')).body;
  assert.equal(first.total, rows[0].total);
  assert.deepEqual([first.page, first.pages, first.ads.length], [1, Math.ceil(first.total / 20), 20]);
  const all = await search('/ads');
  assert.equal(all.length, first.total);
  assert.equal(new Set(all.map(item => item.id)).size, first.total);
  // Les filtres restent d'une page à l'autre, et le total suit les filtres.
  const football = (await view('/ads?sport=football&page=2')).body;
  assert.ok(football.ads.length > 0 && football.ads.every(item => item.sport_code === 'football'));
  assert.ok(football.total < first.total);
  // Une page qui n'existe pas mène à la plus proche.
  for (const [asked, given] of [['0', 1], ['-3', 1], ['abc', 1], ['999', first.pages], ['1e99', first.pages]]) {
    assert.equal((await view('/ads?page=' + asked)).body.page, given, asked);
  }
});

test('favoris : cherchés par numéro, même ceux des pages suivantes', async () => {
  const all = await search('/ads');
  const oldest = all.slice(-25).map(item => item.id);
  const favorites = await view('/ads?ids=' + oldest.join(','));
  assert.deepEqual([favorites.body.total, favorites.body.pages], [25, 2]);
  assert.deepEqual((await search('/ads?ids=' + oldest.join(','))).map(item => item.id), oldest);
  // Ce qui n'est pas un numéro est ignoré.
  assert.equal((await view(`/ads?ids=abc,-1,1.5,99999999999,${oldest[0]}`)).body.total, 1);
  assert.equal((await view('/ads?ids=')).body.total, 0);
});

test('bulle du terrain : les 3 dernières annonces de chaque poste', async () => {
  const football = await search('/ads?sport=football');
  const { body } = await view('/ads/by-position?sport=football');
  for (const code of new Set(football.map(item => item.position_code))) {
    const expected = football.filter(item => item.position_code === code).slice(0, 3).map(({ club, city, division_label, team_kind }) => ({ club, city, division_label, team_kind }));
    const given = body.filter(item => item.position_code === code).map(({ club, city, division_label, team_kind }) => ({ club, city, division_label, team_kind }));
    assert.deepEqual(given, expected, code);
  }
  assert.deepEqual((await view('/ads/by-position?sport=curling')).body, []);
});

test('alertes : 2 e-mails par jour au plus pour une même candidature', async () => {
  const adId = (await call('POST', '/ads', { who: 'club', body: ad })).body.id;
  const appId = (await call('POST', `/ads/${adId}/applications`, { who: 'alertPlayer', body: { message } })).body.id;
  const answer = status => call('PATCH', `/applications/${appId}`, { who: 'club', body: { status } });
  const mails = await mailsDuring(async () => { for (const status of ['accepted', 'pending', 'accepted', 'pending', 'accepted']) await answer(status); });
  assert.equal(mails.length, 2);
  assert.equal((await call('GET', '/my/applications', { who: 'alertPlayer' })).body.find(item => item.id === appId).status, 'accepted');
});

test('e-mail : si Brevo ne répond pas, la page attend 3 secondes au plus', async () => {
  const { fetch: realFetch } = globalThis;
  const { error } = console;
  const { MAIL_FROM } = process.env;
  console.error = () => {};
  process.env.BREVO_API_KEY = 'cle-de-test';
  process.env.MAIL_FROM = 'test@test.fr';
  // Un Brevo qui ne répond jamais : seul le délai de mail.js peut arrêter l'attente.
  globalThis.fetch = (url, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  try {
    const start = Date.now();
    assert.equal(await createMailer()('newEmail', 'x@test.fr', 'a'.repeat(64), 'fr'), false);
    assert.ok(Date.now() - start < 3500, `${Date.now() - start} ms`);
  } finally {
    globalThis.fetch = realFetch;
    console.error = error;
    delete process.env.BREVO_API_KEY;
    if (MAIL_FROM === undefined) delete process.env.MAIL_FROM; else process.env.MAIL_FROM = MAIL_FROM;
  }
});

// ----- En-têtes de sécurité -----

test('en-têtes de sécurité : sur les pages et sur l’API, et identiques dans vercel.json', async () => {
  for (const url of ['/', '/offres.html', '/js/ui.js', '/sports', '/nimporte-quoi']) {
    const { headers } = await fetch(base + url);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) assert.equal(headers.get(name), value, `${url} : ${name}`);
  }
  const vercel = JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8'));
  assert.equal(vercel.headers.length, 1);
  assert.equal(vercel.headers[0].source, '/(.*)');
  assert.deepEqual(Object.fromEntries(vercel.headers[0].headers.map(({ key, value }) => [key, value])), SECURITY_HEADERS);
});

test('adresse inconnue : 404', async () => {
  assert.equal((await call('GET', '/nimporte-quoi')).status, 404);
});

test('seul un vérificateur habilité consulte le numéro et valide un mandat V2', async () => {
  const email = 'mandat@test.fr';
  await signUp('representative', { ...club, email, name: 'Club de la Gare', credential_number: '00-422' });
  const pending = async () => (await call('GET', '/admin/clubs?status=pending', { who: 'admin' })).body.find(c => c.email === email);
  const { id: clubId, credential_number: number } = await pending();
  assert.equal(number, '00422');
  const permission = `UPDATE mercasport_v2.verification_reviewers SET disabled_at=$1
    WHERE account_id=(SELECT id FROM users WHERE email='admin@test.fr')`;
  await db.query(permission, [new Date()]);
  try {
    assert.equal((await pending()).credential_number, null);
    assert.equal((await review(email, 'approved')).status, 403);
    assert.equal((await pending()).status, 'pending');
  } finally {
    await db.query(permission, [null]);
  }
  assert.equal((await review(email, 'approved')).status, 200);
  const visible = async () => (await db.query('SELECT id FROM visible_clubs WHERE id=$1', [clubId])).rows.length;
  assert.equal(await visible(), 1);
  await db.query('UPDATE mercasport_v2.club_memberships SET revoked_at=now() WHERE club_id=$1', [clubId]);
  assert.equal(await visible(), 0);
});

test('inscription : dans la même fenêtre, cinq envois par adresse normalisée et cinquante par IP', async () => {
  const reset = () => db.exec("UPDATE mercasport_v2.registration_limits SET expires_at = now() - interval '1 minute'");
  await reset();
  try {
    const email = 'limite@test.fr';
    for (let i = 0; i < 5; i++) assert.equal((await requestLink(email)).status, 202);
    const token = lastToken(email);
    assert.equal((await requestLink(' LIMITE@test.fr ')).status, 429);
    assert.equal(lastToken(email), token);
    assert.equal((await checkLink(token)).status, 200);
    await reset();
    for (let i = 0; i < 50; i++) assert.equal((await requestLink(`limite-${i}@test.fr`)).status, 202);
    assert.equal((await requestLink('derniere@test.fr')).status, 429);
    assert.equal(lastToken('derniere@test.fr'), undefined);
    await reset();
    assert.equal((await requestLink(email)).status, 202);
  } finally {
    await reset();
  }
});
