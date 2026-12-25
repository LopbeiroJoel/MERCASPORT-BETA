// Le site est fermé aux visiteurs : une page se lit sans compte seulement si son HTML porte class="open".
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const folder = path.join(__dirname, '../frontend');
const read = file => fs.readFileSync(path.join(folder, file), 'utf8');
const pages = fs.readdirSync(folder).filter(name => name.endsWith('.html'));

test('pages ouvertes sans compte : l’entrée, l’inscription, la connexion, « Qui sommes-nous ? » et les pages légales', () => {
  const open = pages.filter(page => /<html lang="fr" class="open">/.test(read(page)));
  assert.deepEqual(open.sort(), [
    'a-propos.html', 'confidentialite.html', 'connexion.html', 'index.html', 'inscription.html', 'mentions-legales.html',
    'mot-de-passe-oublie.html', 'nouveau-mot-de-passe.html', 'verifier-email.html',
  ]);
});

test('chaque page charge layout.js : c’est lui qui ferme la page aux visiteurs', () => {
  for (const page of pages) {
    const script = read(page).match(/<script type="module" src="(js\/[\w-]+\.js)"><\/script>/)?.[1];
    assert.ok(script, `${page} : pas de script`);
    assert.ok(script === 'js/layout.js' || /(from |import\(|import )"\.\/layout\.js"/.test(read(script)), `${page} : ${script} ne charge pas layout.js`);
  }
});

test('page d’entrée : les adresses mènent à l’inscription ou à la connexion', () => {
  const entry = read('index.html').match(/<div class="visitors-only">([\s\S]*?)<div class="members-only">/)[1];
  const links = [...entry.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
  assert.ok(links.length >= 7);
  // Un sport ajouté au site doit avoir sa tuile ici aussi : elles sont écrites à la main, pour s'afficher sans attendre le serveur.
  const courts = [...read('js/courts.js').matchAll(/^ {2}(\w+): \{$/gm)].map(match => match[1]);
  assert.deepEqual([...entry.matchAll(/<li data-sport="(\w+)">/g)].map(match => match[1]), courts);
  for (const link of links) assert.match(link, /^(inscription|connexion)\.html(\?retour=(publier\.html|sport\.html%3Fsport%3D\w+))?$/);
});

test('le menu s’affiche aussi sans compte : aucune de ses parties n’est réservée aux personnes connectées', () => {
  assert.ok(!read('js/layout.js').includes('members-only'));
  assert.doesNotMatch(read('css/base.css'), /html:not\(\.member\) #site-header/);
});

test('la page des favoris porte le nom de son lien dès l’affichage, et celle des offres garde le sien', () => {
  // js/lang.js choisit le titre avant l’affichage, avec un mot sur <html>. Ici, il s’exécute dans une fausse page.
  const words = search => {
    const names = [];
    vm.runInNewContext(read('js/lang.js'), {
      document: { documentElement: { lang: 'fr', classList: { add: name => names.push(name) } } },
      location: { search }, navigator: { language: 'fr-FR' }, localStorage: { getItem: () => null }, URLSearchParams,
    });
    return names;
  };
  for (const search of ['?favoris=1', '?favoris=1&page=2']) assert.deepEqual(words(search), ['favorites']);
  for (const search of ['', '?sport=football&q=favoris']) assert.deepEqual(words(search), []);

  const label = read('js/search.js').match(/add\(t\("([^"]+)"\), "offres\.html\?favoris=1"/)[1];
  const heading = read('offres.html').match(/<h1>(.*)<\/h1>/)[1];
  assert.equal(heading, `<span class="offers-title">Les offres</span><span class="favorites-title">${label}</span>`);
});

test('bouton de langue : un drapeau pour chaque langue, et son nom en toutes lettres pour les lecteurs d’écran', () => {
  const button = read('js/layout.js').match(/const languageButton = [\s\S]*?;\n/)[0];
  assert.match(button, /img\/drapeau-/);
  assert.match(button, /"aria-label": language/);
  for (const code of ['fr', 'en']) assert.match(read(`img/drapeau-${code}.svg`), /^<svg /);
});

test('« Se déconnecter » est à côté de « Profil » et dans les trois traits', () => {
  const header = read('js/layout.js').match(/function drawAccountLinks\(\) \{[\s\S]*?\n\}/)[0];
  assert.match(header, /accountLink\.replaceChildren\([^;]*logoutButton\(/);
  assert.match(header, /menuLinks\.replaceChildren\([^;]*logoutButton\(/);
});

// En CSS, la règle la plus précise gagne : un gris écrit avec plus de précision que le vert resterait affiché.
test('interrupteur : allumé, il passe au vert', () => {
  const css = read('css/motion.css');
  const [, off] = css.match(/^(.+) \{[^}]*background: var\(--bord\);/m);
  const [, on] = css.match(/^(.+):checked \{ background: var\(--gazon\); \}/m);
  assert.equal(on, off);
});
