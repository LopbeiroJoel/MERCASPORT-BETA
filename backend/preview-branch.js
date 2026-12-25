// L'aperçu Vercel de la branche d'intégration : un site de démonstration en ligne, avec des données fictives.
// Ce fichier dit seulement si on y est. Partout ailleurs, le site utilise la base de DATABASE_URL_V2 (voir db.js).
// server.js et scripts/build.js posent la même question : la réponse est écrite ici seulement.
const path = require('node:path');

const isPreview = () => process.env.VERCEL_ENV === 'preview'
  && process.env.VERCEL_GIT_COMMIT_REF === 'codex/integration-mercasport-v2';

// La clé de l'aperçu, écrite par scripts/build.js et lue par preview.js. Jamais dans Git (*.key) ni dans public/.
const KEY_FILE = path.join(__dirname, 'preview.key');

module.exports = { isPreview, KEY_FILE };
