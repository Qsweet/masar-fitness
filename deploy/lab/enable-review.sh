#!/usr/bin/env bash
# Temporary HTTPS review route. Do not edit the production Caddyfile or restart Caddy.
set -euo pipefail
umask 077
cd /opt/masar-lab/deploy/lab
[[ -z "${DOCKER_HOST:-}" && "$(docker context show)" == default ]]
exec 9>private/build.lock
flock -n 9 || exit 1
exec 8>/var/lock/masar-update.lock
flock -n 8 || { echo "Production deployment busy. Retry later."; exit 1; }
proxy=masar-caddy-1
web=masar_lab-preview-1
domain=preview.mastersway.co
export COMPOSE_DISABLE_ENV_FILE=1
compose=(docker compose --env-file /dev/null -p masar_lab -f compose.yaml -f preview.yaml -f https.yaml)
check_active() {
  docker exec "$proxy" wget -qO- http://127.0.0.1:2019/config/ >private/current.json
  python3 - "$1" <<'PY'
import json,sys
if json.load(open(sys.argv[1])) != json.load(open('private/current.json')):
    sys.exit('Caddy active configuration differs. Stopped without reload.')
PY
}
adapt() {
  docker exec -i "$proxy" caddy adapt --validate --config - --adapter caddyfile < "$1" > "$2"
}
reload() {
  docker exec -i "$proxy" caddy reload --config - < "$1"
}
if [[ "${1:-}" == off ]]; then
  check_active private/review.json
  reload private/original.json
  docker network disconnect masar_lab_review "$proxy"
  # run-preview.sh reads review.json as "the route is on" and then requires the network removed above.
  mv -f private/review.json private/review.off.json
  echo 'Temporary route removed'
  exit 0
fi
[[ "$(getent ahostsv4 "$domain" | awk '{print $1}' | sort -u)" == 187.7.74.194 ]] || { echo "DNS mismatch"; exit 1; }
image=$(docker inspect -f '{{.Config.Image}}' "$web")
[[ "$image" =~ ^masar-lab-preview:([0-9a-f]{12})$ ]] || { echo 'Unexpected image'; exit 1; }
export LAB_VERSION="${BASH_REMATCH[1]}"
docker exec "$web" node deploy/lab/check-preview.mjs
docker exec "$proxy" cat /etc/caddy/Caddyfile >private/original.Caddyfile
adapt private/original.Caddyfile private/base.json
check_active private/base.json
cp private/current.json private/original.json
if [[ ! -e private/reviewer-password ]]; then
  openssl rand -hex 18 >private/reviewer-password
fi
password=$(cat private/reviewer-password)
[[ "$password" =~ ^[0-9a-f]{36}$ ]]
hash=$(docker exec -i "$proxy" caddy hash-password <private/reviewer-password)
[[ "$hash" == '$2'* && ${#hash} -eq 60 ]]
{ cat private/original.Caddyfile; echo; sed "s|PREVIEW_HASH|$hash|" preview.Caddyfile; } >private/review.Caddyfile
adapt private/review.Caddyfile private/review.json
if docker network inspect masar_lab_review >/dev/null 2>&1; then
  [[ "$(docker network inspect -f '{{.Internal}} {{index .Labels "com.docker.compose.project"}}' masar_lab_review)" == 'true masar_lab' ]]
fi
"${compose[@]}" up -d --no-deps --pull never --wait --wait-timeout 150 preview
docker exec "$web" node deploy/lab/check-preview.mjs
[[ "$(docker network inspect -f '{{.Internal}}' masar_lab_review)" == true ]]
if ! docker network inspect -f '{{range .Containers}}{{println .Name}}{{end}}' masar_lab_review | grep -Fxq "$proxy"; then
  docker network connect masar_lab_review "$proxy"
fi
production() {
  curl -fsS --max-time 10 --resolve mastersway.co:443:127.0.0.1 https://mastersway.co/api/health | python3 -c 'import json,sys; d=json.load(sys.stdin);sys.exit(d.get("db")!="up" or d.get("status")!="ok")'
}
production
check_active private/base.json
reload private/review.json
rollback() {
  echo 'Review verification failed. Restoring previous routes.'
  if check_active private/review.json; then reload private/original.json; fi
}
trap rollback EXIT
production
request=(curl -s --max-time 8 --resolve "$domain:443:127.0.0.1" -o /dev/null -w '%{http_code}')
for attempt in $(seq 1 40); do
  code=$("${request[@]}" "https://$domain/online" || true)
  [[ "$code" == 401 ]] && break
  [[ "$code" == 000 ]] || exit 1
  sleep 3
done
[[ "$code" == 401 ]]
code=$(printf 'user = "reviewer:%s"\n' "$password" | "${request[@]}" --config - "https://$domain/online")
[[ "$code" == 200 ]]
production
trap - EXIT
echo 'Review ready: 401 anonymous, 200 authenticated, production healthy'
