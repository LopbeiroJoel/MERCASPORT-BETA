// Pour Vercel : copie le site dans public/, le dossier que l'hébergeur sert directement.
const fs = require('node:fs');
const path = require('node:path');

const target = path.join(__dirname, '../public');
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(path.join(__dirname, '../frontend'), target, { recursive: true });
console.log('Site copié dans public/.');
