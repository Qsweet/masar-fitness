"""Articles release for the live site: backup, rehearsal on restored data, migration, app switch, draft import.

Run as root from an extracted copy: python3 release_articles.py MODE RELEASE_SHA
  prepare   encrypted backup, restore test, image build and rehearsal. The live site is not changed.
  check     verify that everything is ready. Changes nothing.
  deploy    check, migrate, switch the app container only, import hidden drafts. Rolls the app back on failure.
  import    retry the draft import after a successful switch.
  rollback  return to the previous app image. The widened topic checks stay.

deploy, import and rollback run in their own session and write to a log file, so a dropped SSH
connection cannot interrupt them.
"""
import argparse
import contextlib
import fcntl
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import signal
import subprocess
import sys
import time

import promote as p

BASE = "79f2c9e59c29b75062f7ba6a2a9f1bea565dadb0"
WATCHED = "preview-v2"
RELEASE = "release/articles-79f2c9e"
MIGRATION = "20261230090000_blog_topics_swimming_online"
MIGRATIONS = "packages/db/prisma/migrations/"
BASE_MIGRATIONS = 40
ARTICLES = 27
ROOT = Path("/opt/masar")
LAB = "/opt/masar-lab"
BACKUPS = Path("/var/backups")
PREFIX = "masar-articles-"
MAX_BACKUP_AGE = 3 * 3600
DETACHED = "MASAR_RELEASE_DETACHED"
TASK = "masar-articles-task"
PG = "masar-articles-pg"
WEB = "masar-articles-web"
NET = "masar-articles-rehearsal"
GPG = ("gpg --batch --quiet --no-symkey-cache --pinentry-mode loopback --compress-algo none "
       "--cipher-algo AES256 --passphrase-file ")
APPLIED = ("SELECT migration_name||'|'||CASE WHEN finished_at IS NULL THEN 'unfinished' ELSE checksum END "
           "FROM _prisma_migrations WHERE rolled_back_at IS NULL ORDER BY 1")
# Not through pnpm: corepack downloads it on first use, so it fails without internet access.
MIGRATE = ["sh", "-c", "cd packages/db && exec node_modules/.bin/prisma migrate deploy"]
IMPORT = ["sh", "-c", "cd packages/db && exec node_modules/.bin/tsx prisma/import-blog.ts"]


def shell(command, timeout=600, env=None):
    """Pipelines between docker and gpg. Errors never print the command output."""
    done = subprocess.run(["bash", "-o", "pipefail", "-c", command], capture_output=True, text=True,
                          timeout=timeout, env={**os.environ, **(env or {})})
    p.require(done.returncode == 0, f"{p.stage} pipeline failed ({done.returncode})")
    return done.stdout.strip()


def query(sql, container="masar-db-1", database="masar"):
    return p.run("docker", "exec", "-e", "PGOPTIONS=-c default_transaction_read_only=on", container,
                 "psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-U", "masar", "-d", database, "-c", sql)


@contextlib.contextmanager
def server_locks():
    """The same locks as update.sh and backup.sh, so neither runs in the middle."""
    held = []
    try:
        for path in ("/var/lock/masar-update.lock", "/run/masar-backup.lock"):
            held.append(open(path, "a"))
            end = time.monotonic() + 45
            while True:
                try:
                    fcntl.flock(held[-1], fcntl.LOCK_EX | fcntl.LOCK_NB)
                    break
                except BlockingIOError:
                    p.require(time.monotonic() < end, "busy lock")
                    time.sleep(1)
        yield
    finally:
        for lock in held:
            lock.close()


def lab(*args):
    return p.run("git", "-C", LAB, *args)


def remote(branch):
    return p.run("git", "ls-remote", "--exit-code", "origin", "refs/heads/" + branch).split()[0]


