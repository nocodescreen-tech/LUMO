# Commercial migrations

## Existing data
Run `npm run db:migrate` only against an existing LUMO schema, first in staging after a verified backup. The runner uses a PostgreSQL advisory lock, transactional SQL, ordered files and immutable checksums. Do not use sync alter/force on production. Migration 001 intentionally leaves historical currency/session links null rather than inventing records; reconcile legacy data before enabling refunds or closing old registers. Duplicate open registers or incompatible numeric values will block migration and must be reviewed.

## New, empty staging database only

1. Provision a separate PostgreSQL database with a name such as `lumo_staging_pilot`. Use only staging credentials; do not point this configuration at any real data or set the confirm variable on production.
2. Configure the normal connection (`DATABASE_URL` or `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`). Set `LUMO_DEPLOY_ENV=staging` and `LUMO_STAGING_DATABASE` to the exact database name.
3. From `server/`, run `npm run db:bootstrap:staging -- --check`. It verifies the connection and emptiness without writing.
4. Only for that empty staging database, set `LUMO_STAGING_CONFIRM` to the same exact name, then run `npm run db:bootstrap:staging -- --apply`. The command verifies the actual PostgreSQL database and schema. Initial model tables and all SQL migrations are applied in one transaction. A failed setup doesn't leave a partial schema, and a nonempty database is never modified by this command.
5. Configure and start the staging API and frontend separately from production. Verify `/health`, create a dedicated staging account through your normal account setup, then run payment, stock and cash closing smoke tests. The bootstrap creates no admin, demo data, email or payment connection.

Normal updates to an already initialized staging or legacy database use `npm run db:migrate`, not bootstrap. This procedure does not publish a hosting service or replace a production rollout plan.


When TLS is enabled (a hosted `DATABASE_URL` or explicit `DB_SSL=true`), the connection verifies the server certificate. If your staging provider uses its own CA, set `DB_TLS_CA_PEM` to the provider’s CA certificate through the staging secret manager and use the hostname covered by its certificate. Test this connection in staging before any production rollout. Do not disable server identity checks.

### Rehearse the hosted TLS connection

Run `node scripts/preflight-staging-tls.cjs` from the staging backend with its existing configuration, before bootstrapping an empty staging database. It requires the dedicated staging name and the normal (non-Jest) driver. It runs only read-only statements in PostgreSQL and reports the negotiated TLS version, without logging credentials or the hostname. It also works on a populated staging database without altering it. If this check fails, fix the provider hostname or CA rather than disabling certificate verification. The fixture in CI does not verify the certificate, firewall or settings of the actual hosted service.
