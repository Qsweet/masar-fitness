"""Add, replace or remove one independent site on the shared Caddy (docs/DEPLOYMENT.md).

  edge_site.py list
  edge_site.py check  <domain> <file>   validate only, nothing is written
  edge_site.py add    <domain> <file>   write the file, reload, verify, or restore the previous state
  edge_site.py remove <domain>

Never restarts a container. Refuses while the review route is on: turn it off first, then on again.
"""
import argparse
import fcntl
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time

sys.dont_write_bytecode = True  # this folder is a deployed checkout

import site_rules as rules  # noqa: E402
from site_rules import require  # noqa: E402

PROXY = os.environ.get("MASAR_PROJECT", "masar") + "-caddy-1"
CADDYFILE = Path(os.environ.get("MASAR_DIR", "/opt/masar")) / "deploy/Caddyfile"
SITES = Path(os.environ.get("EDGE_SITES_DIR", "/etc/masar-edge/sites"))
# Same locks, in the same order, as deploy/lab/enable-review.sh
LOCKS = [Path(os.environ.get("MASAR_LAB_LOCK", "/opt/masar-lab/deploy/lab/private/build.lock")),
         Path(os.environ.get("MASAR_UPDATE_LOCK", "/var/lock/masar-update.lock"))]
CONTAINER_CADDYFILE = "/etc/caddy/Caddyfile"
ADMIN = "http://127.0.0.1:2019/config/"
CERTIFICATE_POLLS = 20
POLL_SECONDS = 3


def run(*args, data=None, timeout=45):
    # Never print configuration: the review route holds a password hash.
    done = subprocess.run(args, input=data, capture_output=True, text=True, timeout=timeout)
    if done.returncode != 0:
        lines = done.stderr.strip().splitlines()
        detail = lines[-1][:300] if lines and "caddy" in args else ""
        raise rules.Refused(f"command failed: {' '.join(args[:5])} ({done.returncode}) {detail}".strip())
    return done.stdout


def in_proxy(*args, data=None):
    return run("docker", "exec", *(["-i"] if data is not None else []), PROXY, *args, data=data)


def adapt(text):
    return json.loads(in_proxy("caddy", "adapt", "--validate", "--adapter", "caddyfile", "--config", "-", data=text))


def active():
    return json.loads(in_proxy("wget", "-Y", "off", "-qO-", ADMIN))


def reload():
    in_proxy("caddy", "reload", "--adapter", "caddyfile", "--config", CONTAINER_CADDYFILE)


