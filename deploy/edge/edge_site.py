"""Add, replace or remove one independent site on the shared Caddy (docs/DEPLOYMENT.md). Commands: command_line.py.

The domain and its container are approved in sites.json. Never restarts a container. Refuses while the review
route is on: turn it off first, then on again. On every exit disk and Caddy agree, or pending.json is there for
`recover`.
"""
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time

sys.dont_write_bytecode = True  # this folder is a deployed checkout

from command_line import describe, ignore_signals, interrupted, parse, report  # noqa: E402
from outside_change import ExternalChange, edited, other_config  # noqa: E402
import caddy_reload as reloads  # noqa: E402
import shared_proxy as proxy  # noqa: E402
from shared_proxy import verify_site  # noqa: E402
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


def write_atomic(path, text, mode, new=False):
    """Hidden temporary name: Caddy's *.caddy import never reads a partial file. Survives a power cut."""
    with tempfile.NamedTemporaryFile("w", dir=path.parent, prefix=TEMPORARY, delete=False, encoding="utf8") as file:
        file.write(text)
        file.flush()
        os.fsync(file.fileno())
    os.chmod(file.name, mode)
    if new:  # unlike a rename, fails if the file appeared meanwhile
        os.link(file.name, path)
        os.unlink(file.name)
    else:
        os.replace(file.name, path)
    sync_folder(path.parent)


def put(name, text, current):
    """Only over the text we last saw: `current` is read again right before the write."""
    path = SITES / f"{name}.caddy"
    found = read_sites()
    if found.get(name) != current:
        raise edited(found, [replaced(found, name, current)], name)
    if text is None:
        path.unlink(missing_ok=True)
        sync_folder(SITES)
    else:
        write_atomic(path, text, 0o644, new=current is None)


def write_journal(name, old, new, settled=None):
    """Without `settled` the outcome is unknown: a reload may still be running. It is the decision, 'old' or 'new',
    recorded once no reload can land any more and disk and memory were seen to agree."""
    entry = {"name": name, "old": old, "new": new, "settled": settled}
    write_atomic(JOURNAL, json.dumps(entry), 0o600)


def finish(name, old, new, settled):
    """Only after confirm(). Both states agree, so a failure here changes nothing more."""
    try:
        write_journal(name, old, new, settled)
        JOURNAL.unlink()
        sync_folder(JOURNAL.parent)
    except OSError as error:
        raise rules.Refused(f"disk and Caddy agree on the {settled} state, but closing the journal failed "
                            f"({type(error).__name__}). The final result is decided by: edge_site.py recover. "
                            "Then run list, and verify if the site is installed") from None


def confirm(sites, config, name):
    """The last look before closing: no reload can land any more, then the files and Caddy as they are now."""
    reloads.quiesce()
    found = read_sites()
    if found != sites:
        raise edited(found, [sites], name)
    if proxy.active() != config:
        raise other_config()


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
        return self.config_with(replaced(self.sites, name, text))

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


def replaced(sites, name, text):
    rest = {key: value for key, value in sites.items() if key != name}
    return rest if text is None else {**rest, name: text}


def restore(server, name, old, new, before, after):
    """Disk first, then memory, until both hold the previous state. The journal stays if they never do.

    `before` and `after` are the only configurations this operation could have left in Caddy.
    """
    target, written = replaced(server.sites, name, old), replaced(server.sites, name, new)
    for attempt in range(RESTORE_ATTEMPTS):
        try:
            reloads.quiesce()  # until then the active configuration may still change under us
            on_disk, active = read_sites(), proxy.active()
            if on_disk not in (target, written):
                raise edited(on_disk, [target, written], name)
            if active not in (before, after):
                raise other_config()
            if on_disk != target:
                put(name, old, new)
            if active != before:
                reloads.reload()
            confirm(target, before, name)
            break
        except ExternalChange:
            raise
        except (rules.Refused, OSError, ValueError, subprocess.SubprocessError) as error:
            reason = describe(error)
            if attempt + 1 < RESTORE_ATTEMPTS:
                time.sleep(RETRY_SECONDS)
    else:
        raise rules.Refused(f"RESTORE INCOMPLETE ({reason}). Nothing else will change until this succeeds: "
                            "edge_site.py recover")
    finish(name, old, new, "old")


