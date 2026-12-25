// Vérifie ce que le navigateur envoie, avant de toucher à la base.
// Le HTML vérifie déjà les champs, mais n'importe qui peut appeler l'API sans passer par nos pages.

const FEET = ['Droit', 'Gauche', 'Deux pieds'];

// Une erreur prévue, avec son code HTTP (400, 404...) et le champ concerné.
class HttpError extends Error {
  constructor(status, message, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

const invalidId = () => new HttpError(400, 'Identifiant invalide.');

// Renvoie le texte sans espaces autour, ou lance une erreur 400.
function text(body, field, label, { max, min = 1, optional = false }) {
  const raw = body?.[field];
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value && optional) return '';
  if (value.length < min) {
    throw new HttpError(400, min > 1 ? `${label} : ${min} caractères minimum.` : `${label} : champ à remplir.`, field);
  }
  if (value.length > max) throw new HttpError(400, `${label} : ${max} caractères maximum.`, field);
  return value;
}

// La valeur doit faire partie d'une liste ; vide = null si elle est facultative.
function choice(body, field, label, allowed, { optional = false } = {}) {
  const value = body?.[field];
  if (optional && (value === undefined || value === null || value === '')) return null;
  if (!allowed.includes(value)) throw new HttpError(400, `${label} : choix invalide.`, field);
  return value;
}

// Une valeur true ou false.
function flag(body, field) {
  if (typeof body?.[field] !== 'boolean') throw new HttpError(400, 'Demande invalide : true ou false attendu.');
  return body[field];
}

function email(body) {
  const value = text(body, 'email', 'E-mail', { max: 255 }).toLowerCase();
  // La forme attendue : quelque chose @ quelque chose . quelque chose
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    throw new HttpError(400, 'E-mail : il manque un « @ » ou un domaine, par exemple nom@club.fr.', 'email');
  }
  return value;
}

async function password(body) {
  // Les mêmes règles que sur la page. En ligne, ce fichier arrive au serveur grâce à vercel.json (includeFiles).
  const { validPassword } = await import('../frontend/js/password-rules.mjs');
  const value = body?.password;
  if (!validPassword(value)) {
    throw new HttpError(400, 'Utilise 10 à 200 caractères avec au moins une majuscule, une minuscule, un chiffre et un caractère spécial. Les espaces ne comptent pas comme caractères spéciaux.', 'password');
  }
  return value;
}

// Un site web. On n'accepte que http et https : un lien « javascript: » exécuterait du code
// chez l'admin qui clique dessus.
function website(body) {
  const value = text(body, 'website', 'Site ou page officielle du club', { max: 250 });
  let url;
  try { url = new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value); } catch { url = null; }
  if (!url || !url.hostname.includes('.') || url.username || url.href.length > 300) {
    throw new HttpError(400, 'Site ou page officielle du club : adresse à vérifier, par exemple www.monclub.fr.', 'website');
  }
  return url.href;
}

// Un identifiant dans l'adresse arrive en texte : « 7 » devient 7. Le maximum est celui d'un INTEGER.
function id(value) {
  const number = Number(value);
  if (!/^\d+$/.test(value) || number < 1 || number > 2147483647) throw invalidId();
  return number;
}

// Un identifiant BIGINT : trop grand pour les nombres de JavaScript, il reste du texte.
function bigId(value) {
  if (!['string', 'number'].includes(typeof value)) throw invalidId();
  const key = String(value);
  if (!/^[1-9][0-9]{0,18}$/.test(key) || BigInt(key) > 9223372036854775807n
      || (typeof value === 'number' && !Number.isSafeInteger(value))) {
    throw invalidId();
  }
  return key;
}

// Le numéro de version d'une fiche que plusieurs personnes modifient : la convocation, la composition, le score.
// La page renvoie celui qu'elle affichait. S'il a changé entre-temps, on refuse, pour ne pas effacer l'autre modification.
const isRevision = value => Number.isSafeInteger(value) && value >= 0;

// La langue de la page, annoncée par frontend/js/api.js : l'e-mail part dans la même.
const langOf = req => req.acceptsLanguages('fr', 'en') || 'fr';

// Lit le sport et ce qui en dépend : le poste, la division, et le pied fort au football.
// Les choix permis viennent de la base : ajouter un sport ne demande rien ici.
async function sportFields(pool, body, { optional = false } = {}) {
  const codes = async (sql, values) => (await pool.query(sql, values)).rows.map(row => row.code);
  const sport = choice(body, 'sport_code', 'Sport', await codes('SELECT code FROM sports'), { optional });
  return {
    sport,
    position: choice(body, 'position_code', 'Poste',
      await codes('SELECT code FROM positions WHERE sport_code = $1', [sport]), { optional }),
    division: optional ? null : choice(body, 'division', 'Division',
      await codes('SELECT code FROM divisions WHERE sport_code = $1', [sport])),
    foot: sport === 'football' ? choice(body, 'foot', 'Pied fort', FEET, { optional: true }) : null,
  };
}

module.exports = {
  FEET, HttpError, invalidId, text, choice, flag, email, password, website, id, bigId, isRevision, langOf, sportFields,
};
