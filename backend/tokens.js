// Les jetons : un secret tiré au hasard, que la personne garde (son cookie, un lien reçu par e-mail, une invitation).
// La base n'en garde que l'empreinte, un calcul à sens unique : inutilisable si elle fuit.
const { randomBytes, createHash } = require('node:crypto');

// 64 caractères de 0 à 9 et de a à f.
const newToken = () => randomBytes(32).toString('hex');
const isToken = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

const fingerprint = token => createHash('sha256').update(token).digest('hex');

module.exports = { newToken, isToken, fingerprint };