def change(server, name, text, verify):
    """Journal, write, reload, verify, confirm, close. A failure before the confirmation restores the old text;
    after it nothing is undone, because the journal may already be gone."""
    old = server.sites.get(name)
    expected = server.with_site(name, text)
    rules.check_only_site_changed(name, server.config, expected)
    try:
        confirm(server.sites, server.config, name)
    except ExternalChange:
        raise rules.Refused("a file or Caddy changed during the checks. Nothing was written. Run it again") from None
    write_journal(name, old, text)
    try:
        put(name, text, old)
        reloads.reload()
        require(proxy.active() == expected, "the active configuration is not the validated one")
        require(proxy.health(server.own_hosts) == server.health, "the main site answers differently after the reload")
        note = verify()
        confirm(replaced(server.sites, name, text), expected, name)
    except ExternalChange:
        raise
    except BaseException as error:
        ignore_signals()
        print(f"FAILED ({describe(error)}), restoring the previous routes", file=sys.stderr)
        restore(server, name, old, text, server.config, expected)
        print("previous routes restored", file=sys.stderr)
        raise
    finish(name, old, text, "new")
    return note


def recover():
    server = Server()
    if not JOURNAL.exists():
        server.require_settled()
        print("nothing to recover, disk and memory agree")
        return 0
    entry = json.loads(JOURNAL.read_text(encoding="utf8"))
    name, old, new = entry["name"], entry["old"], entry["new"]
    ignore_signals()
    if entry["settled"]:
        final = entry[entry["settled"]]
        confirm(replaced(server.sites, name, final), server.with_site(name, final), name)
        finish(name, old, new, entry["settled"])
    else:
        final = old
        restore(server, name, old, new, server.with_site(name, old), server.with_site(name, new))
    for folder in (SITES, SITES.parent):
        for path in folder.glob(TEMPORARY + "*"):
            path.unlink()
    server.healthy()
    outcome = "completed" if entry["settled"] == "new" else "undone"
    print(f"RECOVERED, the unfinished operation was {outcome}: {name} is {'absent' if final is None else 'installed'}")
    return 0


def approval(name):
    entry = json.loads(REGISTRY.read_text(encoding="utf8")).get(name)
    require(entry, f"{name} is not approved in deploy/edge/sites.json")
    return entry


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
        return 0
    if server.sites.get(name) == text:
        return report(name, verify_site(hosts))
    return report(name, change(server, name, text, lambda: verify_site(hosts)))


def dispatch(args):
    if args.mode == "recover":
        return recover()
    text = args.file.read_text(encoding="utf8") if args.mode in ("check", "add") else None
    server = Server()
    if args.mode != "verify":  # it only reads, and works while the review route is on
        server.require_settled()
    if text is not None:
        return add(server, args.name, text, write=args.mode == "add")
    require(args.name in server.sites, f"not installed: {args.name}")
    if args.mode == "verify":
        return report(args.name, verify_site(rules.hosts_of(proxy.adapt(server.sites[args.name]))))
    change(server, args.name, None, lambda: None)
    print(f"SITE REMOVED {args.name}")
    return 0


def main(argv):
    args = parse(argv)
    if args.mode == "list":
        print("\n".join(sorted(read_sites())) or "no sites")
        if JOURNAL.exists():
            print("UNFINISHED operation, run: edge_site.py recover")
        return 0
    require(args.mode == "recover" or rules.NAME.match(args.name), "invalid site name")
    require(not os.environ.get("DOCKER_HOST") and proxy.run("docker", "context", "show").strip() == "default",
            "local Docker required")
    with proxy.locked(LOCKS):
        return dispatch(args)


if __name__ == "__main__":
    os.umask(0o022)
    for number in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(number, interrupted)
    try:
        sys.exit(main(sys.argv[1:]))
    except (rules.Refused, OSError, ValueError, subprocess.SubprocessError, KeyboardInterrupt) as error:
        print("STOP", describe(error), file=sys.stderr)
        sys.exit(1)
