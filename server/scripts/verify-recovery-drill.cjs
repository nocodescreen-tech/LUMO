// Compare the committed contents of two disposable databases. Never use production.
const { Client } = require('pg');

const SOURCE = 'lumo_commercial_test';
const RESTORED = 'lumo_recovery_drill';
const QUOTE = name => '"' + name.replaceAll('"', '""') + '"';

function localTestConfig(env) {
  if (env.NODE_ENV !== 'test' || env.LUMO_RUN_INTEGRATION !== '1'
      || env.DB_NAME_TEST !== SOURCE || env.DB_USER !== 'lumo_test'
      || env.DB_HOST !== '127.0.0.1' || env.DATABASE_URL || env.PGHOSTADDR || env.PGSERVICE) {
    throw new Error('Recovery comparison requires the isolated loopback CI databases.');
  }
  const port = Number(env.DB_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid local test port.');
  return { host: '127.0.0.1', port, user: 'lumo_test', password: env.DB_PASSWORD || '', ssl: false };
}

async function fingerprint(config, database) {
  if (![SOURCE, RESTORED].includes(database)) throw new Error('Unexpected recovery database.');
  const db = new Client({ ...config, database, statement_timeout: 60000, application_name: 'lumo-recovery-verification' });
  await db.connect();
  try {
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await db.query("SET LOCAL TIME ZONE 'UTC'; SET LOCAL DateStyle='ISO, YMD'; SET LOCAL bytea_output='hex'; SET LOCAL extra_float_digits=3");
    const list = (await db.query(`SELECT relname, relkind FROM pg_class JOIN pg_namespace n ON n.oid=relnamespace
      WHERE n.nspname='public' AND relkind IN ('r','p','S') ORDER BY relname COLLATE "C"`)).rows;
    const results = new Map();
    for (const {relname, relkind} of list) {
      const identifier = 'public.' + QUOTE(relname);
      if (relkind === 'S') {
        const { rows } = await db.query('SELECT last_value::text, is_called FROM ' + identifier);
        results.set(relname, { kind: relkind, ...rows[0] });
      } else {
        // Aggregate fixed-width row digests in a stable order. No rows or digests are logged.
        const { rows } = await db.query(`
          SELECT count(*)::text AS rows, encode(sha256(convert_to(
            coalesce(string_agg(digest, '' ORDER BY digest COLLATE "C"), ''), 'UTF8')), 'hex') AS digest
          FROM (
            SELECT encode(sha256(convert_to(to_jsonb(t)::text, 'UTF8')), 'hex') AS digest
            FROM ${identifier} t
          ) row_digests`);
        results.set(relname, { kind: relkind, ...rows[0] });
      }
    }
    await db.query('ROLLBACK');
    return results;
  } finally {
    await db.end();
  }
}

async function verify(config) {
  const [source, restored] = await Promise.all([fingerprint(config, SOURCE), fingerprint(config, RESTORED)]);
  if (!source.size || !restored.size) throw new Error('Recovery database comparison has no application relations.');
  const tables = [...source.values()].filter(v => v.kind !== 'S');
  if (!tables.some(v => v.rows !== '0')) throw new Error('Recovery dataset has no fixture rows.');
  const differences = [...new Set([...source.keys(), ...restored.keys()])]
    .filter(name => JSON.stringify(source.get(name)) !== JSON.stringify(restored.get(name)));
  if (differences.length) throw new Error('Recovery comparison differs in: ' + differences.join(', '));
  return { tables: tables.length, sequences: source.size - tables.length, rows: tables.reduce((n, v) => n + Number(v.rows), 0) };
}

if (require.main === module) {
  Promise.resolve().then(() => verify(localTestConfig(process.env))).then(({tables,sequences,rows}) => {
    console.log('Recovery verified:', tables, 'tables,', rows, 'rows and', sequences, 'sequences.');
  }).catch(error => {
    console.error('Recovery verification failed:', error.message);
    process.exitCode = 1;
  });
}
module.exports = { localTestConfig, verify };
