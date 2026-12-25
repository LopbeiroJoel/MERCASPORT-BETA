// L'envoi des e-mails. Leurs textes sont dans backend/mail-texts.js.
// Les routes passent toutes par ce fichier. Seule l'inscription peut choisir Gmail.
const { createGmailSender } = require('./gmail');
const { MESSAGES } = require('./mail-texts');

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
// L'adresse publique de l'équipe, écrite ici seulement : les pages la reçoivent par GET /site (js/layout.js remplit
// les liens marqués data-contact), et les e-mails où l'on peut vouloir répondre la donnent aussi.
// Elle changera avec le nom de domaine.
const CONTACT_EMAIL = 'mercasport.contact@gmail.com';
const MAIL_TIMEOUT = 3000;     // 3 secondes : la personne attend devant la page pendant l'envoi

// L'adresse du site, pour fabriquer les liens. On ne la lit jamais dans la demande du visiteur :
// sinon un pirate pourrait faire pointer le lien vers son propre site et voler le jeton.
const localUrl = () => `http://localhost:${process.env.PORT || 3000}`;
function siteUrl() {
  return (process.env.APP_URL || localUrl()).replace(/\/+$/, '');
}

// ----- Les façons d'envoyer un e-mail -----
// Chacune reçoit { to, subject, text } : le destinataire, l'objet et le texte.

function printMail({ to, subject, text }) {
  console.log(`\n----- E-mail (non envoyé) -----\nÀ : ${to}\nObjet : ${subject}\n\n${text}\n-------------------------------\n`);
}

async function sendWithBrevo({ to, subject, text }) {
  if (!process.env.MAIL_FROM) throw new Error('MAIL_FROM est vide : impossible d’envoyer un e-mail.');
  const response = await fetch(BREVO_URL, {
    method: 'POST',
    redirect: 'error',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'MercaSport', email: process.env.MAIL_FROM },
      to: [{ email: to }],
      subject,
      textContent: text,
    }),
    signal: AbortSignal.timeout(MAIL_TIMEOUT),        // abandonne si Brevo ne répond pas
  });
  if (!response.ok) throw new Error(`Brevo a refusé l’e-mail (code ${response.status}).`);
}

// En ligne sans clé, on refuse d'afficher l'e-mail : les liens finiraient dans les journaux
// du serveur, et quiconque les lit pourrait prendre un compte.
function refuseToSend() {
  throw new Error('Transport non configuré.');
}

function chooseSender() {
  if (process.env.BREVO_API_KEY) return sendWithBrevo;
  return process.env.VERCEL || process.env.NODE_ENV === 'production' ? refuseToSend : printMail;
}

function registrationSender(defaultSender) {
  switch (process.env.REGISTRATION_MAIL_PROVIDER?.trim() || 'auto') {
    case 'auto': return defaultSender;
    case 'brevo': return process.env.BREVO_API_KEY ? sendWithBrevo : refuseToSend;
    case 'gmail': return createGmailSender();
    default: return refuseToSend;
  }
}

// Un lien destiné à une boîte réelle doit renvoyer vers le site configuré.
function registrationOrigin() {
  const url = new URL(process.env.APP_URL);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      url.pathname !== '/' || /(^|\.)localhost\.?$|^127\.|^\[::1\]$/i.test(url.hostname)) {
    throw new Error('APP_URL doit être l’origine HTTPS du site.');
  }
  return url.origin;
}

// Renvoie la fonction sendLink(type, destinataire, jeton, langue, valeurs), utilisée par les routes.
// Elle renvoie true si l'e-mail est parti, false sinon. Le jeton peut être null (lien sans jeton).
// Le jeton est placé après « # » : le navigateur n'envoie jamais cette partie au serveur,
// elle ne finit donc pas dans les journaux de l'hébergeur.
// La fonction injectée pour la démo ou les tests prime toujours sur les services externes.
function createMailer(injected) {
  const regular = injected ?? chooseSender();
  const registration = injected ?? registrationSender(regular);
  // La démo en terminal doit rester sur son port local, même avec APP_URL en production.
  const defaultOrigin = injected === printMail ? localUrl : siteUrl;
  const registrationUrl = injected || registration === printMail ? defaultOrigin : registrationOrigin;
  return async function sendLink(kind, to, token, lang, values = {}) {
    const { page, ...versions } = MESSAGES[kind];
    const message = versions[lang] || versions.fr;
    const read = part => (typeof part === 'function' ? part(values) : part);
    const send = kind === 'registration' ? registration : regular;
    try {
      const origin = kind === 'registration' ? registrationUrl() : defaultOrigin();
      const target = new URL(read(page), origin + '/');
      if (kind === 'registration' && values.retour) target.searchParams.set('retour', values.retour);
      if (token) target.hash = token;
      const text = message.text(target.href, { ...values, settings: `${origin}/profil.html`, contact: CONTACT_EMAIL });
      await send({ to, subject: read(message.subject), text });
      return true;
    } catch (error) {
      // Une exception réseau peut contenir le lien, la réponse distante ou des identifiants.
      console.error('E-mail non envoyé', kind, error?.name === 'TimeoutError' ? 'délai dépassé' : 'vérifier le transport');
      return false;
    }
  };
}

module.exports = { createMailer, printMail, siteUrl, CONTACT_EMAIL };
