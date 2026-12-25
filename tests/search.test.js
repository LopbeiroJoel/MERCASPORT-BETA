const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Les modules du navigateur sont en ES modules, le serveur et ses tests en CommonJS.
const load = name => import('data:text/javascript,' + encodeURIComponent(
  fs.readFileSync(path.join(__dirname, '../frontend/js', name), 'utf8')));
let siteLinks, searchOptions, selectedOption, FIXED_SPORTS, english;
before(async () => {
  ({ siteLinks, searchOptions, selectedOption, FIXED_SPORTS } = await load('search.js'));
  const { EN } = await load('en.js');
  english = text => EN[text] ?? text;
});

const player = { role: 'player' }, club = { role: 'club' }, admin = { role: 'admin' };
const destinations = links => links.map(item => item.href).filter(Boolean);
const visible = (links, slot) => destinations(links.filter(item => item.slot === slot));

test('visiteur : publier, les offres et les deux accès au compte sont les seuls liens du haut de page', () => {
  const links = siteLinks({ account: null, currentSport: 'basket', keepReturn: href => href + '?retour=publier.html' });
  assert.deepEqual(visible(links, 'main'), ['publier.html?sport=basket']);
  assert.deepEqual(visible(links, 'offers'), ['offres.html']);
  assert.deepEqual(visible(links, 'account'), ['inscription.html?retour=publier.html', 'connexion.html?retour=publier.html']);
  const pages = destinations(links);
  for (const page of ['a-propos.html', 'mot-de-passe-oublie.html', 'confidentialite.html', 'mentions-legales.html']) {
    assert.ok(pages.includes(page), page);
  }
  assert.ok(!pages.some(page => /^(admin|club|profil|messages|equipes|candidatures|mon-parcours)\./.test(page)));
});

test('visiteur : les trois traits mènent à l’accueil et à « Qui sommes-nous ? », sans bouton de déconnexion', () => {
  const links = siteLinks({ account: null });
  assert.deepEqual(visible(links, 'menu'), ['index.html', 'a-propos.html']);
  assert.ok(!links.some(item => item.action === 'logout'));
});

test('« Accueil » est le premier lien du menu pour tout le monde, avant « Inscription »', () => {
  for (const account of [null, undefined, player, club, admin, { ...player, incomplete: true }]) {
    assert.equal(visible(siteLinks({ account }), 'menu')[0], 'index.html');
  }
  const pages = destinations(siteLinks({ account: null }));
  assert.ok(pages.indexOf('index.html') < pages.indexOf('inscription.html'));
});

test('les sports du menu d’un visiteur sont ceux de la base, avec les mêmes noms et dans le même ordre', () => {
  // Le serveur ne donne pas sa liste sans compte : celle du menu est écrite à la main. Ce test empêche de l’oublier.
  const schema = fs.readFileSync(path.join(__dirname, '../database/schema.sql'), 'utf8');
  const rows = schema.match(/INSERT INTO sports[^;]*;/i)[0].matchAll(/\('(\w+)',\s*'([^']+)'/g);
  assert.deepEqual(FIXED_SPORTS, [...rows].map(([, code, label]) => ({ code, label })));
});

test('la recherche conserve les droits du joueur, du club et de l’administration', () => {
  const players = siteLinks({ account: player }), clubs = siteLinks({ account: club }), admins = siteLinks({ account: admin });
  // Une seule action principale par rôle : le bouton orange du haut de page.
  assert.deepEqual(visible(players, 'main'), ['candidatures.html']);
  assert.deepEqual(visible(clubs, 'main'), ['publier.html']);
  assert.deepEqual(visible(admins, 'main'), ['admin.html']);
  assert.deepEqual(visible(siteLinks({ account: { ...player, incomplete: true } }), 'main'), ['mon-parcours.html']);
  for (const links of [players, clubs, admins]) {
    const pages = destinations(links);
    assert.deepEqual(visible(links, 'offers'), ['offres.html']);
    assert.deepEqual(visible(links, 'account'), ['profil.html']);
    assert.equal(new Set(pages).size, pages.length);
    assert.ok(!pages.some(page => /^(inscription|connexion)\./.test(page)));
    assert.equal(pages.includes('mon-parcours.html'), links === players);
    assert.equal(pages.includes('candidatures.html'), links === players);
    assert.equal(pages.includes('club.html'), links === clubs);
    assert.equal(pages.includes('fiche-club.html'), links === clubs);
    assert.equal(pages.includes('admin.html'), links === admins);
    assert.equal(pages.includes('messages.html'), links !== admins);
    assert.equal(pages.includes('equipes.html'), links !== admins);
    assert.equal(pages.includes('profil.html#alerts-form'), links !== admins);
  }
});

