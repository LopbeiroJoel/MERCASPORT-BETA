// De petites aides pour interroger la base. « db » : le pool, ou le client d'une transaction (voir transaction.js).
// PostgreSQL remplace lui-même $1, $2... par les valeurs données : rien n'est collé dans le SQL (injection SQL).

// La première ligne de la réponse, ou undefined s'il n'y en a pas.
const one = async (db, sql, values) => (await db.query(sql, values)).rows[0];

// Toutes les lignes de la réponse.
const all = async (db, sql, values) => (await db.query(sql, values)).rows;

// Pour chercher un texte n'importe où dans une colonne, avec ILIKE.
// % et _ ont un sens spécial dans LIKE : on les neutralise.
const contains = value => `%${value.replace(/[\\%_]/g, '\\$&')}%`;

// Les refus de la base que le site sait expliquer. PostgreSQL donne un code à chacun.
const REFUSED = {
  DUPLICATE: '23505',        // cette valeur existe déjà, et elle doit être unique
  STILL_LINKED: '23503',     // une autre table a encore besoin de cette ligne
  BROKEN_RULE: '23514',      // une règle de la table (CHECK) n'est pas respectée
  NOT_ALLOWED: '42501',      // une fonction de la base refuse ce compte
  TOO_MANY_OPEN: 'MS020',    // déclencheur limit_open_ads de 011 : 21e annonce ouverte pour ce club et ce sport
};

// Attend la réponse de la base. Si elle refuse avec un code prévu, lance l'erreur claire donnée pour ce code :
//   await explain(pool.query(sql, values), { [REFUSED.DUPLICATE]: () => new HttpError(409, message) });
// Un code qui n'est pas prévu reste une erreur du serveur (500).
async function explain(request, answers) {
  try {
    return await request;
  } catch (error) {
    throw answers[error.code]?.(error) ?? error;
  }
}

module.exports = { one, all, contains, REFUSED, explain };