def check_source(sha):
    p.stage = "source"
    p.require(p.run("git", "rev-parse", "HEAD") == BASE, "production source changed")
    p.require(not p.run("git", "status", "--porcelain", "--untracked-files=no"), "production source edited")
    # Same commit as HEAD, so the active updater has nothing to build.
    p.require(remote(WATCHED) == BASE, "watched branch changed")
    p.require("BRANCH=" + WATCHED in p.run("systemctl", "show", "masar-update.service", "-p", "Environment",
              "--value").split(), "updater branch changed")
    p.require(remote(RELEASE) == sha, "release branch does not match the reviewed commit")
    lab("fetch", "--no-tags", "--quiet", "origin", "refs/heads/" + RELEASE)
    p.require(lab("merge-base", BASE, sha) == BASE, "release is not based on the live version")
    changed = lab("diff", "--name-only", BASE, sha, "--", MIGRATIONS, "deploy", "pnpm-lock.yaml", "package.json")
    p.require(changed.splitlines() == [MIGRATIONS + MIGRATION + "/migration.sql"], "unexpected release content")


def names(sha):
    return {"tag": "masar-app:rc-" + sha[:12], "version": sha[:7]}


def newest():
    folders = sorted(path for path in BACKUPS.glob(PREFIX + "*") if (path / "manifest.json").is_file())
    p.require(folders, "run prepare first")
    return folders[-1], json.loads((folders[-1] / "manifest.json").read_text())


def latest_backup():
    p.stage = "backup"
    folder, state = newest()
    p.require(time.time() - (folder / "manifest.json").stat().st_mtime < MAX_BACKUP_AGE,
              "backup is older than 3 hours, run prepare again")
    shell(f"cd {folder} && sha256sum --check --status --strict SHA256SUMS")
    return folder, state


def backup():
    p.stage = "backup"
    size = int(query("SELECT pg_database_size(current_database())"))
    p.require(shutil.disk_usage(BACKUPS).free > size * 4 + 12 * 2**30, "low disk space")
    p.require(size < 400 * 2**20, "database is too large for the in-memory rehearsal")
    image = p.inspect(p.APP)["Image"]
    folder = BACKUPS / (PREFIX + time.strftime("%Y%m%d-%H%M%S"))
    folder.mkdir(mode=0o700)
    key = Path("/root") / (folder.name + ".key")
    key.touch(mode=0o600)
    key.write_text(secrets.token_hex(32))
    crypt, env = GPG + str(key), {"GNUPGHOME": str(folder / "gnupg")}
    (folder / "gnupg").mkdir(mode=0o700)
    shell("docker exec masar-db-1 pg_dump -U masar -d masar --lock-wait-timeout=5s -Fc "
          f"| {crypt} --symmetric -o {folder}/db.gpg", env=env)
    shell(f"tar -cf - deploy/.env | {crypt} --symmetric -o {folder}/env.gpg", env=env)
    shell("docker exec masar-app-1 tar -C /var/lib/masar/media -cf - . "
          f"| {crypt} --symmetric -o {folder}/media.gpg", env=env)
    for name in ("env", "media"):
        shell(f"{crypt} --decrypt {folder}/{name}.gpg | tar -tf - >/dev/null", env=env)
    shell(f"cd {folder} && sha256sum db.gpg env.gpg media.gpg > SHA256SUMS")
    rollback = "masar-app:" + folder.name
    p.run("docker", "image", "tag", image, rollback)
    state = {"image": image, "rollback": rollback, "key": str(key), "migrations": query(APPLIED).splitlines()}
    p.require(len(baseline(state)) == BASE_MIGRATIONS and "unfinished" not in str(state["migrations"]),
              "unexpected live migrations")
    save(folder, state)
    print("BACKUP OK", folder, "key", key, flush=True)
    return folder, state


def baseline(state):
    """The backup may follow a rolled back attempt, which leaves the new migration in place."""
    return [line for line in state["migrations"] if not line.startswith(MIGRATION + "|")]


def save(folder, state):
    (folder / "manifest.json").write_text(json.dumps(state))


