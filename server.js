// Point de départ du serveur.
// « npm start » exécute ce fichier ; Vercel (l'hébergeur) l'importe.
const pool = require('./backend/db');
const { createApp } = require('./backend/app');

const app = createApp(pool);
module.exports = app;

// Vrai seulement quand on lance ce fichier directement (pas quand Vercel l'importe).
if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => console.log(`MercaSport : http://localhost:${port}`));
}