test('le club et le joueur ont leurs pages dans la barre du haut, et toujours dans le menu pour le téléphone', () => {
  const bar = account => destinations(siteLinks({ account }).filter(item => item.bar));
  const expected = [
    [club, ['club.html', 'equipes.html', 'messages.html']],
    [player, ['mon-parcours.html', 'equipes.html', 'messages.html', 'offres.html?favoris=1']],
  ];
  for (const [account, pages] of expected) {
    assert.deepEqual(bar(account), pages);
    assert.deepEqual(visible(siteLinks({ account }), 'menu').filter(page => pages.includes(page)), pages);
  }
  for (const account of [null, undefined, admin, { ...club, incomplete: true }, { ...player, incomplete: true }]) {
    assert.deepEqual(bar(account), []);
  }
});

test('session inconnue ou profil à terminer : aucune option réservée à un compte complet', () => {
  for (const account of [undefined, { ...player, incomplete: true }, { ...club, incomplete: true }]) {
    const pages = destinations(siteLinks({ account }));
    assert.equal(pages.includes('mon-parcours.html'), !!account);
    assert.equal(pages.includes('profil.html'), !!account);
    assert.ok(!pages.some(page => /^(publier|club|equipes|messages|candidatures|inscription|connexion|admin)\./.test(page)));
  }
});

test('toutes les options sans saisie, puis filtrage par mots avec ou sans accents et en anglais', () => {
  const sports = [{ code: 'basket', label: 'Basket' }];
  const links = siteLinks({ account: player, sports });
  assert.deepEqual(searchOptions(links, '   '), links);
  assert.equal(searchOptions(links, 'ÉQuIpE')[0].href, 'equipes.html');
  assert.equal(searchOptions(links, 'passe MOT')[0].href, 'profil.html#password-form');
  assert.equal(searchOptions(links, 'a propos')[0].href, 'a-propos.html');
  assert.equal(searchOptions(links, 'basket')[0].href, 'sport.html?sport=basket');
  assert.equal(searchOptions(siteLinks({ account: player }, english), 'password')[0].href, 'profil.html#password-form');
  assert.equal(searchOptions(siteLinks({ account: admin }), 'signalements')[0].href, 'admin.html#reports-title');
});

test('une recherche libre dans les offres reste disponible et ne change jamais de destination', () => {
  const links = siteLinks({ account: player });
  const special = 'Paris & Lyon #2 ?sport=volley';
  const options = searchOptions(links, '  ' + special + '  ');
  assert.equal(options.length, 1);
  const target = new URL(options[0].href, 'https://mercasport.example');
  assert.equal(target.pathname, '/offres.html');
  assert.deepEqual([...target.searchParams], [['q', special]]);
  assert.equal(searchOptions(links, 'profil').at(-1).href, 'offres.html?q=profil');
  assert.ok(!searchOptions(links, 'admin').some(item => item.href?.startsWith('admin.html')));
});

test('les quatre rubriques de l’équipe pointent vers leur section pour le joueur et le club', () => {
  for (const account of [player, club]) {
    const links = siteLinks({ account });
    for (const section of ['invitations', 'calendrier', 'composition', 'groupe']) {
      assert.equal(searchOptions(links, section)[0].href, 'equipes.html#' + section);
    }
  }
});

test('Entrée ouvre la rubrique demandée sans jamais déclencher une déconnexion, une exportation ou un changement de langue implicites', () => {
  const links = siteLinks({ account: player });
  const select = (query, selected = -1) => selectedOption(searchOptions(links, query), query, selected);
  assert.equal(select(''), undefined);
  assert.equal(select('calendrier').href, 'equipes.html#calendrier');
  assert.equal(select('score').href, 'equipes.html#calendrier');
  assert.equal(select('chat privé').href, 'messages.html');
  assert.equal(select('line-up').href, 'equipes.html#composition');
  assert.equal(select('profil', 1).href, 'offres.html?q=profil');
  assert.equal(select('déconnecter').href, 'offres.html?q=d%C3%A9connecter');
  assert.equal(select('déconnecter', 0).action, 'logout');
  assert.equal(select('langue').href, 'offres.html?q=langue');
  assert.equal(select('télécharger').href, 'offres.html?q=t%C3%A9l%C3%A9charger');
});
