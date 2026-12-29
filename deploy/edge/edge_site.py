"""Add, replace or remove one independent site on the shared Caddy (docs/DEPLOYMENT.md).

  edge_site.py list
  edge_site.py check   <domain> <file>   validate only, nothing is written
  edge_site.py add     <domain> <file>   write the file, reload, verify, or restore the previous state
  edge_site.py remove  <domain>
  edge_site.py verify  <domain>          an installed site answers over HTTPS on every host
  edge_site.py recover                   undo an operation that was cut short, then check disk and memory agree

The domain and its container are approved in sites.json. Never restarts a container. Refuses while the review
route is on: turn it off first, then on again.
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

import shared_proxy as proxy  # noqa: E402
import site_rules as rules  # noqa: E402
from site_rules import require  # noqa: E402

CADDYFILE = Path(os.environ.get("MASAR_DIR", "/opt/masar")) / "deploy/Caddyfile"
SITES = Path(os.environ.get("EDGE_SITES_DIR", "/etc/masar-edge/sites"))
# Written before a site file changes, removed once disk and memory are verified to agree.
JOURNAL = SITES.parent / "pending.json"
REGISTRY = Path(__file__).parent / "sites.json"
# Same locks, in the same order, as deploy/lab/enable-review.sh
LOCKS = [Path(os.environ.get("MASAR_LAB_LOCK", "/opt/masar-lab/deploy/lab/private/build.lock")),
         Path(os.environ.get("MASAR_UPDATE_LOCK", "/var/lock/masar-update.lock"))]
TEMPORARY = ".new-"
RESTORE_ATTEMPTS = 3
RETRY_SECONDS = 2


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
    for folder in (SITES.parent, SITES):
        info = folder.stat()
        require(info.st_uid == os.geteuid() and not info.st_mode & 0o022, f"{folder} must be writable by its owner only")
    return {path.name.removesuffix(".caddy"): path.read_text(encoding="utf8") for path in SITES.glob("*.caddy")}


def sync_folder(folder):
    handle = os.open(folder, os.O_RDONLY)
    try:
        os.fsync(handle)
    finally:
        os.close(handle)


def write_atomic(path, text, mode):
    """Hidden temporary name: Caddy's *.caddy import never reads a partial file. Survives a power cut."""
    with tempfile.NamedTemporaryFile("w", dir=path.parent, prefix=TEMPORARY, delete=False, encoding="utf8") as file:
        file.write(text)
        file.flush()
        os.fsync(file.fileno())
    os.chmod(file.name, mode)
    os.replace(file.name, path)
    sync_folder(path.parent)


def put(name, text):
    path = SITES / f"{name}.caddy"
    if text is None:
        path.unlink(missing_ok=True)
        sync_folder(SITES)
    else:
        write_atomic(path, text, 0o644)


def close_journal():
    JOURNAL.unlink()
    sync_folder(JOURNAL.parent)


class Server:
    """The files Caddy would load after a restart, and what they mean."""

    def __init__(self):
        self.caddyfile = proxy.container_caddyfile()
        require(self.caddyfile == CADDYFILE.read_text(encoding="utf8"),
                "the container still has an older Caddyfile than the checkout. Recreate Caddy in a planned window first")
        self.sites = read_sites()
        self.own_hosts = rules.hosts_of(self.config_with({}))
        self.main_host = min(self.own_hosts, key=len)

    def config_with(self, sites):
        return proxy.adapt(rules.compose_text(self.caddyfile, sites))

    def with_site(self, name, text):
        rest = {key: value for key, value in self.sites.items() if key != name}
        return self.config_with(rest if text is None else {**rest, name: text})

    def require_settled(self):
        """No unfinished operation, disk and memory agree, and the main site is healthy."""
        require(not JOURNAL.exists(), "an earlier operation did not finish. Run: edge_site.py recover")
        self.config = self.config_with(self.sites)
        require(proxy.active() == self.config, "the active configuration differs from the files. "
                "If the review route is on, run enable-review.sh off first")
        self.health = self.healthy()

    def healthy(self):
        health = proxy.health(self.own_hosts)
        answers = [code for codes in health.values() for code in codes]
        require(health[self.main_host][1] == "200" and all(code[:1] in ("2", "3", "4") for code in answers),
                f"the main site is not healthy: {health}")
        return health


def settle(name, text, expected):
    """Disk first, then memory, until both hold the previous state. The journal stays if they never do."""
    put(name, text)
    for attempt in range(RESTORE_ATTEMPTS):
        try:
            if proxy.active() != expected:
                proxy.reload()
            if proxy.active() == expected:
                close_journal()
                return
        except (rules.Refused, OSError, ValueError, subprocess.SubprocessError):
            pass
        if attempt + 1 < RESTORE_ATTEMPTS:
            time.sleep(RETRY_SECONDS)
    raise rules.Refused("RESTORE INCOMPLETE: the previous file is back on disk but Caddy did not load it. "
                        "Nothing else will change until this succeeds: edge_site.py recover")


def ignore_signals():
    for number in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(number, signal.SIG_IGN)


