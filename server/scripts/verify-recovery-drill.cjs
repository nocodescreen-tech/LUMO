// Compare the committed contents of two disposable databases. Never use production.
const { Client } = require('pg');

const SOURCE = 'lumo_commercial_test';
const RESTORED = 'lumo_recovery_drill';
const FIXTURE_USERS = new Set(['lumo_test', 'lumo_qa']);
const QUOTE = name => '"' + name.replaceAll('"', '""') + '"';

function localTestConfig(env) {
  if (env.NODE_ENV !== 'test' || env.LUMO_RUN_INTEGRATION !== '1'
      || env.DB_NAME_TEST !== SOURCE || !FIXTURE_USERS.has(env.DB_USER)
      || env.DB_HOST !== '127.0.0.1' || env.DATABASE_URL || env.PGHOSTADDR || env.PGSERVICE) {
    throw new Error('Recovery comparison requires the isolated loopback CI databases.');
  }
  const port = Number(env.DB_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid local test port.');
  return { host: '127.0.0.1', port, user: env.DB_USER, password: env.DB_PASSWORD || '', ssl: false };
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

// PostgreSQL 16 can redistribute a text[] cast over varchar literals after a dump
// and reload. Normalize only that equivalent form, keeping the values and their order.
function canonicalDefinition(definition) {
  const literal = String.raw`'(?:[^']|'')*'`;
  const item = `(?:${literal}::character varying)`;
  const castArray = new RegExp(String.raw`\(\(ARRAY\[(` + item + '(?:, '+item+String.raw`)*)\]\)::text\[\]\)`, 'g');
  const castItem = new RegExp(String.raw`\((` + literal + String.raw`)::character varying\)::text`, 'g');
  return definition.replace(castArray, (_, values) => '(ARRAY[' + values.replace(
      new RegExp('('+literal+')::character varying','g'),'$1::text') + '])')
    .replace(castItem, '$1::text');
}

async function definitions(config, database) {
  if (![SOURCE, RESTORED].includes(database)) throw new Error('Unexpected recovery database.');
  const db = new Client({ ...config, database, statement_timeout: 60000, application_name: 'lumo-recovery-schema' });
  await db.connect();
  try {
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL search_path TO pg_catalog, public");
    const { rows } = await db.query(`
      SELECT 'trigger' AS kind, t.tgrelid::regclass::text AS relation, t.tgname::text AS name,
             t.tgenabled::text || ':' || pg_get_triggerdef(t.oid, false) AS definition
        FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='public' AND NOT t.tgisinternal
      UNION ALL
      SELECT 'constraint', x.conrelid::regclass::text, x.conname::text, pg_get_constraintdef(x.oid, false)
        FROM pg_constraint x JOIN pg_class c ON c.oid=x.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='public'
      UNION ALL
      SELECT 'index', i.indrelid::regclass::text, c.relname::text,
             i.indisvalid::text || ':' || pg_get_indexdef(i.indexrelid, 0, false)
        FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='public'
      UNION ALL
      SELECT 'trigger-function', n.nspname::text, p.proname::text || '(' || pg_get_function_identity_arguments(p.oid) || ')',
             pg_get_functiondef(p.oid)
        FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
       WHERE n.nspname='public' AND p.prorettype = 'pg_catalog.trigger'::regtype
    `);
    await db.query('ROLLBACK');
    return new Map(rows.map(r => [JSON.stringify([r.kind, r.relation, r.name]), [r.kind, ['constraint','index'].includes(r.kind)?canonicalDefinition(r.definition):r.definition]]));
  } finally {
    await db.end();
  }
}

async function verify(config) {
  if (config?.host !== '127.0.0.1' || !FIXTURE_USERS.has(config?.user) || config?.ssl !== false)
    throw new Error('Recovery verification requires a disposable loopback database.');
  const [source, restored, sourceSchema, restoredSchema] = await Promise.all([
    fingerprint(config, SOURCE), fingerprint(config, RESTORED), definitions(config, SOURCE), definitions(config, RESTORED)
  ]);
  if (!source.size || !restored.size) throw new Error('Recovery database comparison has no application relations.');
  const tables = [...source.values()].filter(v => v.kind !== 'S');
  if (!tables.some(v => v.rows !== '0')) throw new Error('Recovery dataset has no fixture rows.');
  const differences = [...new Set([...source.keys(), ...restored.keys()])]
    .filter(name => JSON.stringify(source.get(name)) !== JSON.stringify(restored.get(name)));
  if (differences.length) throw new Error('Recovery comparison differs in: ' + differences.join(', '));
  const schemaDifferences = [...new Set([...sourceSchema.keys(), ...restoredSchema.keys()])]
    .filter(key => JSON.stringify(sourceSchema.get(key)) !== JSON.stringify(restoredSchema.get(key)));
  if (schemaDifferences.length) {
    // For the isolated Bar fixture only, display the constraint expressions rather
    // than any rows, credentials, or other schema definitions.
    const barKey=JSON.stringify(['constraint','"BarTables"','bar_table_values']);
    if (schemaDifferences.includes(barKey)) {
      console.error('Bar constraint source:', sourceSchema.get(barKey)?.[1]);
      console.error('Bar constraint restored:', restoredSchema.get(barKey)?.[1]);
    }
    throw new Error('Recovery schema differs in: ' + schemaDifferences.map(key => JSON.parse(key).join(' ')).join(', '));
  }
  const count = kind => [...sourceSchema.values()].filter(value => value[0] === kind).length;
  const triggers=count('trigger'), constraints=count('constraint'), indexes=count('index'), triggerFunctions=count('trigger-function');
  if (!triggers || !constraints || !indexes || !triggerFunctions) throw new Error('Recovery schema has no required safeguards.');
  return { tables: tables.length, sequences: source.size - tables.length, rows: tables.reduce((n, v) => n + Number(v.rows), 0),
    triggers, constraints, indexes, triggerFunctions };
}

if (require.main === module) {
  Promise.resolve().then(() => verify(localTestConfig(process.env))).then(result => {
    console.log('Recovery verified:', JSON.stringify(result));
  }).catch(error => {
    console.error('Recovery verification failed:', error.message);
    process.exitCode = 1;
  });
}
module.exports = { localTestConfig, verify };
