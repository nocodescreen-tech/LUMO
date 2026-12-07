const { sequelize } = require('../config/database');
const config = require('../config');
const migrate = require('./run');

const PREFIX = /^lumo_staging_[a-z0-9_]{1,40}$/;
function resolveTarget() {
  const declared = process.env.LUMO_STAGING_DATABASE;
  if (process.env.LUMO_DEPLOY_ENV !== 'staging' || !PREFIX.test(declared || '') || config.db.name !== declared) {
    throw new Error('Refus : indiquez une base staging dédiée lumo_staging_* correspondant à la connexion configurée.');
  }
  return declared;
}

async function bootstrap({ apply = false } = {}) {
  const target = resolveTarget();
  if (apply && process.env.LUMO_STAGING_CONFIRM !== target) {
    throw new Error('Refus : confirmez le nom exact de la base staging avant l’installation.');
  }
  return sequelize.transaction(async transaction => {
    await sequelize.query("SET LOCAL lock_timeout = '10s'", { transaction });
    await sequelize.query('SELECT pg_advisory_xact_lock(5140318)', { transaction });
    const [[connection]] = await sequelize.query(
      'SELECT current_database() AS name, current_schema() AS schema', { transaction }
    );
    if (connection.name !== target || connection.schema !== 'public') {
      throw new Error('Refus : le nom réel de la base ou le schéma PostgreSQL ne correspond pas à la cible.');
    }
    const [[{ occupied }]] = await sequelize.query(`
      SELECT EXISTS (
        SELECT 1 FROM pg_catalog.pg_class AS c
        JOIN pg_catalog.pg_namespace AS s ON s.oid = c.relnamespace
        WHERE c.relkind IN ('r','p','S','v','m','f')
          AND s.nspname <> 'information_schema' AND s.nspname NOT LIKE 'pg\\_%'
      ) AS occupied
    `, { transaction });
    if (occupied) throw new Error('Refus : base non vide. Pour une base existante, utilisez la procédure de migration après sauvegarde.');
    if (!apply) return { target, applied: false };
    // Register models only after the target has passed both config and server checks.
    require('../models');
    await sequelize.sync({ force: false, alter: false, transaction });
    await migrate({ transaction });
    return { target, applied: true };
  });
}

if (require.main === module) {
  const args = process.argv.slice(2);
  Promise.resolve().then(() => {
    if (args.length > 1 || (args.length === 1 && !['--check', '--apply'].includes(args[0]))) {
      throw new Error('Utilisation : node migrations/bootstrap-staging.js [--check|--apply]');
    }
    return bootstrap({ apply: args.includes('--apply') });
  }).then(result => console.log(result.applied ? 'Préproduction initialisée et migrations appliquées.' : 'Base vide vérifiée ; aucune écriture.'))
    .catch(error => {
      // Never expose the connection string or PostgreSQL error detail in deployment logs.
      console.error(error.message.startsWith('Refus') || error.message.startsWith('Utilisation') ? error.message : 'Installation interrompue ; transaction annulée.');
      process.exitCode = 1;
    })
    .finally(() => sequelize.close());
}

module.exports = { bootstrap };
