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
