#!/usr/bin/env bash
# Read production data only. Store a verified encrypted local backup and pin the current image.
set -euo pipefail
umask 077
export LC_ALL=C
base=732c7e6ba05b27a99fd63b32442b6e1dbc59fd79
app=masar-app-1
db=masar-db-1
stage=identity
trap 'echo "STOP stage=$stage line=$LINENO (no release deployed)" >&2' ERR
test "$(id -u)" = 0
cd /opt/masar
test "$(pwd -P)" = /opt/masar
for cmd in git gpg openssl docker flock sha256sum; do command -v "$cmd" >/dev/null; done
function acquire_lock() {
  local fd=$1 path=$2 rc
  echo "Waiting up to 45s for $path"
  if flock -w 45 -E 75 "$fd"; then
    echo "Acquired $path"
    return 0
  else
    rc=$?
  fi
  if [[ $rc == 75 ]]; then
    echo "STOP busy lock $path (no backup started, no release deployed)" >&2
    lslocks -rn -o PID,COMMAND,PATH 2>/dev/null | awk -v file="$(readlink -f "$path")" '$NF == file' || true
    systemctl show masar-update.service masar-backup.service -p Id -p ActiveState -p SubState 2>/dev/null || true
  else
    echo "STOP flock failed for $path code=$rc" >&2
  fi
  exit "$rc"
}
stage=update-lock
exec 9>>/var/lock/masar-update.lock
acquire_lock 9 /var/lock/masar-update.lock
stage=backup-lock
exec 8>>/run/masar-backup.lock
acquire_lock 8 /run/masar-backup.lock
stage=production-identity
test "$(git rev-parse HEAD)" = "$base"
test -z "$(git status --porcelain --untracked-files=no)"
test -s deploy/.env
test ! -L deploy/.env
stage=brand-hosts
# Startup config is read after migrations, so a bad host must be caught here. Prints variable names only.
function env_value() {
  sed -n "s/^[[:space:]]*\(export[[:space:]]\+\)\?$2=//p" "$1" | tail -n 1 |
    sed "s/\r\$//; s/[[:space:]]\+#.*\$//; s/^[[:space:]]*//; s/[[:space:]]*\$//; s/^\(['\"]\)\(.*\)\1\$/\2/" |
    tr '[:upper:]' '[:lower:]'
}
function check_brand_hosts() {
  local file=$1 yalla club
  test "$(env_value "$file" ONLINE_ENABLED)" = yes || return 0
  yalla=$(env_value "$file" YALLA_START_DOMAIN)
  club=$(env_value "$file" SITE_URL | sed 's#^https\?://##; s#[:/].*$##')
  if [[ -z "$yalla" ]]; then
    echo 'STOP YALLA_START_DOMAIN is missing in deploy/.env while ONLINE_ENABLED=yes: the release would refuse to start' >&2
    return 1
  fi
  if [[ ! "$yalla" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$ ]]; then
    echo 'STOP YALLA_START_DOMAIN must be a host name only (no scheme, port or path)' >&2
    return 1
  fi
  if [[ "${yalla#www.}" == "${club#www.}" ]]; then
    echo 'STOP YALLA_START_DOMAIN must differ from the SITE_URL host' >&2
    return 1
  fi
  echo 'BRAND HOSTS variables OK'
}
check_brand_hosts deploy/.env
function healthy() {
  local service
  for service in app db; do
    test "$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}:{{index .Config.Labels "com.docker.compose.service"}}:{{.State.Health.Status}}' "masar-$service-1")" = "masar:$service:healthy"
  done
  docker exec "$app" node -e 'fetch("http://127.0.0.1:3000/api/health",{signal:AbortSignal.timeout(8000)}).then(r=>r.json()).then(h=>{if(h.version!=="732c7e6"||h.db!=="up"||h.status!=="ok")process.exit(1)})'
}
healthy
image=$(docker inspect -f '{{.Image}}' "$app")
test -n "$image"
test "$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/lib/masar/media"}}{{.Name}}{{end}}{{end}}' "$app")" = masar_media-data
function query() {
  docker exec -e PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=15000' "$db" psql -XAt -v ON_ERROR_STOP=1 -U masar -d masar -c "$1"
}
test "$(query 'SHOW server_version_num')" -ge 160000
test "$(query 'SHOW server_version_num')" -lt 170000
stage=space
size=$(query 'SELECT pg_database_size(current_database())')
media=$(docker exec "$app" du -sk /var/lib/masar/media | cut -f1)
free=$(df -Pk /var/backups | awk 'END{print $4}')
test "$free" -gt "$((size/512 + media*2 + 4194304))"
dir=$(mktemp -d /var/backups/masar-732c7e6-XXXXXXXX)
key=$(mktemp /root/masar-732c7e6-key-XXXXXXXX)
openssl rand -hex 32 >"$key"
echo "LOCAL backup=$dir key-file=$key (keep private)"
export GNUPGHOME="$dir/gnupg"
mkdir -m 700 "$GNUPGHOME"
function crypt() {
  gpg --batch --quiet --no-symkey-cache --pinentry-mode loopback --passphrase-file "$key" --compress-algo none --cipher-algo AES256 "$@"
}
stage=database
docker exec "$db" pg_dump -U masar -d masar --lock-wait-timeout=5s -Fc | crypt --symmetric -o "$dir/db.gpg"
crypt --decrypt "$dir/db.gpg" | docker exec -i "$db" pg_restore -f /dev/null
stage=files
git archive "$base" | crypt --symmetric -o "$dir/code.gpg"
tar -cf - deploy/.env | crypt --symmetric -o "$dir/env.gpg"
docker exec "$app" tar -C /var/lib/masar/media -cf - . | crypt --symmetric -o "$dir/media.gpg"
for name in code env media; do crypt --decrypt "$dir/$name.gpg" | tar -tf - >/dev/null; done
printf '%s\n' "$base" "$image" "$key" >"$dir/manifest"
(cd "$dir" && sha256sum *.gpg manifest >SHA256SUMS && sha256sum -c SHA256SUMS)
echo 'BACKUP archive verification passed'
stage=rollback
healthy
test "$(docker inspect -f '{{.Image}}' "$app")" = "$image"
tag="masar-app:rollback-${dir##*/}"
docker image tag "$image" "$tag"
test "$(docker image inspect -f '{{.Id}}' "$tag")" = "$image"
echo "ROLLBACK image=$tag"
stage=migrations
test "$(query 'SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL')" = 0
query "SELECT migration_name,checksum FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL" | sort > "$dir/applied"
for file in packages/db/prisma/migrations/*/migration.sql; do
  name=$(basename "$(dirname "$file")")
  printf '%s|%s\n' "$name" "$(sha256sum "$file" | cut -d' ' -f1)"
done | sort > "$dir/expected"
cmp -s "$dir/applied" "$dir/expected" || {
  echo 'STOP migration mismatch'
  comm -3 "$dir/applied" "$dir/expected" | cut -d'|' -f1 | sort -u
  exit 1
}
healthy
echo "PREFLIGHT OK migrations=$(wc -l < "$dir/applied") version=732c7e6 (no release deployed)"
