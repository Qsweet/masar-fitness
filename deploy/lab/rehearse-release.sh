#!/usr/bin/env bash
# Build from a pinned Git tree. Boot both images only on the isolated lab network.
set -Eeuo pipefail
if [[ -z ${BASH_SOURCE[0]:-} ]]; then echo "Run from a verified script file" >&2; exit 2; fi
exec </dev/null
umask 077
stage=identity
cid=
cleanup() {
  if [[ -n "$cid" ]]; then
    docker rm -fv "$cid" >/dev/null || { echo "Check temporary rehearsal container $cid"; exit 1; }
    cid=
  fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
trap 'echo "STOP stage=$stage line=$LINENO code=$? (no deployment)" >&2' ERR
candidate=79f2c9e59c29b75062f7ba6a2a9f1bea565dadb0
base=732c7e6ba05b27a99fd63b32442b6e1dbc59fd79
tag="masar-app:rc-${candidate:0:12}"
test "$(pwd -P)" = /opt/masar-lab
test "$(docker context show)" = default
test -z "${DOCKER_HOST:-}"
test "$(git -C /opt/masar rev-parse HEAD)" = "$base"
exec 9>>deploy/lab/private/build.lock
flock -w 30 9
test "$(docker network inspect masar_lab_private -f '{{.Internal}}:{{index .Labels "com.docker.compose.project"}}')" = true:masar_lab
test "$(docker inspect masar_lab-postgres-1 -f '{{.State.Health.Status}}')" = healthy
test "$(docker inspect masar-app-1 -f '{{.State.Health.Status}}')" = healthy
old=$(docker inspect masar-app-1 -f '{{.Image}}')
docker image inspect "$old" -f '{{range .RepoTags}}{{println .}}{{end}}' | grep -E '^masar-app:rollback-masar-732c7e6-[[:alnum:]]{8}$'
mode=${1:-build}
case "$mode" in
  build) ;;
  --reuse) [[ ${2:-} =~ ^[a-f0-9]{12}$ ]] ;;
  *) echo "Expected build or --reuse IMAGE_PREFIX" >&2; exit 2 ;;
esac
stage=resources
if [[ "$mode" == build ]]; then
  test "$(docker info -f '{{.Driver}}')" != vfs
  root=$(docker info -f '{{.DockerRootDir}}')
  test "$(df -Pm "$root" | awk 'END{print $4}')" -gt 8192
  test "$(awk '/^MemAvailable:/{print $2}' /proc/meminfo)" -ge 3145728
else
  test "$(awk '/^MemAvailable:/{print $2}' /proc/meminfo)" -ge 1572864
fi
stage=source
if [[ "$mode" == build ]] || ! git cat-file -e "$candidate^{commit}" 2>/dev/null; then
  git fetch --no-tags --depth=1 --refmap= origin refs/heads/release/yalla-ui-e24b7d0
  test "$(git rev-parse FETCH_HEAD)" = "$candidate"
fi
git cat-file -e "$candidate^{commit}"
for path in packages/db deploy; do
  test "$(git rev-parse "$candidate:$path")" = "$(git -C /opt/masar rev-parse "$base:$path")"
done
if [[ "$mode" == build ]]; then
  stage=build
  archive=$(mktemp deploy/lab/private/rc-XXXXXXXX.tar)
  trap 'cleanup; unlink "$archive"' EXIT
  git -c tar.umask=0022 archive -o "$archive" "$candidate"
  docker build --build-arg APP_VERSION="${candidate:0:7}" -t "$tag" -f deploy/Dockerfile - <"$archive"
fi
stage=image
image=$(docker image inspect "$tag" -f '{{.Id}}')
if [[ "$mode" == --reuse ]]; then
  test "$image" = "$(docker image inspect "$2" -f '{{.Id}}')"
  echo "Reusing $tag ${image:0:19}"
fi
stage=lab-credentials
password=$(cat deploy/lab/private/staging)
[[ $password =~ ^[0-9a-f]{64}$ ]]
export DATABASE_URL="postgresql://app_staging:$password@postgres:5432/masar_staging?options=-c%20default_transaction_read_only%3Don"
unset password
diagnose() {
  docker inspect -f 'container={{.State.Status}} exit={{.State.ExitCode}} oom={{.State.OOMKilled}}' "$cid" || true
  # Only report known signatures. Never print application logs or the environment.
  docker logs --tail 100 "$cid" 2>&1 | awk '
    /Ready in/ {ready=1}
    /Cannot find module|MODULE_NOT_FOUND|not found/ {missing=1}
    /EACCES|Permission denied/ {permission=1}
    /P100[012]|ECONNREFUSED|ENOTFOUND|EAI_AGAIN/ {connection=1}
    /heap out of memory/ {heap=1}
    END {printf "ready=%d missing=%d permission=%d connection=%d heap=%d\n",ready,missing,permission,connection,heap}
  ' || true
}
function smoke() {
  stage="boot-$2"
  echo "Testing $2 on isolated lab network"
  cid=$(docker create --pull never --restart=no --network masar_lab_private \
    --cpus 0.65 --memory 768m --pids-limit 128 --cap-drop ALL --security-opt no-new-privileges:true \
    --log-driver local --log-opt max-size=1m --log-opt max-file=1 --log-opt compress=false -e DATABASE_URL -e SITE_URL=http://127.0.0.1:3000 -e SITE_INDEXABLE=false \
    -e PAYMENTS_MODE=off -e CHECKOUT_ENABLED=false -e ONLINE_ENABLED=yes -e ONLINE_SALES_ENABLED=no \
    -e TRACKING_TRANSPORT=fake -e DB_POOL_MAX=3 "$1" sh -c 'cd apps/web && exec node_modules/.bin/next start --hostname 127.0.0.1 --port 3000')
  stage="start-$2"
  docker start "$cid" >/dev/null
  stage="probe-$2"
  local rc
  if docker exec -i "$cid" node --input-type=module - "$2" <<'JS'
import {setTimeout as delay} from 'node:timers/promises';
const base='http://127.0.0.1:3000';
const version=process.argv[2];
let ready=false, last='not listening';
for(let n=0;n<45;n++){
  try {
    const h=await fetch(base+'/api/health',{signal:AbortSignal.timeout(3000)});
    last='http='+h.status;
    const value=await h.json();
    last+=' dbUp='+(value.db==='up')+' versionMatch='+(value.version===version);
    if(h.ok && value.version===version && value.db==='up'){ready=true;break}
  } catch {}
  await delay(1000);
}
if(!ready) throw Error('Health failed '+last);
for (const path of ['/ar','/en','/online']) {
  const r=await fetch(base+path,{signal:AbortSignal.timeout(15000)});
  if(!r.ok || new URL(r.url).origin!==base) throw Error(path+' status '+r.status);
  console.log(version,path,r.status);
}
JS
  then
    echo "Passed $2"
  else
    rc=$?
    echo "Probe failed for $2 code=$rc" >&2
    diagnose >&2
    return "$rc"
  fi
  cleanup
}
smoke "$image" "${candidate:0:7}"
smoke "$old" "${base:0:7}"
unset DATABASE_URL
stage=final
test "$(docker inspect masar-app-1 -f '{{.Image}}:{{.State.Health.Status}}')" = "$old:healthy"
test "$(docker inspect masar_lab-preview-1 -f '{{.State.Health.Status}}')" = healthy
echo "REHEARSAL OK candidate=$image rollback=$old no release deployed"
