// Connexion à PostgreSQL.
// Un « pool » garde quelques connexions ouvertes et les prête aux routes,
// au lieu d'en ouvrir une nouvelle à chaque demande.
const { Pool } = require('pg');

if (!process.env.DATABASE_URL_V2) {
  throw new Error('DATABASE_URL_V2 est vide. Remplis le fichier .env, ou lance « npm run demo ».');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL_V2,
  max: 5,
  connectionTimeoutMillis: 5000,
});
pool.on('error', () => console.error('Connexion PostgreSQL interrompue.'));

// Sur Vercel, ferme proprement les connexions quand le serveur se met en veille.
if (process.env.VERCEL) require('@vercel/functions').attachDatabasePool(pool);

module.exports = pool;
