#!/usr/bin/env bash
# Run only against the local, disposable TLS fixture.
set -euo pipefail
dir="${1:?fixture directory required}"
if [[ "${DB_HOST:-}" != '127.0.0.1' || "${DB_NAME:-}" != 'lumo_staging_tls_ci' ||
      "${DB_USER:-}" != 'lumo_test' || -n "${DATABASE_URL:-}" ]]; then
  echo "Refusing to exercise TLS outside the disposable fixture." >&2
  exit 2
fi
export LUMO_DEPLOY_ENV=staging LUMO_STAGING_DATABASE=lumo_staging_tls_ci DB_SSL=true
export DB_TLS_CA_PEM="$(cat "$dir/trusted.crt")"
node scripts/preflight-staging-tls.cjs
node migrations/bootstrap-staging.js --check
expect_failure() {
  local pattern="$1" output
  shift
  if output="$("$@" 2>&1)"; then
    echo "Expected refusal but received success." >&2
    exit 1
  fi
  if ! grep -Fq "$pattern" <<<"$output"; then
    echo "Unexpected error classification." >&2
    exit 1
  fi
}
expect_failure 'Contrôle TLS impossible' env DB_TLS_CA_PEM="$(cat "$dir/unrelated.crt")" node scripts/preflight-staging-tls.cjs
expect_failure 'tls-not-negotiated' env DB_SSL=false node scripts/preflight-staging-tls.cjs
expect_failure 'Refus :' env LUMO_STAGING_DATABASE=other node scripts/preflight-staging-tls.cjs
echo 'TLS trusted; unrelated CA, plaintext and invalid staging target rejected.'

# The exact scratch database and verified CA above are also required for writes.
# Unlike ordinary migrations, bootstrapping must never run twice.
expect_failure 'confirmez le nom exact' env -u LUMO_STAGING_CONFIRM node migrations/bootstrap-staging.js --apply
export LUMO_STAGING_CONFIRM=lumo_staging_tls_ci
node migrations/bootstrap-staging.js --apply
schema_snapshot() {
  node <<'NODE'
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const {sequelize} = require('./config/database');
(async () => {
  const evidence = await sequelize.transaction(async transaction => {
    await sequelize.query('SET TRANSACTION READ ONLY',{transaction});
    const {name, ssl} = (await sequelize.query('SELECT current_database() AS name, ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()', {transaction}))[0][0];
    assert.equal(name,'lumo_staging_tls_ci');
    assert.equal(ssl,true);
    const [[{tables}]] = await sequelize.query("SELECT count(*)::int AS tables FROM pg_tables WHERE schemaname='public'",{transaction});
    const [[{users}]] = await sequelize.query('SELECT count(*)::int AS users FROM "Users"',{transaction});
    const [migrations] = await sequelize.query('SELECT name, checksum, "appliedAt" FROM "LumoSchemaMigrations" ORDER BY name',{transaction});
    const expected=fs.readdirSync('migrations').filter(n=>/^\d+.*\.sql$/.test(n)).sort();
    assert.deepEqual(migrations.map(r=>r.name),expected);
    for(const {name,checksum} of migrations){
      assert.equal(checksum,crypto.createHash('sha256').update(fs.readFileSync('migrations/'+name)).digest('hex'));
    }
    assert(tables>0 && expected.length>0);
    assert.equal(users,0,'The bootstrap must not create an account');
    return {tables,users,migrations:migrations.length,digest:crypto.createHash('sha256').update(JSON.stringify(migrations)).digest('hex')};
  });
  console.log(JSON.stringify(evidence));
})().catch(()=>{console.error('TLS schema verification failed.');process.exitCode=1;}).finally(()=>sequelize.close());
NODE
}
before="$(schema_snapshot)"
expect_failure 'base non vide' node migrations/bootstrap-staging.js --apply
node migrations/run.js
after="$(schema_snapshot)"
if [[ "$before" != "$after" ]]; then
  echo 'A repeated migration changed an applied record.' >&2
  exit 1
fi
echo "LUMO_TLS_BOOTSTRAP $after"
