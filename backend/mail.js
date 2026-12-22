// Le seul endroit qui envoie des e-mails.
// Avec BREVO_API_KEY, l'e-mail part par Brevo (un service qui envoie des e-mails pour nous).
// Sans clé (démo, tests, ordinateur perso), il est affiché dans le terminal : rien ne part.

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

// L'adresse du site, pour fabriquer les liens. On ne la lit jamais dans la demande du visiteur :
// sinon un pirate pourrait faire pointer le lien vers son propre site et voler le jeton.
function siteUrl() {
  return (process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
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
    headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'MercaSport', email: process.env.MAIL_FROM },
      to: [{ email: to }],
      subject,
      textContent: text,
    }),
    signal: AbortSignal.timeout(10000),               // abandonne au bout de 10 secondes
  });
  if (!response.ok) throw new Error(`Brevo a refusé l’e-mail (code ${response.status}).`);
}

// En ligne sans clé, on refuse d'afficher l'e-mail : les liens finiraient dans les journaux
// du serveur, et quiconque les lit pourrait prendre un compte.
function refuseToSend() {
  throw new Error('BREVO_API_KEY est vide : e-mail non envoyé.');
}

function chooseSender() {
  if (process.env.BREVO_API_KEY) return sendWithBrevo;
  return process.env.VERCEL ? refuseToSend : printMail;
}

// ----- Les messages -----
// Les durées doivent rester celles de TOKEN_HOURS, dans backend/auth.js.

const MESSAGES = {
  verify: {
    page: 'verifier-email.html',
    subject: 'Confirme ton adresse e-mail',
    text: link => `Bonjour,

Bienvenue sur MercaSport. Pour confirmer ton adresse e-mail, ouvre ce lien :
${link}

Il est valable 24 heures. Si tu n'as pas créé de compte, ignore ce message.`,
  },
  newEmail: {
    page: 'verifier-email.html',
    subject: 'Confirme ta nouvelle adresse e-mail',
    text: link => `Bonjour,

Tu as demandé à utiliser cette adresse pour ton compte MercaSport. Pour confirmer, ouvre ce lien :
${link}

Il est valable 24 heures. Si tu n'as rien demandé, ignore ce message : rien ne changera.`,
  },
  reset: {
    page: 'nouveau-mot-de-passe.html',
    subject: 'Choisis un nouveau mot de passe',
    text: link => `Bonjour,

Pour choisir un nouveau mot de passe MercaSport, ouvre ce lien :
${link}

Il est valable 1 heure et ne sert qu'une fois. Si tu n'as rien demandé, ignore ce message : ton mot de passe ne change pas.`,
  },
};

// Renvoie la fonction sendLink(type, destinataire, jeton), utilisée par les routes.
// Le jeton est placé après « # » : le navigateur n'envoie jamais cette partie au serveur,
// elle ne finit donc pas dans les journaux de l'hébergeur.
// Si l'envoi échoue, l'erreur est notée ici et l'action du site réussit quand même.
function createMailer(send = chooseSender()) {
  return async function sendLink(kind, to, token) {
    const message = MESSAGES[kind];
    try {
      await send({ to, subject: message.subject, text: message.text(`${siteUrl()}/${message.page}#${token}`) });
    } catch (error) {
      console.error('E-mail non envoyé :', error.message);
    }
  };
}

module.exports = { createMailer, printMail };
