// Envoi des confirmations uniquement. Le client OAuth du serveur demande gmail.send.
// On cible le compte nommé, afin qu’une autorisation d’un autre compte ne change pas l’expéditeur.
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GMAIL_URL = 'https://gmail.googleapis.com/gmail/v1/users/';

// Un seul destinataire, sans nom d’affichage ni liste d’adresses dans l’en-tête To.
function rawMessage(from, { to, subject, text }) {
  if (!/^[^@]+@[^@]+\.[^@]+$/u.test(to) || /[\s\x00-\x1f\x7f,;:<>()"\\]/u.test(to)) {
    throw new Error('Destinataire invalide.');
  }
  const body = Buffer.from(text.replace(/\r?\n/g, '\r\n')).toString('base64');
  const mime = [
    `From: MercaSport <${from}>`,
    `To: <${to}>`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    ...body.match(/.{1,76}/g),
    '',
  ].join('\r\n');
  return Buffer.from(mime).toString('base64url');
}

function createGmailSender() {
  const from = process.env.GMAIL_FROM?.trim();
  const clientId = process.env.GMAIL_CLIENT_ID?.trim();
  const clientSecret = process.env.GMAIL_CLIENT_SECRET?.trim();
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN?.trim();
  let token, refreshing;

  async function refresh(signal) {
    const response = await fetch(TOKEN_URL, {
      method: 'POST', redirect: 'error', signal,
      body: new URLSearchParams({
        client_id: clientId, client_secret: clientSecret,
        grant_type: 'refresh_token', refresh_token: refreshToken,
      }),
    });
    if (!response.ok) throw new Error('Autorisation Gmail refusée.');
    const result = await response.json();
    if (!result.access_token || typeof result.access_token !== 'string' || result.token_type !== 'Bearer') {
      throw new Error('Réponse OAuth invalide.');
    }
    // Marge d’une minute. Aucun jeton d’accès n’est écrit sur disque.
    const lifetime = Number.isFinite(result.expires_in) ? result.expires_in : 0;
    return { value: result.access_token, until: Date.now() + (lifetime - 60) * 1000 };
  }

  return async function sendWithGmail(message) {
    if (!/^[a-z0-9.]+@gmail\.com$/i.test(from) || !clientId || !clientSecret || !refreshToken) {
      throw new Error('Configuration Gmail incomplète.');
    }
    const raw = rawMessage(from, message);
    const signal = AbortSignal.timeout(10000);
    if (!token || token.until <= Date.now()) {
      refreshing ??= refresh(signal).finally(() => { refreshing = null; });
      token = await refreshing;
    }
    const current = token;
    const response = await fetch(GMAIL_URL + encodeURIComponent(from) + '/messages/send', {
      method: 'POST', redirect: 'error', signal,
      headers: { Authorization: 'Bearer ' + current.value, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw }),
    });
    // Ne jamais réexpédier automatiquement un lien dont la livraison est incertaine.
    if (response.status === 401 && token === current) token = null;
    if (!response.ok || !(await response.json()).id) throw new Error('Envoi Gmail non confirmé.');
  };
}

module.exports = { createGmailSender };
