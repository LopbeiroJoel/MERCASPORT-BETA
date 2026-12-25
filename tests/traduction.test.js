// Vérifie que chaque texte du site a sa traduction dans frontend/js/en.js.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const list = (folder, end) => fs.readdirSync(path.join(root, folder)).filter(name => name.endsWith(end)).map(name => `${folder}/${name}`);
const matches = (text, regex) => [...text.matchAll(regex)].map(match => match[1]);
// Retire les commentaires //, sans toucher aux adresses https://.
const withoutComments = code => code.replace(/(^|\s)\/\/.*$/gm, '$1');

const ACCENTS = /[àâéèêëîïôùûçœ’…«]/i;
let EN, EN_CODES;

before(async () => {
  // en.js est écrit pour le navigateur : on le charge comme un module à partir de son texte.
  ({ EN, EN_CODES } = await import('data:text/javascript,' + encodeURIComponent(read('frontend/js/en.js'))));
});

test('pages HTML : tous les textes sont traduits', () => {
  const missing = [];
  for (const file of list('frontend', '.html')) {
    // Les pages légales ont une version complète par langue (<article lang="...">) : vérifiées plus bas.
    const html = read(file).replace(/<!--[\s\S]*?-->/g, '').replace(/<article lang="(fr|en)">[\s\S]*?<\/article>/g, '');
    const texts = [...matches(html, />([^<]+)</g), ...matches(html, /(?:placeholder|aria-label)="([^"]+)"/g), ...matches(html, /name="description" content="([^"]+)"/g)];
    for (const text of texts.map(item => item.trim())) {
      if (/\p{L}{2}/u.test(text) && !(text in EN) && !['MercaSport', 'Colmar'].includes(text)) missing.push(`${file} : ${text}`);
    }
    assert.ok(html.includes('js/lang.js'), `${file} : ajouter <script src="js/lang.js"></script> avant les feuilles de style`);
  }
  assert.deepEqual(missing, []);
});

test('scripts : chaque t("...") est traduit, et aucun texte accentué n’est oublié', () => {
  const missing = [];
  for (const file of list('frontend/js', '.js')) {
    if (/\/(en|courts|lang|i18n)\.js$/.test(file)) continue;
    const code = withoutComments(read(file));
    // plural(3, "offre") traduit aussi son deuxième texte.
    for (const text of [...matches(code, /\bt\("([^"]*)"/g), ...matches(code, /\bplural\([^"()]*(?:\([^()]*\)[^"()]*)*, "([^"]+)"\)/g)]) if (!(text in EN)) missing.push(`${file} : ${text}`);
    // Un texte français écrit sans t(...) resterait en français.
    for (const [literal, before] of [...code.matchAll(/(\bt\(|tMessage\([^"`]*)?("[^"\n]*"|`[^`]*`)/g)].map(match => [match[2], match[1]])) {
      if (ACCENTS.test(literal) && !before && literal !== '"Français"') missing.push(`${file} : ${literal} n’est pas dans t(...)`);
    }
  }
  assert.deepEqual(missing, []);
});

test('base et serveur : postes, divisions et messages d’erreur sont traduits', () => {
  const schema = read('database/schema.sql');
  const labels = matches(schema.slice(schema.indexOf('INSERT INTO sports')), /'([^']+)', \d+\)/g);
  assert.ok(labels.length > 60);
  assert.deepEqual(labels.filter(label => !(label in EN)), []);
  const football = matches(schema, /\('football', '([A-Z]{2,3})', '[A-ZÉ][^']*', \d+\)/g).filter(code => !/\d/.test(code));
  assert.deepEqual(football.filter(code => !EN_CODES.football[code]), []);

  const files = ['backend/app.js', 'backend/auth.js', 'backend/validate.js', 'backend/reports.js', ...list('backend/routes', '.js')];
  const messages = files.flatMap(file => matches(withoutComments(read(file)), /(?:HttpError\(\d+, |error: |\? |: )'([^']+[.])'/g));
  // Les messages qui contiennent une adresse : `... envoyé à ${mail}.` correspond à « ... envoyé à {email}. »
  messages.push(...files.flatMap(file => matches(withoutComments(read(file)), /message: `([^`]+)`/g)).map(text => text.replace(/\$\{[^}]+\}/, '{email}')));
  assert.ok(messages.length > 15);
  const translated = message => {
    const parts = message.match(/^(.+?) : (.+)$/);               // « Titre : 5 caractères minimum. »
    return message in EN || (parts && parts[1] in EN && parts[2].replace(/\d+/, '{n}') in EN);
  };
  assert.deepEqual(messages.filter(message => !translated(message)), []);
});

test('un texte n’est traduit qu’une fois : deux lignes pour le même texte se contrediraient en silence', () => {
  const keys = matches(read('frontend/js/en.js'), /^ {2}"((?:[^"\\]|\\.)*)": /gm);
  assert.ok(keys.length > 500);
  assert.deepEqual(keys.filter((key, i) => keys.indexOf(key) !== i), []);
});

test('les mots entre accolades sont les mêmes dans les deux langues', () => {
  const names = text => matches(text, /\{(\w+)\}/g).sort();
  for (const [french, english] of Object.entries(EN)) assert.deepEqual(names(english), names(french), french);
});

test('pages légales : une version française et une version anglaise, avec les mêmes parties', () => {
  for (const file of ['frontend/confidentialite.html', 'frontend/mentions-legales.html']) {
    const html = read(file);
    const versions = Object.fromEntries(['fr', 'en'].map(lang => [lang, html.match(new RegExp(`<article lang="${lang}">([\\s\\S]*?)</article>`))?.[1] ?? '']));
    const count = (text, regex) => (text.match(regex) || []).length;
    for (const [what, regex] of [['titres', /<h2>/g], ['points', /<li>/g], ['[À COMPLÉTER]', /\[À COMPLÉTER/g], ['liens de contact', /data-contact/g]]) {
      assert.equal(count(versions.en, regex), count(versions.fr, regex), `${file} : pas le même nombre de ${what}`);
    }
    assert.ok(count(versions.fr, /<h2>/g) >= 4, file);
  }
});
