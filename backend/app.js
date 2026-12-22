// Assemble l'application : qui répond à quelle adresse.
// L'ordre compte : Express lit les lignes de haut en bas.
const express = require('express');
const path = require('node:path');
const { readSession } = require('./auth');
const { HttpError } = require('./validate');
const { createMailer, printMail } = require('./mail');
const { createLimits } = require('./limits');
const { SECURITY_HEADERS } = require('./headers');
const accountRoutes = require('./routes/account');
const registrationRoutes = require('./routes/registration');
const onboardingRoutes = require('./routes/onboarding');
const sportRoutes = require('./routes/sports');
const adRoutes = require('./routes/ads');
const applicationRoutes = require('./routes/applications');
const messageRoutes = require('./routes/messages');
const adminRoutes = require('./routes/admin');

// L'adresse de contact du site, écrite ici seulement : les pages la reçoivent par GET /site
// (js/layout.js remplit les liens marqués data-contact). Elle changera avec le nom de domaine.
const CONTACT_EMAIL = 'mercasport.contact@gmail.com';

// « demo » vaut true seulement avec « npm run demo » (base temporaire et données fictives).
// « sendMail » remplace la façon d'envoyer les e-mails : la démo les affiche, les tests les gardent.
function createApp(pool, { demo = false, sendMail } = {}) {
  const app = express();
  const sendLink = createMailer(sendMail ?? (demo ? printMail : undefined));
  const limits = createLimits(pool);
  app.disable('x-powered-by');
  if (process.env.VERCEL) app.set('trust proxy', 1);

  // Les consignes de sécurité, sur toutes les réponses (voir backend/headers.js).
  app.use((req, res, next) => { res.set(SECURITY_HEADERS); next(); });

  // 1. Le site : les fichiers HTML, CSS, JS et images.
  app.use(express.static(path.join(__dirname, '../frontend')));

  // 2. Un « middleware » est une étape par laquelle passe chaque demande.
  app.use(express.json({ limit: '20kb' })); // transforme le JSON reçu en objet : req.body
  app.use(readSession(pool));               // reconnaît la personne connectée : req.user
  app.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  // 3. L'API : les adresses qui renvoient des données en JSON.
  app.get('/site', (req, res) => res.json({ demo, contact: CONTACT_EMAIL })); // lu par js/layout.js
  app.use(registrationRoutes(pool, sendLink, limits));
  app.use(accountRoutes(pool, sendLink, limits));
  app.use(onboardingRoutes(pool));
  app.use(sportRoutes(pool));
  app.use(adRoutes(pool, limits));
  app.use(applicationRoutes(pool, sendLink, limits));
  app.use(messageRoutes(pool));
  app.use('/admin', adminRoutes(pool, sendLink));

  // 4. Aucune adresse n'a répondu.
  app.use((req, res) => res.status(404).json({ error: 'Page ou donnée introuvable.' }));

  // 5. Toutes les erreurs arrivent ici (Express le reconnaît à ses 4 paramètres).
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) {
      return res.status(error.status).json({ error: error.message, field: error.field });
    }
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON invalide.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Texte trop long.' });
    // On garde le détail pour nous : le visiteur ne doit pas voir une erreur SQL.
    console.error('Erreur API :', error.code || '', error.message);
    res.status(500).json({ error: 'Le serveur a rencontré un problème. Réessaie dans un instant.' });
  });

  return app;
}

module.exports = { createApp };
