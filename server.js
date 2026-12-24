// Point de départ du serveur.
// « npm start » exécute ce fichier ; Vercel (l'hébergeur) l'importe.
const express = require('express');
const { createApp } = require('./backend/app');

// Vercel identifie le serveur grâce à l'import direct d'Express dans ce fichier.
const app = express();
const preview = process.env.VERCEL_ENV === 'preview' &&
  process.env.VERCEL_GIT_COMMIT_REF === 'codex/integration-mercasport-v2';
const pool = preview ? require('./backend/preview').createPreviewPool() : require('./backend/db');
createApp(pool, { app, preview });
module.exports = app;

// Vrai seulement quand on lance ce fichier directement (pas quand Vercel l'importe).
if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => console.log(`MercaSport : http://localhost:${port}`));
}