def take_locks():
    held = []
    for path in LOCKS:
        if not path.parent.is_dir():
            continue
        held.append(open(path, "a", encoding="utf8"))
        try:
            fcntl.flock(held[-1], fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise rules.Refused(f"busy: {path}. Retry later") from None
    return held


def read_sites():
    info = SITES.stat()
    require(info.st_uid == os.geteuid() and not info.st_mode & 0o022, f"{SITES} must be writable by its owner only")
    return {path.name.removesuffix(".caddy"): path.read_text(encoding="utf8") for path in SITES.glob("*.caddy")}


def http_code(host, path="/"):
    done = subprocess.run(["curl", "-s", "-o", os.devnull, "-w", "%{http_code}", "--max-time", "10", "--noproxy", "*",
                           "--resolve", f"{host}:443:127.0.0.1", f"https://{host}{path}"],
                          capture_output=True, text=True, timeout=20)
    return done.stdout


def health(hosts):
    return {host: (http_code(host), http_code(host, "/api/health")) for host in sorted(hosts)}


def addresses(host):
    done = subprocess.run(["getent", "ahosts", host], capture_output=True, text=True, timeout=20)
    return {line.split()[0] for line in done.stdout.splitlines()}


def check_dns(hosts, reference):
    """A certificate cannot be issued before the domain points here."""
    here = addresses(reference)
    require(here, f"cannot resolve {reference}")
    for host in sorted(hosts):
        require(addresses(host) == here, f"DNS of {host} does not point to this server yet")


class Server:
    """What Caddy runs now, checked against the files it would load after a restart."""

    def __init__(self):
        self.caddyfile = in_proxy("cat", CONTAINER_CADDYFILE)
        require(self.caddyfile == CADDYFILE.read_text(encoding="utf8"),
                "the container still has an older Caddyfile than the checkout. Recreate Caddy in a planned window first")
        self.sites = read_sites()
        self.config = adapt(rules.compose_text(self.caddyfile, self.sites))
        require(active() == self.config, "the active configuration differs from the files. "
                "If the review route is on, run enable-review.sh off first")
        self.own_hosts = rules.hosts_of(adapt(rules.compose_text(self.caddyfile, {})))
        self.health = health(self.own_hosts)
        self.main_host = min(self.own_hosts, key=len)
        answers = [code for codes in self.health.values() for code in codes]
        require(self.health[self.main_host][1] == "200" and all(code[:1] in ("2", "3", "4") for code in answers),
                f"the main site is not healthy, nothing was changed: {self.health}")


def write_atomic(path, text):
    """Hidden temporary name: Caddy's *.caddy import never reads a partial file."""
    with tempfile.NamedTemporaryFile("w", dir=path.parent, prefix=".new-", delete=False, encoding="utf8") as file:
        file.write(text)
        file.flush()
        os.fsync(file.fileno())
    os.chmod(file.name, 0o644)
    os.replace(file.name, path)


def put(name, text):
    path = SITES / f"{name}.caddy"
    if text is None:
        path.unlink(missing_ok=True)
    else:
        write_atomic(path, text)


def apply(server, name, text, expected):
    old = server.sites.get(name)
    try:
        put(name, text)
        reload()
        require(active() == expected, "the active configuration is not the validated one")
        require(health(server.own_hosts) == server.health, "the main site answers differently after the reload")
    except BaseException:
        for number in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
            signal.signal(number, signal.SIG_IGN)
        print("FAILED, restoring the previous routes", file=sys.stderr)
        put(name, old)
        reload()
        require(active() == server.config, "ROLLBACK INCOMPLETE, check Caddy by hand now")
        print("previous routes restored", file=sys.stderr)
        raise


def wait_for_site(name):
    for _ in range(CERTIFICATE_POLLS):
        code = http_code(name)
        if code != "000":
            return code
        time.sleep(POLL_SECONDS)
    return "000"


def add(server, name, text, write):
    site = adapt(text)
    rules.check_site(name, site)
    rules.check_not_ours(name, server.own_hosts)
    expected = adapt(rules.compose_text(server.caddyfile, {**server.sites, name: text}))
    rules.check_only_site_changed(name, server.config, expected)
    check_dns(rules.hosts_of(site), server.main_host)
    for upstream in rules.upstreams(site):
        try:
            in_proxy("wget", "-Y", "off", "-q", "-T", "5", "-O", os.devnull, f"http://{upstream}/")
        except rules.Refused:
            raise rules.Refused(f"Caddy cannot reach http://{upstream}/. Is the site running on its edge network?") from None
    if not write:
        print(f"CHECK OK {name}, nothing was changed")
        return
    if server.sites.get(name) == text:
        print(f"already active: {name}")
        return
    apply(server, name, text, expected)
    code = wait_for_site(name)
    note = "certificate still pending, see: docker logs " + PROXY if code == "000" else f"HTTPS {code}"
    print(f"SITE ACTIVE {name}, {note}")


def remove(server, name):
    require(name in server.sites, f"not installed: {name}")
    rest = {key: text for key, text in server.sites.items() if key != name}
    expected = adapt(rules.compose_text(server.caddyfile, rest))
    rules.check_only_site_changed(name, server.config, expected)
    apply(server, name, None, expected)
    print(f"SITE REMOVED {name}")


def parse(argv):
    parser = argparse.ArgumentParser(prog="edge_site.py")
    commands = parser.add_subparsers(dest="mode", required=True)
    commands.add_parser("list")
    for mode in ("check", "add"):
        command = commands.add_parser(mode)
        command.add_argument("name")
        command.add_argument("file", type=Path)
    commands.add_parser("remove").add_argument("name")
    return parser.parse_args(argv)


def main(argv):
    args = parse(argv)
    if args.mode == "list":
        print("\n".join(sorted(read_sites())) or "no sites")
        return
    require(rules.NAME.match(args.name), "invalid site name")
    require(not os.environ.get("DOCKER_HOST") and run("docker", "context", "show").strip() == "default",
            "local Docker required")
    text = args.file.read_text(encoding="utf8") if args.mode != "remove" else None
    held = take_locks()
    try:
        server = Server()
        if text is None:
            remove(server, args.name)
        else:
            add(server, args.name, text, write=args.mode == "add")
    finally:
        for lock in held:
            lock.close()


def interrupted(_signal, _frame):
    raise InterruptedError("interrupted")


if __name__ == "__main__":
    os.umask(0o022)
    for number in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(number, interrupted)
    try:
        main(sys.argv[1:])
    except (rules.Refused, OSError, ValueError, subprocess.SubprocessError, KeyboardInterrupt) as error:
        print("STOP", str(error) if isinstance(error, rules.Refused) else type(error).__name__, file=sys.stderr)
        sys.exit(1)