def change(server, name, text, verify):
    """One journalled change: record the old text, write, reload, verify, close. Any failure restores the old text."""
    old = server.sites.get(name)
    expected = server.with_site(name, text)
    rules.check_only_site_changed(name, server.config, expected)
    write_atomic(JOURNAL, json.dumps({"name": name, "old": old, "new": text}), 0o600)
    try:
        put(name, text)
        proxy.reload()
        require(proxy.active() == expected, "the active configuration is not the validated one")
        require(proxy.health(server.own_hosts) == server.health, "the main site answers differently after the reload")
        note = verify()
        close_journal()
        return note
    except BaseException as error:
        ignore_signals()
        print(f"FAILED ({describe(error)}), restoring the previous routes", file=sys.stderr)
        settle(name, old, server.config)
        print("previous routes restored", file=sys.stderr)
        raise


def recover():
    server = Server()
    if not JOURNAL.exists():
        server.require_settled()
        print("nothing to recover, disk and memory agree")
        return
    entry = json.loads(JOURNAL.read_text(encoding="utf8"))
    name, old = entry["name"], entry["old"]
    require(server.sites.get(name) in (old, entry["new"]), f"{name} was edited by hand, check it first")
    before = server.with_site(name, old)
    require(proxy.active() in (before, server.with_site(name, entry["new"])),
            "Caddy runs something else. If the review route is on, run enable-review.sh off first")
    ignore_signals()
    settle(name, old, before)
    for folder in (SITES, SITES.parent):
        for path in folder.glob(TEMPORARY + "*"):
            path.unlink()
    server.healthy()
    print(f"RECOVERED, {name} is as it was before the unfinished operation: {'absent' if old is None else 'installed'}")


def approval(name):
    entry = json.loads(REGISTRY.read_text(encoding="utf8")).get(name)
    require(entry, f"{name} is not approved in deploy/edge/sites.json")
    return entry


def verify_site(hosts):
    answers = proxy.site_answers(hosts)
    broken = {host: answer for host, answer in answers.items() if answer not in ("ok", proxy.PENDING)}
    require(not broken, f"the site does not work: {broken}")
    if proxy.PENDING in answers.values():
        return f"{proxy.PENDING}. Later run: edge_site.py verify <domain>. See: docker logs {proxy.PROXY}"
    return "HTTPS OK on " + ", ".join(sorted(answers))


def add(server, name, text, write):
    entry = approval(name)
    rules.check_text(text)
    site = proxy.adapt(text)
    rules.check_site(name, site, entry["upstreams"])
    rules.check_not_ours(name, server.own_hosts)
    rules.check_only_site_changed(name, server.config, server.with_site(name, text))
    hosts = rules.hosts_of(site)
    proxy.check_dns(hosts, server.main_host)
    for dial in rules.upstreams(site):
        proxy.check_upstream(dial, entry["network"])
    if not write:
        print(f"CHECK OK {name}, nothing was changed")
    elif server.sites.get(name) == text:
        print(f"already active: {name}, {verify_site(hosts)}")
    else:
        print(f"SITE ACTIVE {name}, {change(server, name, text, lambda: verify_site(hosts))}")


def parse(argv):
    parser = argparse.ArgumentParser(prog="edge_site.py")
    commands = parser.add_subparsers(dest="mode", required=True)
    commands.add_parser("list")
    commands.add_parser("recover")
    for mode in ("check", "add"):
        command = commands.add_parser(mode)
        command.add_argument("name")
        command.add_argument("file", type=Path)
    for mode in ("remove", "verify"):
        commands.add_parser(mode).add_argument("name")
    return parser.parse_args(argv)


def dispatch(args):
    if args.mode == "recover":
        recover()
        return
    text = args.file.read_text(encoding="utf8") if args.mode in ("check", "add") else None
    server = Server()
    if args.mode == "verify":
        # Reads only, and works while the review route is on
        require(args.name in server.sites, f"not installed: {args.name}")
        print(verify_site(rules.hosts_of(proxy.adapt(server.sites[args.name]))))
        return
    server.require_settled()
    if text is not None:
        add(server, args.name, text, write=args.mode == "add")
        return
    require(args.name in server.sites, f"not installed: {args.name}")
    change(server, args.name, None, lambda: None)
    print(f"SITE REMOVED {args.name}")


def main(argv):
    args = parse(argv)
    if args.mode == "list":
        print("\n".join(sorted(read_sites())) or "no sites")
        if JOURNAL.exists():
            print("UNFINISHED operation, run: edge_site.py recover")
        return
    require(args.mode == "recover" or rules.NAME.match(args.name), "invalid site name")
    require(not os.environ.get("DOCKER_HOST") and proxy.run("docker", "context", "show").strip() == "default",
            "local Docker required")
    held = take_locks()
    try:
        dispatch(args)
    finally:
        for lock in held:
            lock.close()


def interrupted(_signal, _frame):
    raise InterruptedError("interrupted")


def describe(error):
    return str(error) if isinstance(error, rules.Refused) else type(error).__name__


if __name__ == "__main__":
    os.umask(0o022)
    for number in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(number, interrupted)
    try:
        main(sys.argv[1:])
    except (rules.Refused, OSError, ValueError, subprocess.SubprocessError, KeyboardInterrupt) as error:
        print("STOP", describe(error), file=sys.stderr)
        sys.exit(1)
