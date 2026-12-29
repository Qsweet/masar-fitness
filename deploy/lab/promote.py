"""Pinned, image-only Masar release. Never build, migrate, seed or restart dependencies."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time

BASE = "732c7e6ba05b27a99fd63b32442b6e1dbc59fd79"
RC = "79f2c9e59c29b75062f7ba6a2a9f1bea565dadb0"
TAG = "masar-app:rc-" + RC[:12]
APP = "masar-app-1"
ROOT = Path("/opt/masar")
COMMAND = ["sh", "-c", "cd apps/web && exec node_modules/.bin/next start --hostname 0.0.0.0 --port 3000"]
COMPOSE = ["docker", "compose", "-p", "masar", "--env-file", "deploy/.env",
           "-f", "deploy/compose.yml", "-f", "-"]
stage = "identity"


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def run(*args, data="", timeout=45):
    # Never include rendered Compose configuration or inspect output in logs.
    p = subprocess.run(args, input=data, capture_output=True, text=True, timeout=timeout)
    require(p.returncode == 0, f"{args[0]} {args[1]} failed ({p.returncode})")
    return p.stdout.strip()


def image(ref):
    return run("docker", "image", "inspect", "-f", "{{.Id}}", ref)


def inspect(name):
    return json.loads(run("docker", "inspect", "--type", "container", name))[0]


def compose(tag, *args):
    override = {"services": {"app": {"image": tag, "command": COMMAND}}}
    return run(*COMPOSE, *args, data=json.dumps(override), timeout=180)


def verify_config(ref):
    config = json.loads(compose(ref, "config", "--format", "json"))["services"]["app"]
    require(config["image"] == ref and config["command"] == COMMAND, "unexpected startup")
    current = inspect(APP)
    labels = current["Config"]["Labels"]
    require(labels["com.docker.compose.project"] == "masar" and
            labels["com.docker.compose.service"] == "app", "wrong app")
    env = dict(item.split("=", 1) for item in current["Config"]["Env"])
    expected = config["environment"]
    require(all(env.get(k) == v for k, v in expected.items()), "environment drift")
    require(expected["ONLINE_PREVIEW"] != "yes" and expected["SEED_DEMO_DATA"] != "yes"
            and expected["ONLINE_SALES_ENABLED"] == "yes"
            and expected["PAYMENTS_MODE"] == "live" and expected["PAYMENTS_PROVIDER"] == "moyasar"
            and expected["MOYASAR_SECRET_KEY"].startswith("sk_live_")
            and expected["MOYASAR_WEBHOOK_SECRET"], "live settings need review")
    require({m["Name"] for m in current["Mounts"] if m["Type"] == "volume"} ==
            {"masar_media-data", "masar_backup-status"}, "unexpected volumes")


def get(host, path):
    return run("curl", "--silent", "--show-error", "--fail", "--max-time", "12",
               "--noproxy", "*", "--resolve", host + ":443:127.0.0.1",
               "--proto", "=https", "-H", "Cache-Control: no-cache",
               "https://" + host + path, "--write-out", "\\n%{http_code}")


def check_http(version):
    body, status = get("mastersway.co", "/api/health").rsplit("\n", 1)
    state = json.loads(body)
    require(status == "200" and state.get("version") == version and state.get("db") == "up"
            and state.get("status") == "ok", "HTTPS health mismatch")
    for host, path in [("mastersway.co", "/"), ("mastersway.co", "/en"),
                       ("start.mastersway.co", "/")]:
        require(get(host, path).endswith("\n200"), "page failed " + host + path)
    for price in ("299", "499"):
        slug = "yalla-start-" + price
        html = get("start.mastersway.co", "/online/program/" + slug)
        require(html.endswith("\n200") and f'name="amount" value="{price}00"' in html
                and f'name="slug" value="{slug}"' in html and 'name="agreement"' in html,
                "checkout mismatch " + price)
    print("HTTPS OK", version, "db up, club / and /en, start, 299, 499", flush=True)


def dependencies():
    # The proxy is another project now (shared-edge). check_http still proves the public path.
    db = inspect("masar-db-1")
    require(db["State"]["Health"]["Status"] == "healthy", "dependency unavailable")
    return [(db["Id"], db["State"]["StartedAt"])]


def switch(target, unchanged):
    global stage
    tag, digest, version = target
    stage = "switch-" + version
    require(image(tag) == digest, "image drift")
    print("Switching masar app only", version, flush=True)
    compose(tag, "up", "-d", "--no-deps", "--no-build", "--pull", "never",
            "--wait", "--wait-timeout", "90", "app")
    stage = "verify-" + version
    require(inspect(APP)["Image"] == digest and dependencies() == unchanged, "identity drift")
    verify_config(tag)
    check_http(version)


def deploy(old, new, before):
    try:
        switch(new, before)
    except BaseException:
        print("FAILED", stage, "attempting application rollback", flush=True)
        for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
            signal.signal(sig, signal.SIG_IGN)
        switch(old, before)
        print("ROLLBACK OK", old[2], flush=True)
        return 1
    print("DEPLOY OK", new[2], flush=True)
    return 0


def main():
    global stage
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["check", "deploy", "rollback"])
    mode = parser.parse_args().mode
    require(os.geteuid() == 0 and ROOT.resolve() == ROOT, "wrong host or user")
    os.chdir(ROOT)
    require(not os.getenv("DOCKER_HOST") and run("docker", "context", "show") == "default",
            "local Docker required")
    locks = []
    for path in ("/var/lock/masar-update.lock", "/run/masar-backup.lock"):
        locks.append(open(path, "a"))
        end = time.monotonic() + 45
        while True:
            try:
                fcntl.flock(locks[-1], fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                require(time.monotonic() < end, "busy lock")
                time.sleep(1)
    stage = "baseline"
    require(run("git", "rev-parse", "HEAD") == BASE and not run("git", "status", "--porcelain",
            "--untracked-files=no"), "production source drift")
    before = dependencies()
    old_id = image("9f9f47618cc0")
    new_id = image("6ded9030a8c8")
    backups = list(Path("/var/backups").glob("masar-732c7e6-????????"))
    require(len(backups) == 1, "backup selection ambiguous")
    folder = backups[0]
    old_tag = "masar-app:rollback-" + folder.name
    require(image(old_tag) == old_id, "rollback mismatch")
    old, new = (old_tag, old_id, BASE[:7]), (TAG, new_id, RC[:7])
    if mode == "rollback":
        require(inspect(APP)["Image"] == new_id, "unexpected current image")
        switch(old, before)
        print("ROLLBACK OK", old[2])
        return 0
    require(image(TAG) == new_id, "candidate mismatch")
    require(inspect(APP)["Image"] == old_id, "running app changed")
    require(run("git", "ls-remote", "--exit-code", "origin", "refs/heads/preview-v2").split()[0]
            == BASE, "watched branch changed")
    require("BRANCH=preview-v2" in run("systemctl", "show", "masar-update.service",
            "-p", "Environment", "--value").split(), "updater branch changed")
    stage = "backup"
    manifest = (folder / "manifest").read_text().splitlines()
    require(manifest[:2] == [BASE, old_id] and Path(manifest[2]).is_file(), "backup mismatch")
    require(0 <= time.time() - (folder / "db.gpg").stat().st_mtime < 86400, "refresh backup")
    subprocess.run(["sha256sum", "--check", "--status", "--strict", "SHA256SUMS"],
                   cwd=folder, check=True, timeout=180)
    stage = "migrations"
    sql = ("SELECT migration_name,CASE WHEN finished_at IS NULL THEN 'unfinished' ELSE checksum END "
           "FROM _prisma_migrations "
           "WHERE rolled_back_at IS NULL ORDER BY migration_name")
    applied = run("docker", "exec", "-e", "PGOPTIONS=-c default_transaction_read_only=on",
                  "masar-db-1", "psql", "-XAt", "-U", "masar", "-d", "masar", "-c", sql)
    expected = (folder / "expected").read_text().splitlines()
    require(len(expected) == 40 and sorted(applied.splitlines()) == sorted(expected), "migration drift")
    stage = "configuration"
    verify_config(old_tag)
    verify_config(TAG)
    stage = "before-https"
    check_http(BASE[:7])
    require(inspect(APP)["Image"] == old_id and dependencies() == before, "runtime drift")
    if mode == "check":
        print("CHECK OK no release deployed")
        return 0
    return deploy(old, new, before)


if __name__ == "__main__":
    os.umask(0o077)
    def stop(signum, frame):
        raise InterruptedError()
    for sig in (signal.SIGHUP, signal.SIGTERM):
        signal.signal(sig, stop)
    try:
        sys.exit(main())
    except (Exception, KeyboardInterrupt) as error:
        message = str(error) if isinstance(error, RuntimeError) else type(error).__name__
        print("STOP", stage, message, file=sys.stderr)
        sys.exit(1)
