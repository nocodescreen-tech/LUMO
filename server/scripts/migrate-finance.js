const fs = require('node:fs');
const path = require('node:path');
const { sequelize } = require('../config/database');

async function migrateFinance(db = sequelize) {
  const sql = fs.readFileSync(path.join(__dirname, '../migrations/20261207-finance-ledger.sql'), 'utf8');
  await db.transaction(async (transaction) => {
    await db.query('SELECT pg_advisory_xact_lock(1876420319)', { transaction });
    await db.query(sql, { transaction });
  });
}
if (require.main === module) {
  migrateFinance()
    .then(() => console.log('Journal de caisse : migration additive appliquée.'))
    .catch(error => { console.error('Migration du journal de caisse non appliquée :', error.message); process.exitCode = 1; })
    .finally(() => sequelize.close());
}
module.exports = { migrateFinance };