def build(sha):
    p.stage = "build"
    available = int(re.search(r"MemAvailable:\s+(\d+)", Path("/proc/meminfo").read_text())[1])
    p.require(available > 3 * 2**20, "low memory")
    print("Building", names(sha)["tag"], "(several minutes)", flush=True)
    done = subprocess.run(["bash", "-o", "pipefail", "-c",
                           f"git -C {LAB} -c tar.umask=0022 archive {sha} | docker build --quiet "
                           f"--build-arg APP_VERSION={sha[:7]} -t {names(sha)['tag']} -f deploy/Dockerfile -"],
                          stdout=subprocess.DEVNULL, timeout=1800, check=False)
    p.require(done.returncode == 0, "image build failed")
    return p.image(names(sha)["tag"])


def cleanup():
    for name in (WEB, PG):
        subprocess.run(["docker", "rm", "-fv", name], capture_output=True, check=False)
    subprocess.run(["docker", "network", "rm", NET], capture_output=True, check=False)


def restore(folder, state):
    """The backup in memory on an internal network: no published port and no way out."""
    p.stage = "restore"
    postgres = p.inspect("masar-db-1")["Image"]
    p.run("docker", "network", "create", "--internal", NET)
    p.run("docker", "run", "-d", "--pull", "never", "--name", PG, "--network", NET, "--log-driver", "none",
          "--memory", "1g", "--cpus", "0.75", "--tmpfs", "/var/lib/postgresql/data:rw,noexec,nosuid,nodev,size=768m",
          "-e", "POSTGRES_USER=masar", "-e", "POSTGRES_DB=masar", "-e", "POSTGRES_HOST_AUTH_METHOD=trust", postgres)
    p.run("docker", "exec", PG, "sh", "-c", 'n=0; until [ "$(cat /proc/1/comm)" = postgres ] && '
          'pg_isready -q -U masar -d masar; do n=$((n+1)); [ $n -lt 40 ] || exit 1; sleep 1; done')
    shell(f"{GPG}{state['key']} --decrypt {folder}/db.gpg | docker exec -i {PG} pg_restore --exit-on-error "
          "--single-transaction --no-owner --no-privileges -U masar -d masar",
          env={"GNUPGHOME": str(folder / "gnupg")})
    p.require(query(APPLIED, PG).splitlines() == state["migrations"], "restored data mismatch")
    print("RESTORE OK", flush=True)


SITE = {"DATABASE_URL": "postgresql://masar:rehearsal@" + PG + ":5432/masar", "SITE_URL": "http://127.0.0.1:3000",
        "SITE_INDEXABLE": "true", "PAYMENTS_MODE": "off", "CHECKOUT_ENABLED": "false", "ONLINE_ENABLED": "yes",
        "ONLINE_SALES_ENABLED": "no", "TRACKING_TRANSPORT": "fake", "DB_POOL_MAX": "5"}
PROBE = """
const base='http://127.0.0.1:3000', version=process.argv[1];
let up=false;
for(let n=0;n<60&&!up;n++){try{const h=await(await fetch(base+'/api/health')).json();
up=h.version===version&&h.db==='up'}catch{} if(!up)await new Promise(r=>setTimeout(r,1000))}
if(!up)throw Error('health');
for(const [path,want] of [['/',200],['/en',200],['/memberships',200],['/online',200],['/blog',404],
['/blog/learn-to-swim-for-adults',404],['/sitemap.xml',200],['/llms.txt',200]]){
const r=await fetch(base+path), text=await r.text();
if(r.status!==want||(want===200&&text.includes('/blog/')))throw Error(path+' '+r.status);
console.log(version,path,r.status)}
"""


def isolated(image, name, *command):
    env = [part for key, value in SITE.items() for part in ("-e", f"{key}={value}")]
    return p.run("docker", "run", *(["-d"] if name else ["--rm"]), *(["--name", name] if name else []),
                 "--pull", "never", "--network", NET, "--memory", "1g", "--cpus", "1", "--cap-drop", "ALL",
                 "--security-opt", "no-new-privileges:true", *env, image, *command, timeout=180)


def imported(output):
    lines = [line for line in output.splitlines() if '"blog.import"' in line]
    p.require(lines, "import reported nothing")
    return json.loads(lines[-1])


