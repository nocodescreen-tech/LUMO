'use strict';

const { db } = require('../config');

async function main() {
  const expected = process.env.LUMO_STAGING_DATABASE;
  if (process.env.LUMO_DEPLOY_ENV !== 'staging' ||
      process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID ||
      !/^lumo_staging_[a-z0-9_]{1,40}$/.test(expected || '') ||
      expected !== db.name || !db.host) {
    console.error('Refus : configurez une base de préproduction dédiée, hors mode test.');
    return 2;
  }
  // Use the same configuration and driver as the running LUMO backend.
  const { sequelize } = require('../config/database');
  try {
    const evidence = await sequelize.transaction(async transaction => {
      await sequelize.query('SET TRANSACTION READ ONLY', { transaction });
      const [[row]] = await sequelize.query(`
        SELECT current_database() AS name, ssl, version
        FROM pg_stat_ssl WHERE pid = pg_backend_pid()
      `, { transaction });
      if (!row || row.name !== expected) return { reason: 'wrong-staging-target' };
      if (row.ssl !== true || !['TLSv1.2', 'TLSv1.3'].includes(row.version)) {
        return { reason: 'tls-not-negotiated' };
      }
      return { tls: true, protocol: row.version, readOnly: true };
    });
    if (!evidence.tls) {
      console.error('Contrôle TLS refusé : ' + evidence.reason);
      return 1;
    }
    console.log(JSON.stringify(evidence));
    return 0;
  } finally {
    await sequelize.close();
  }
}

main().then(code => { process.exitCode = code; }).catch(() => {
  // No connection URL, database error, certificate or host in the output.
  console.error('Contrôle TLS impossible : vérifiez le réseau, le nom d’hôte et l’autorité de certification.');
  process.exitCode = 1;
});
