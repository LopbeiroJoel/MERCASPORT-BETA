// Le transport est utilisé tel quel, mais toutes les sorties réseau sont interceptées.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createMailer } = require('../backend/mail');

const authURL = 'https://oauth2.googleapis.com/token';
const sendURL = 'https://gmail.googleapis.com/gmail/v1/users/mercasport.contact%40gmail.com/messages/send';
const recipient = 'joueur+club@example.org';
const linkToken = 'a'.repeat(64);
const config = {
  NODE_ENV: 'production', REGISTRATION_MAIL_PROVIDER: 'gmail', APP_URL: 'https://test.example/',
  GMAIL_FROM: 'mercasport.contact@gmail.com', GMAIL_CLIENT_ID: 'client-fictif',
  GMAIL_CLIENT_SECRET: 'secret-fictif', GMAIL_REFRESH_TOKEN: 'renouvellement-fictif',
  MAIL_FROM: 'support@test.example', BREVO_API_KEY: 'brevo-fictif',
};
const authOK = () => Response.json({ access_token: 'acces-fictif', token_type: 'Bearer', expires_in: 3600 });

beforeEach(t => {
  Object.assign(process.env, config);
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async url => url === authURL ? authOK() : Response.json({ id: 'message' }));
});

test('Gmail en anglais : adresse exacte, OAuth séparé du message, un seul renouvellement simultané', async () => {
  const send = createMailer();
  const registration = () => send('registration', recipient, linkToken, 'en');
  assert.deepEqual(await Promise.all([registration(), registration()]), [true, true]);
  const [auth, first, second] = fetch.mock.calls.map(call => call.arguments);
  assert.equal(fetch.mock.callCount(), 3);
  assert.equal(auth[0], authURL);
  assert.equal(auth[1].method, 'POST');
  assert.equal(auth[1].redirect, 'error');
  assert.deepEqual(Object.fromEntries(auth[1].body), {
    grant_type: 'refresh_token', client_id: config.GMAIL_CLIENT_ID,
    client_secret: config.GMAIL_CLIENT_SECRET, refresh_token: config.GMAIL_REFRESH_TOKEN,
  });
  for (const [url, options] of [first, second]) {
    assert.equal(url, sendURL);
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer acces-fictif');
    assert.ok(options.signal instanceof AbortSignal);
    const raw = JSON.parse(options.body).raw;
    assert.match(raw, /^[a-zA-Z0-9_-]+$/);
    const mime = Buffer.from(raw, 'base64url').toString('utf8');
    const [headers, body] = mime.split('\r\n\r\n');
    assert.ok(headers.includes('From: MercaSport <mercasport.contact@gmail.com>'));
    assert.ok(headers.includes('To: <' + recipient + '>'));
    const encoded = headers.match(/Subject: =\?UTF-8\?B\?(.+)\?=/)[1];
    assert.equal(Buffer.from(encoded, 'base64').toString(), 'Confirm your email address');
    const text = Buffer.from(body, 'base64').toString();
    assert.match(text, /30 minutes/);
    assert.ok(text.includes('https://test.example/verifier-email.html?inscription=1#' + linkToken));
    assert.doesNotMatch(mime + text, /fictif/);
  }
});

test('la démo injectée prime sur Gmail et le reste des e-mails garde Brevo', async () => {
  const local = [];
  const demo = createMailer(message => local.push(message));
  assert.ok(await demo('registration', recipient, linkToken, 'fr'));
  assert.equal(local.length, 1);
  assert.equal(fetch.mock.callCount(), 0);
  const send = createMailer();
  for (const type of ['reset', 'newEmail', 'inactive']) {
    assert.ok(await send(type, recipient, linkToken, 'fr'));
  }
  assert.equal(fetch.mock.callCount(), 3);
  for (const call of fetch.mock.calls) {
    const [url, options] = call.arguments;
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(JSON.parse(options.body).sender.email, config.MAIL_FROM);
    assert.equal(options.headers.Authorization, undefined);
  }
});

test('configuration absente ou invalide : pas de réseau ni de repli sur le terminal ou Brevo', async () => {
  for (const key of ['GMAIL_FROM', 'GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN', 'APP_URL']) {
    delete process.env[key];
    assert.equal(await createMailer()('registration', recipient, linkToken, 'fr'), false);
    process.env[key] = config[key];
  }
  for (const url of ['http://test.example', 'https://localhost', 'https://127.0.0.1', 'https://a:b@test.example',
    'https://test.example/path', 'https://test.example/?q=1', 'https://test.example/#fragment']) {
    process.env.APP_URL = url;
    assert.equal(await createMailer()('registration', recipient, linkToken, 'fr'), false);
  }
  process.env.APP_URL = config.APP_URL;
  for (const to of ['x@example.org\r\nBcc: other@example.org', 'x@example.org,y@example.org', 'a,b@example.org']) {
    assert.equal(await createMailer()('registration', to, linkToken, 'fr'), false);
  }
  process.env.GMAIL_FROM = 'contact@autre.example';
  assert.equal(await createMailer()('registration', recipient, linkToken, 'fr'), false);
  process.env.GMAIL_FROM = config.GMAIL_FROM;
  process.env.REGISTRATION_MAIL_PROVIDER = 'inconnu';
  assert.equal(await createMailer()('registration', recipient, linkToken, 'fr'), false);
  delete process.env.BREVO_API_KEY;
  delete process.env.REGISTRATION_MAIL_PROVIDER;
  assert.equal(await createMailer()('registration', recipient, linkToken, 'fr'), false);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(console.log.mock.callCount(), 0);
});

test('un refus Gmail invalide le cache, sans renvoyer automatiquement le même lien', async () => {
  const send = createMailer();
  fetch.mock.mockImplementationOnce(async () => Response.json({ error: 'refus' }, { status: 401 }), 1);
  assert.equal(await send('registration', recipient, linkToken, 'fr'), false);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(await send('registration', recipient, 'b'.repeat(64), 'fr'), true);
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), [authURL, sendURL, authURL, sendURL]);
});

test('refus OAuth, délai dépassé ou réponse incomplète : aucun secret ni lien dans les journaux', async () => {
  const sensitive = [recipient, linkToken, config.GMAIL_CLIENT_SECRET, config.GMAIL_REFRESH_TOKEN].join(' ');
  fetch.mock.mockImplementationOnce(async () => new Response(sensitive, { status: 400 }));
  const send = createMailer();
  assert.equal(await send('registration', recipient, linkToken, 'fr'), false);
  assert.equal(fetch.mock.callCount(), 1);
  fetch.mock.mockImplementationOnce(async () => { throw new DOMException(sensitive, 'TimeoutError'); });
  assert.equal(await send('registration', recipient, linkToken, 'fr'), false);
  fetch.mock.mockImplementationOnce(async () => Response.json({}));
  assert.equal(await send('registration', recipient, linkToken, 'fr'), false);
  fetch.mock.mockImplementationOnce(async () => Response.json({}), 4);
  assert.equal(await send('registration', recipient, linkToken, 'fr'), false);
  assert.equal(fetch.mock.callCount(), 5);
  const messages = console.error.mock.calls.map(call => call.arguments.join(' ')).join('\n');
  assert.match(messages, /délai dépassé/);
  assert.doesNotMatch(messages, /example\.org|[a-f0-9]{64}|fictif|verifier-email/);
  assert.equal(console.log.mock.callCount(), 0);
});
