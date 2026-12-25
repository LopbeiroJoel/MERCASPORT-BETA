// Point de départ du serveur.
// « npm start » exécute ce fichier ; Vercel (l'hébergeur) l'importe.
const express = require('express');
const { createApp } = require('./backend/app');
const { createPreviewPool } = require('./backend/preview');
const { isPreview } = require('./backend/preview-branch');

const preview = isPreview();
const previewURL = process.env.MERCASPORT_PREVIEW_DATABASE_URL;
if (!preview && previewURL !== undefined) {
  throw new Error('MERCASPORT_PREVIEW_DATABASE_URL est réservée à l’aperçu de la branche d’intégration.');
}

// db.js s'arrête si DATABASE_URL_V2 est vide : on ne le charge que si on s'en sert.
const pool = preview ? createPreviewPool(previewURL) : require('./backend/db');

// Vercel identifie le serveur grâce à l'import direct d'Express dans ce fichier.
const app = express();
createApp(pool, { app, preview, previewPersistent: previewURL !== undefined });
module.exports = app;

// Vrai seulement quand on lance ce fichier directement (pas quand Vercel l'importe).
if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => console.log(`MercaSport : http://localhost:${port}`));
}
