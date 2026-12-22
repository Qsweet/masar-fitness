#!/usr/bin/env bash
# Temporary, offline PostgreSQL 16 restore. Never attach a production volume.
set -euo pipefail
umask 077
export LC_ALL=C
stage=identity
cid=
cleanup() {
  if [[ -n $cid ]]; then
    docker rm -fv "$cid" >/dev/null || { echo "Check temporary container $cid" >&2; exit 1; }
  fi
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP
trap 'echo "STOP stage=$stage line=$LINENO (no deployment)" >&2' ERR
test "$(id -u)" = 0
cd /opt/masar
exec 9>>/var/lock/masar-update.lock
flock -w 45 9
exec 8>>/run/masar-backup.lock
flock -w 45 8
base=732c7e6ba05b27a99fd63b32442b6e1dbc59fd79
test "$(git rev-parse HEAD)" = "$base"
test -z "$(git status --porcelain --untracked-files=no)"
function healthy() {
  test "$(docker inspect -f '{{.State.Health.Status}}' masar-db-1)" = healthy
  docker exec masar-app-1 node -e 'fetch("http://127.0.0.1:3000/api/health",{signal:AbortSignal.timeout(8000)}).then(r=>r.json()).then(h=>{if(h.version!=="732c7e6"||h.db!=="up"||h.status!=="ok")process.exit(1)})'
}
healthy
stage=backup
shopt -s nullglob
dirs=(/var/backups/masar-732c7e6-????????)
test "${#dirs[@]}" = 1
dir=${dirs[0]}
test ! -L "$dir"
test "$(stat -c %u:%a "$dir")" = 0:700
(cd "$dir" && sha256sum --strict -c SHA256SUMS)
mapfile -t manifest < "$dir/manifest"
test "${manifest[0]}" = "$base"
key=${manifest[2]}
[[ $key =~ ^/root/masar-732c7e6-key-[a-zA-Z0-9]{8}$ ]]
test ! -L "$key"
test "$(stat -c %u:%a "$key")" = 0:600
export GNUPGHOME="$dir/gnupg"
stage=rollback
tag="masar-app:rollback-${dir##*/}"
test "$(docker image inspect -f '{{.Id}}' "$tag")" = "${manifest[1]}"
test "$(docker inspect -f '{{.Image}}' masar-app-1)" = "${manifest[1]}"
echo 'Rollback image matches running app'
stage=capacity
docker_root=$(docker info --format '{{.DockerRootDir}}')
test "$(df -Pk "$docker_root" | awk 'END{print $4}')" -gt 4194304
test "$(awk '/^MemAvailable:/{print $2}' /proc/meminfo)" -ge 2097152
test "$(stat -c %s "$dir/db.gpg")" -lt 100000000
stage=isolated-postgres
pg=$(docker inspect -f '{{.Image}}' masar-db-1)
test "$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' masar-db-1)" = masar
cid=$(docker run -d --pull never --network none --log-driver none --restart=no \
  --memory 768m --memory-swap 768m --cpus 0.5 --pids-limit 128 \
  --tmpfs /var/lib/postgresql/data:rw,noexec,nosuid,nodev,size=512m \
  -e POSTGRES_USER=masar -e POSTGRES_DB=restore_check -e POSTGRES_HOST_AUTH_METHOD=trust \
  "$pg" postgres -c listen_addresses='' -c shared_buffers=32MB)
test "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$cid")" = none
for n in {1..60}; do
  if docker exec "$cid" sh -c 'test "$(cat /proc/1/comm)" = postgres && pg_isready -U masar -d restore_check' >/dev/null; then break; fi
  sleep 1
done
docker exec "$cid" sh -c 'test "$(cat /proc/1/comm)" = postgres && test "$(stat -f -c %T "$PGDATA")" = tmpfs'
function sql() {
  docker exec "$cid" psql -XAt -v ON_ERROR_STOP=1 -U masar -d restore_check -c "$1"
}
test "$(sql 'SHOW server_version_num')" -ge 160000
test "$(sql 'SHOW server_version_num')" -lt 170000
stage=restore
echo 'Restoring encrypted archive in offline RAM only'
gpg --batch --quiet --no-symkey-cache --pinentry-mode loopback --passphrase-file "$key" --decrypt "$dir/db.gpg" |
  docker exec -i "$cid" pg_restore --exit-on-error --single-transaction --no-owner --no-privileges -U masar -d restore_check 2>/dev/null
stage=verification
test "$(sql 'SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL')" = 0
sql 'SELECT migration_name,checksum FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL' | sort | cmp -s - "$dir/expected"
test "$(wc -l < "$dir/expected")" = 40
sql 'SELECT 1 FROM orders, payment_attempts, memberships, audit_logs LIMIT 0' >/dev/null
test "$(sql 'SELECT count(*) FROM pg_index WHERE NOT indisvalid')" = 0
cleanup
cid=
healthy
echo 'RESTORE OK migrations=40 temporary container removed, production healthy, no release deployed'
