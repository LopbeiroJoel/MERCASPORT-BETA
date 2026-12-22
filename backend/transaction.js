// Le pool PostgreSQL exige un même client pour toute la transaction.
// PGlite (démo et tests) fournit directement ce client dans transaction().
async function transaction(pool, work) {
  if (typeof pool.transaction === 'function') return pool.transaction(work);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { transaction };