def check_drafts(container="masar-db-1"):
    total, published = query("SELECT count(*)||' '||count(published_version_id) FROM blog_articles",
                             container).split()
    p.require(int(total) >= ARTICLES, "articles missing after import")
    return int(total), int(published)


def rehearse(sha, folder, state, image):
    cleanup()
    try:
        restore(folder, state)
        p.stage = "rehearse-migration"
        isolated(image, None, *MIGRATE)
        check_migrated(sha, state, PG)
        created = imported(isolated(image, None, *IMPORT))["created"]
        p.require(imported(isolated(image, None, *IMPORT))["created"] == 0, "import is not repeatable")
        total, published = check_drafts(PG)
        p.require(published == 0, "unexpected published articles")
        # The previous image must also run on the migrated data: this is the rollback.
        for ref, version in ((image, sha[:7]), (state["image"], BASE[:7])):
            p.stage = "rehearse-" + version
            isolated(ref, WEB, *p.COMMAND)
            print(p.run("docker", "exec", WEB, "node", "--input-type=module", "-e", PROBE, version, timeout=150),
                  flush=True)
            p.run("docker", "rm", "-fv", WEB)
    finally:
        cleanup()
    print(f"REHEARSAL OK imported={created} drafts={total}", flush=True)


def check_migrated(sha, state, container="masar-db-1"):
    checksum = shell(f"git -C {LAB} show {sha}:{MIGRATIONS}{MIGRATION}/migration.sql | sha256sum").split()[0]
    expected = sorted([*baseline(state), f"{MIGRATION}|{checksum}"])
    p.require(sorted(query(APPLIED, container).splitlines()) == expected, "unexpected migrations")


def prepare(sha):
    with server_locks():
        check_source(sha)
        p.check_http(BASE[:7])
        folder, state = backup()
    image = build(sha)
    rehearse(sha, folder, state, image)
    save(folder, {**state, "sha": sha, "candidate": image})
    p.check_http(BASE[:7])
    print("PREPARE OK the live site was not changed", flush=True)


def ready(sha):
    """Everything deploy relies on. Reads only."""
    check_source(sha)
    folder, state = latest_backup()
    p.stage = "images"
    tag = names(sha)["tag"]
    p.require(state.get("sha") == sha and p.image(tag) == state["candidate"], "candidate was not rehearsed")
    p.require(p.image(state["rollback"]) == state["image"], "rollback image missing")
    p.require(p.inspect(p.APP)["Image"] == state["image"], "running app changed since the backup")
    p.stage = "migrations"
    live = query(APPLIED).splitlines()
    # A stopped earlier attempt may have migrated already. That is safe to continue from.
    if live != baseline(state):
        check_migrated(sha, state)
    p.stage = "configuration"
    p.verify_config(state["rollback"])
    p.verify_config(tag)
    p.stage = "https"
    p.check_http(BASE[:7])
    print("CHECK OK", folder.name, "candidate", names(sha)["version"], flush=True)
    return state


def one_off(sha, command):
    try:
        return p.compose(names(sha)["tag"], "run", "--rm", "--name", TASK, "--no-deps", "--pull", "never", "-T",
                         "app", *command)
    finally:
        # A timeout stops only the client. Never leave the task running after the locks are released.
        subprocess.run(["docker", "rm", "-f", TASK], capture_output=True, check=False)


def import_drafts(sha):
    p.stage = "import"
    outcome = imported(one_off(sha, IMPORT))
    total, published = check_drafts()
    print("IMPORT OK created", outcome["created"], "total", total, "published", published, flush=True)
    return published


def hidden():
    p.stage = "visibility"
    for path in ("/sitemap.xml", "/llms.txt"):
        p.require("/blog/" not in p.get("mastersway.co", path), "article visible in " + path)
    status = p.run("curl", "--silent", "--max-time", "12", "--noproxy", "*", "--resolve",
                   "mastersway.co:443:127.0.0.1", "-o", "/dev/null", "-w", "%{http_code}",
                   "https://mastersway.co/blog")
    p.require(status == "404", "blog is visible " + status)
    print("Articles are hidden drafts", flush=True)


