#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export COMPOSE_DISABLE_ENV_FILE=1
compose=(docker compose --env-file /dev/null -p masar_lab -f compose.yaml)
id=$("${compose[@]}" ps -q postgres)
[[ -n "$id" ]]
[[ "$(docker network inspect masar_lab_private --format '{{.Internal}}')" == true ]]
[[ -z "$(docker port "$id")" ]]
for tier in staging test; do
  other=staging
  if [[ "$tier" == staging ]]; then other=test; fi
  result=$("${compose[@]}" exec -T postgres psql -XAtq -v ON_ERROR_STOP=1 -U "app_$tier" -d "masar_$tier" <<SQL
SELECT current_database(), current_user,
  NOT has_database_privilege(current_user,'masar_$other','CONNECT'),
  NOT has_schema_privilege('public','CREATE'),
  (SELECT count(*) FROM pg_tables WHERE schemaname='public'),
  (SELECT count(*) FROM orders);
SQL
)
  [[ "$result" == "masar_$tier|app_$tier|t|t|59|0" ]] || { echo "Unexpected state in $tier"; exit 1; }
  echo "$tier passed"
done
