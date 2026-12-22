// Vérifie ce que le navigateur envoie, avant de toucher à la base.
// Le HTML vérifie déjà les champs, mais n'importe qui peut appeler l'API sans passer par nos pages.

const DIVISIONS = ['N1', 'N2', 'N3', 'R1', 'R2', 'R3', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8'];
const FEET = ['Droit', 'Gauche', 'Deux pieds'];

// Une erreur prévue, avec son code HTTP (400, 404...) et le champ concerné.
class HttpError extends Error {
  constructor(status, message, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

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

function email(body) {
  const value = text(body, 'email', 'E-mail', { max: 255 }).toLowerCase();
  // La forme attendue : quelque chose @ quelque chose . quelque chose
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    throw new HttpError(400, 'E-mail : il manque un « @ » ou un domaine, par exemple nom@club.fr.', 'email');
  }
  return value;
}

function password(body) {
  const value = body?.password;
  if (typeof value !== 'string' || value.length < 10) {
    throw new HttpError(400, 'Mot de passe : 10 caractères minimum.', 'password');
  }
  if (value.length > 200) throw new HttpError(400, 'Mot de passe : 200 caractères maximum.', 'password');
  return value;
}

// Un identifiant dans l'adresse arrive en texte : « 7 » devient 7.
function id(value) {
  const number = Number(value);
  if (!/^\d+$/.test(value) || number < 1 || number > 2147483647) {
    throw new HttpError(400, 'Identifiant invalide.');
  }
  return number;
}

module.exports = { DIVISIONS, FEET, HttpError, text, choice, email, password, id };