def deploy(sha):
    state = ready(sha)
    before = p.dependencies()
    p.stage = "migration"
    one_off(sha, MIGRATE)
    check_migrated(sha, state)
    print("MIGRATION OK", flush=True)
    old = (state["rollback"], state["image"], BASE[:7])
    new = (names(sha)["tag"], state["candidate"], names(sha)["version"])
    code = p.deploy(old, new, before)
    if code == 0 and import_drafts(sha) == 0:
        hidden()
        print("NEXT publish nothing yet: preview-v2 must first contain this release", flush=True)
    return code


def rollback(sha):
    p.stage = "rollback"
    _, state = newest()
    p.require(state.get("candidate") == p.inspect(p.APP)["Image"], "the articles release is not running")
    # The previous code fails on blog pages when a published version has a topic it does not know, and hides
    # one whose recommendation it does not know.
    live = ("SELECT count(*) FROM blog_articles a JOIN blog_article_versions v ON v.id = a.published_version_id "
            "WHERE a.status <> 'archived' AND ")
    blocking = query(live + "v.topic IN ('swimming','online')")
    p.require(blocking == "0", f"archive {blocking} published swimming/online articles first")
    lost = query(live + """jsonb_path_exists(v.doc, '$.** ? (@.type == "recommendation" && """
                 """(@.kind != "memberships" || exists(@.plan)))')""")
    if lost != "0":
        print("NOTE", lost, "more published articles will be hidden by the previous version", flush=True)
    p.switch((state["rollback"], state["image"], BASE[:7]), p.dependencies())
    print("ROLLBACK OK", BASE[:7], flush=True)
    print("NOTE the blog list in the admin panel fails on the previous version. Other pages work.", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["prepare", "check", "deploy", "import", "rollback"])
    parser.add_argument("sha")
    args = parser.parse_args()
    p.stage = "identity"
    p.require(re.fullmatch(r"[0-9a-f]{40}", args.sha), "full release commit required")
    p.require(os.geteuid() == 0 and ROOT.resolve() == ROOT, "wrong host or user")
    os.chdir(ROOT)
    p.require(not os.getenv("DOCKER_HOST") and p.run("docker", "context", "show") == "default",
              "local Docker required")
    if args.mode == "prepare":
        prepare(args.sha)
        return 0
    with server_locks():
        if args.mode == "deploy":
            return deploy(args.sha)
        if args.mode == "import":
            p.require(p.image(names(args.sha)["tag"]) == p.inspect(p.APP)["Image"], "release is not running")
            import_drafts(args.sha)
        elif args.mode == "rollback":
            rollback(args.sha)
        else:
            ready(args.sha)
    return 0


def detach():
    """Run this command again in its own session, and only follow its log here."""
    log = Path("/root") / f"{PREFIX}{sys.argv[1]}-{time.strftime('%Y%m%d-%H%M%S')}.log"
    with log.open("wb") as output:
        child = subprocess.Popen([sys.executable, os.path.abspath(__file__), *sys.argv[1:]],
                                 stdin=subprocess.DEVNULL, stdout=output, stderr=output,
                                 start_new_session=True, env={**os.environ, DETACHED: "yes"})
    print("LOG", log, "(continues if the connection drops)", flush=True)
    with log.open() as text:
        while True:
            ended = child.poll()
            print(text.read(), end="", flush=True)
            if ended is not None:
                return ended
            time.sleep(0.5)


def stop(signum, frame):
    raise InterruptedError()


if __name__ == "__main__":
    os.umask(0o077)
    if sys.argv[1:2] and sys.argv[1] in ("deploy", "import", "rollback") and DETACHED not in os.environ:
        sys.exit(detach())
    for sig in (signal.SIGHUP, signal.SIGTERM):
        signal.signal(sig, stop)
    try:
        sys.exit(main())
    except (Exception, KeyboardInterrupt) as error:
        print("STOP", p.stage, error if isinstance(error, RuntimeError) else type(error).__name__, file=sys.stderr)
        sys.exit(1)
