#!/usr/bin/env bash
# One-time fresh installation. Never attach to an existing volume or accept a DATABASE_URL.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
unset COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_PROFILES DATABASE_URL SHADOW_DATABASE_URL
export COMPOSE_DISABLE_ENV_FILE=1
[[ ! -d private ]] || { echo 'Already initialized or interrupted. Inspect manually.' >&2; exit 1; }
[[ -z "$(docker ps -aq --filter label=com.docker.compose.project=masar_lab)" ]]
if docker volume inspect masar_lab_data >/dev/null 2>&1 || docker network inspect masar_lab_private >/dev/null 2>&1; then
  echo 'Lab resources already exist. Aborting.' >&2
  exit 1
fi
migrations=../../packages/db/prisma/migrations
deferred="$migrations/20261213224500_add_hot_multitenant_indexes/migration.sql"
[[ -f "$deferred" ]]
mkdir -m 700 private
for role in admin staging test; do openssl rand -hex 32 >"private/$role"; done
compose=(docker compose --env-file /dev/null -p masar_lab -f compose.yaml)
"${compose[@]}" up -d --wait --wait-timeout 120 postgres
sql() {
  "${compose[@]}" exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -U lab_owner -d "$1"
}
sql postgres <<'SQL'
REVOKE CONNECT ON DATABASE postgres, template1 FROM PUBLIC;
SQL
for tier in staging test; do
  database="masar_$tier"
  role="app_$tier"
  sql postgres <<SQL
CREATE ROLE $role LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION CONNECTION LIMIT 12 PASSWORD '$(cat "private/$tier")';
CREATE DATABASE $database;
REVOKE ALL ON DATABASE $database FROM PUBLIC;
GRANT CONNECT ON DATABASE $database TO $role;
SQL
  # Bootstrap only. The historical index file depends on two later tables.
  for migration in "$migrations"/*/migration.sql; do
    [[ "$migration" != "$deferred" ]] || continue
    sql "$database" < "$migration" > /dev/null
  done
  sql "$database" < "$deferred" > /dev/null
  sql "$database" <<SQL
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO $role;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO $role;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO $role;
SELECT current_database(), count(*) AS tables FROM pg_tables WHERE schemaname='public';
SELECT count(*) AS orders FROM orders;
SQL
done
sql postgres <<'SQL'
SELECT rolname,has_database_privilege(rolname,'masar_staging','connect') AS staging,
has_database_privilege(rolname,'masar_test','connect') AS test
FROM pg_roles WHERE rolname IN ('app_staging','app_test');
SQL
bash ./verify.sh
