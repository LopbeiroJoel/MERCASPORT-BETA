// Pour Vercel : copie le site dans public/, le dossier que l'hébergeur sert directement.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { isPreview, KEY_FILE } = require('../backend/preview-branch');

const target = path.join(__dirname, '../public');
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(path.join(__dirname, '../frontend'), target, { recursive: true });
console.log('Site copié dans public/.');

// Toutes les instances d'un même aperçu partagent cette clé éphémère. Le
// fichier reste côté serveur, hors de public/ et ignoré par Git (*.key).
if (isPreview()) fs.writeFileSync(KEY_FILE, randomBytes(32), { mode: 0o600 });
