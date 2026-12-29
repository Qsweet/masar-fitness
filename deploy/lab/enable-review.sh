#!/usr/bin/env bash
# Temporary HTTPS review route. Do not edit the production Caddyfile or restart Caddy.
set -euo pipefail
umask 077
cd "${MASAR_LAB_DIR:-/opt/masar-lab}/deploy/lab"
[[ -z "${DOCKER_HOST:-}" && "$(docker context show)" == default ]]
exec 9>private/build.lock
flock -n 9 || exit 1
exec 8>"${MASAR_UPDATE_LOCK:-/var/lock/masar-update.lock}"
flock -n 8 || { echo "Production deployment busy. Retry later."; exit 1; }
proxy=masar-caddy-1
web=masar_lab-preview-1
domain=preview.mastersway.co
export COMPOSE_DISABLE_ENV_FILE=1
compose=(docker compose --env-file /dev/null -p masar_lab -f compose.yaml -f preview.yaml -f https.yaml)
# private/review.json means "the route is on": run-preview.sh reads it. It exists only while Caddy runs that route
# (review.next.json while switching), so a failure never leaves a mark that contradicts the server.
# private/review.switching covers the moments between a reload and its mark: run-preview.sh stops on it.
is_active() {
  [[ -s "$1" ]] || return 1
  docker exec "$proxy" wget -qO- http://127.0.0.1:2019/config/ >private/current.json || return 1
  python3 -c 'import json,sys; sys.exit(json.load(open(sys.argv[1])) != json.load(open("private/current.json")))' "$1"
}
check_active() {
  is_active "$1" || { echo 'Caddy active configuration differs. Stopped without reload.' >&2; return 1; }
}
# Prints yes or no. Fails when Docker cannot say: that is not the same as "no".
attached() {
  local names
  names=$(docker inspect -f '{{range $name, $_ := .NetworkSettings.Networks}}{{println $name}}{{end}}' "$proxy") || return 1
  if grep -Fxq masar_lab_review <<<"$names"; then echo yes; else echo no; fi
}
# The route is already off here. A failure leaves only a harmless attachment, and `off` can be repeated.
detach() {
  local state
  state=$(attached) || state=unknown
  if [[ "$state" == yes ]]; then
    docker network disconnect masar_lab_review "$proxy" || true
    state=$(attached) || state=unknown
  fi
  [[ "$state" == no ]] && return 0
  echo "Route is off, but detaching Caddy from masar_lab_review is not confirmed ($state). Run again: enable-review.sh off" >&2
  return 1
}
adapt() {
  docker exec -i "$proxy" caddy adapt --validate --config - --adapter caddyfile < "$1" > "$2"
}
reload() {
  docker exec -i "$proxy" caddy reload --config - < "$1"
}
if [[ "${1:-}" == off ]]; then
  if is_active private/review.json || is_active private/review.next.json; then
    touch private/review.switching
    reload private/original.json
    check_active private/original.json
  else
    # Caddy restarted, or a previous `off` stopped half way: the route must really be off
    docker exec "$proxy" cat /etc/caddy/Caddyfile >private/original.Caddyfile
    adapt private/original.Caddyfile private/base.json
    check_active private/base.json
  fi
  rm -f private/review.json private/review.next.json
  rm -f private/review.switching
  detach
  echo 'Temporary route removed'
  exit 0
fi
[[ ! -e "${EDGE_PENDING:-/etc/masar-edge/pending.json}" ]] || {
  echo 'A site operation did not finish. Run first: edge_site.py recover' >&2
  exit 1
}
[[ "$(getent ahostsv4 "$domain" | awk '{print $1}' | sort -u)" == 187.7.74.194 ]] || { echo "DNS mismatch"; exit 1; }
image=$(docker inspect -f '{{.Config.Image}}' "$web")
[[ "$image" =~ ^masar-lab-preview:([0-9a-f]{12})$ ]] || { echo 'Unexpected image'; exit 1; }
export LAB_VERSION="${BASH_REMATCH[1]}"
docker exec "$web" node deploy/lab/check-preview.mjs
docker exec "$proxy" cat /etc/caddy/Caddyfile >private/original.Caddyfile
adapt private/original.Caddyfile private/base.json
check_active private/base.json
cp private/current.json private/original.json
# The route is off now, whatever an older mark says
rm -f private/review.json private/review.next.json private/review.switching
if [[ ! -e private/reviewer-password ]]; then
  openssl rand -hex 18 >private/reviewer-password
fi
password=$(cat private/reviewer-password)
[[ "$password" =~ ^[0-9a-f]{36}$ ]]
hash=$(docker exec -i "$proxy" caddy hash-password <private/reviewer-password)
[[ "$hash" == '$2'* && ${#hash} -eq 60 ]]
{ cat private/original.Caddyfile; echo; sed "s|PREVIEW_HASH|$hash|" preview.Caddyfile; } >private/review.Caddyfile
adapt private/review.Caddyfile private/review.next.json
if docker network inspect masar_lab_review >/dev/null 2>&1; then
  [[ "$(docker network inspect -f '{{.Internal}} {{index .Labels "com.docker.compose.project"}}' masar_lab_review)" == 'true masar_lab' ]]
fi
"${compose[@]}" up -d --no-deps --pull never --wait --wait-timeout 150 preview
docker exec "$web" node deploy/lab/check-preview.mjs
[[ "$(docker network inspect -f '{{.Internal}}' masar_lab_review)" == true ]]
production() {
  curl -fsS --max-time 10 --resolve mastersway.co:443:127.0.0.1 https://mastersway.co/api/health | python3 -c 'import json,sys; d=json.load(sys.stdin);sys.exit(d.get("db")!="up" or d.get("status")!="ok")'
}
production
check_active private/base.json
rollback() {
  echo 'Review verification failed. Restoring previous routes.'
  if is_active private/review.next.json; then reload private/original.json || true; fi
  if is_active private/original.json; then
    rm -f private/review.next.json private/review.switching
    detach || true
  elif is_active private/review.next.json; then
    mv -f private/review.next.json private/review.json
    rm -f private/review.switching
    echo 'RESTORE FAILED: the review route is still on. Run: enable-review.sh off' >&2
  else
    echo 'RESTORE FAILED: Caddy runs an unknown configuration. Check it by hand.' >&2
  fi
}
trap rollback EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
trap 'exit 129' HUP
state=$(attached)
[[ "$state" == yes ]] || docker network connect masar_lab_review "$proxy"
touch private/review.switching
reload private/review.next.json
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
mv -f private/review.next.json private/review.json
rm -f private/review.switching
trap - EXIT
echo 'Review ready: 401 anonymous, 200 authenticated, production healthy'
