#!/usr/bin/env bash
# Run from /opt/masar-lab, pinned to the reviewed commit. No production Compose files.
set -euo pipefail
umask 077
[[ "$(pwd -P)" == "${MASAR_LAB_DIR:-/opt/masar-lab}" && -z "${DOCKER_HOST:-}" && "$(docker context show)" == default ]]
[[ "$1" =~ ^[0-9a-f]{40}$ && "$(git rev-parse FETCH_HEAD)" == "$1" ]]
exec 9>deploy/lab/private/build.lock
flock -n 9 || { echo 'Preview build already running'; exit 1; }
[[ ! -e deploy/lab/private/review.switching ]] || {
  echo 'A review route switch was cut short. Run first: bash deploy/lab/enable-review.sh off' >&2
  exit 1
}
[[ "$(docker network inspect masar_lab_private --format '{{.Internal}}')" == true ]]
[[ "$(docker inspect -f '{{.State.Health.Status}}' masar_lab-postgres-1)" == healthy ]]
[[ "$(docker info --format '{{.Driver}}')" != vfs ]] || { echo 'Use an isolated build host for VFS'; exit 1; }
[[ $(df -Pm /opt | awk 'END {print $4}') -ge 8192 ]] || { echo 'Low disk space'; exit 1; }
[[ $(awk '/^MemAvailable:/ {print $2}' /proc/meminfo) -ge 3145728 ]] || { echo 'Low available memory'; exit 1; }
export LAB_VERSION="${1:0:12}" COMPOSE_DISABLE_ENV_FILE=1
git diff --exit-code "$1" -- deploy/lab/compose.yaml packages/db/prisma/migrations
git -c tar.umask=0022 archive "$1" | docker build --build-arg APP_VERSION="$LAB_VERSION" -t "masar-lab-preview:$LAB_VERSION" -f deploy/Dockerfile -
git checkout "$1" -- deploy/lab/preview.yaml
cd deploy/lab
password=$(cat private/staging)
[[ "$password" =~ ^[0-9a-f]{64}$ ]]
if [[ ! -e private/data-key ]]; then openssl rand -hex 32 > private/data-key; fi
key=$(cat private/data-key)
[[ "$key" =~ ^[0-9a-f]{64}$ ]]
printf 'DATABASE_URL=postgresql://app_staging:%s@postgres:5432/masar_staging\nONLINE_DATA_KEY=%s\n' "$password" "$key" >private/preview.env
unset password key
compose=(docker compose --env-file /dev/null -p masar_lab -f compose.yaml -f preview.yaml)
if [[ -f private/review.json ]]; then
  [[ "$(docker network inspect -f '{{.Internal}} {{index .Labels "com.docker.compose.project"}}' masar_lab_review)" == 'true masar_lab' ]]
  [[ "$(docker inspect -f '{{with index .NetworkSettings.Networks "masar_lab_review"}}connected{{end}}' masar-caddy-1)" == connected ]]
  compose+=(-f https.yaml)
fi

previous=""
if image=$(docker inspect -f '{{.Config.Image}}' masar_lab-preview-1 2>/dev/null); then
  [[ "$image" =~ ^masar-lab-preview:([0-9a-f]{12})$ ]]
  previous="${BASH_REMATCH[1]}"
  docker image inspect "$image" >/dev/null
fi

start_preview() {
  LAB_VERSION="$1" "${compose[@]}" up -d --no-deps --pull never --wait --wait-timeout 150 preview
}
rollback() {
  if [[ -n "$previous" && "$previous" != "$LAB_VERSION" ]]; then
    echo "Preview failed, restoring $previous" >&2
    start_preview "$previous"
  fi
  exit 1
}
start_preview "$LAB_VERSION" || rollback
"${compose[@]}" exec -T preview node deploy/lab/check-preview.mjs || rollback
"${compose[@]}" exec -T preview node --input-type=module -e '
for (const path of ["/ar","/en","/online","/online/program/be-strong-preview"]) {
  const res = await fetch("http://127.0.0.1:3000"+path);
  if (!res.ok) throw new Error(path+" "+res.status);
  console.log(path, res.status);
}' || rollback
