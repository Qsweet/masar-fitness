"""Everything edge_site.py asks of the running server: Docker, Caddy, HTTPS and DNS."""
import contextlib
import fcntl
import json
import os
import re
import subprocess
import time

from site_rules import Refused, require

PROXY = os.environ.get("MASAR_PROJECT", "masar") + "-caddy-1"
CONTAINER_CADDYFILE = "/etc/caddy/Caddyfile"
ADMIN = "http://127.0.0.1:2019/config/"
MAX_REDIRECTS = 5
PENDING = "certificate pending"
# What curl reports while Caddy has no certificate for the host. Refused, timed out or untrusted are real faults.
TLS_HANDSHAKE_FAILED = 35
CERTIFICATE_POLLS = 20
POLL_SECONDS = 3
CURL = ["curl", "-s", "-o", os.devnull, "--max-time", "10", "--noproxy", "*", "--proto", "=https"]


def run(*args, data=None, timeout=45):
    # Never print configuration: the review route holds a password hash.
    done = subprocess.run(args, input=data, capture_output=True, text=True, timeout=timeout)
    if done.returncode != 0:
        lines = done.stderr.strip().splitlines()
        detail = lines[-1][:300] if lines and "caddy" in args else ""
        raise Refused(f"command failed: {' '.join(args[:6])} ({done.returncode}) {detail}".strip())
    return done.stdout


def in_proxy(*args, data=None):
    return run("docker", "exec", *(["-i"] if data is not None else []), PROXY, *args, data=data)


def container_caddyfile():
    return in_proxy("cat", CONTAINER_CADDYFILE)


@contextlib.contextmanager
def locked(paths):
    """Holds every lock whose folder exists, or refuses at once."""
    with contextlib.ExitStack() as held:
        for path in paths:
            if not path.parent.is_dir():
                continue
            lock = held.enter_context(open(path, "a", encoding="utf8"))
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise Refused(f"busy: {path}. Retry later") from None
        yield


def adapt(text):
    return json.loads(in_proxy("caddy", "adapt", "--validate", "--adapter", "caddyfile", "--config", "-", data=text))


def active():
    return json.loads(in_proxy("wget", "-Y", "off", "-qO-", ADMIN))


def http_code(host, path="/"):
    done = subprocess.run([*CURL, "-w", "%{http_code}", "--resolve", f"{host}:443:127.0.0.1", f"https://{host}{path}"],
                          capture_output=True, text=True, timeout=20)
    return done.stdout


def health(hosts):
    return {host: (http_code(host), http_code(host, "/api/health")) for host in sorted(hosts)}


def final_answer(host, hosts):
    """Follows redirects like a visitor: 'ok', PENDING, or what is wrong."""
    local = [part for item in sorted(hosts) for part in ("--resolve", f"{item}:443:127.0.0.1")]
    done = subprocess.run([*CURL, "-L", "--max-redirs", str(MAX_REDIRECTS), *local, "-w", "%{http_code} %{url_effective}",
                           f"https://{host}/"], capture_output=True, text=True, timeout=30)
    code, _, url = done.stdout.partition(" ")
    if done.returncode == TLS_HANDSHAKE_FAILED:
        return PENDING
    if code == "000":
        return f"no answer (curl {done.returncode})"
    if done.returncode != 0:
        return f"redirect loop or broken redirect (curl {done.returncode}, last {code})"
    end = re.match(r"https://([^/:]+)", url)
    if not end or end.group(1) not in hosts:
        return "ends on another host"
    return "ok" if code.startswith("2") else f"answers {code}"


def site_answers(hosts):
    """Every host of the site, waiting only while a certificate is being issued."""
    for poll in range(CERTIFICATE_POLLS):
        answers = {host: final_answer(host, hosts) for host in sorted(hosts)}
        if PENDING not in answers.values() or any(value not in ("ok", PENDING) for value in answers.values()):
            break
        if poll + 1 < CERTIFICATE_POLLS:
            time.sleep(POLL_SECONDS)
    return answers


def verify_site(hosts):
    answers = site_answers(hosts)
    broken = {host: answer for host, answer in answers.items() if answer not in ("ok", PENDING)}
    require(not broken, f"the site does not work: {broken}")
    if PENDING in answers.values():
        return f"{PENDING}. Later run: edge_site.py verify <domain>. See: docker logs {PROXY}"
    return "HTTPS OK on " + ", ".join(sorted(answers))


def addresses(host):
    done = subprocess.run(["getent", "ahosts", host], capture_output=True, text=True, timeout=20)
    return {line.split()[0] for line in done.stdout.splitlines()}


def check_dns(hosts, reference):
    """A certificate cannot be issued before the domain points here."""
    here = addresses(reference)
    require(here, f"cannot resolve {reference}")
    for host in sorted(hosts):
        require(addresses(host) == here, f"DNS of {host} does not point to this server yet")


def networks_with_alias(alias):
    """(network, container) pairs that answer to this name on any network Caddy is attached to."""
    names = json.loads(run("docker", "inspect", "-f", "{{json .NetworkSettings.Networks}}", PROXY))
    found = set()
    for network in names:
        members = json.loads(run("docker", "network", "inspect", "-f", "{{json .Containers}}", network))
        for container in members:
            ends = json.loads(run("docker", "inspect", "-f", "{{json .NetworkSettings.Networks}}", container))
            if alias in (ends.get(network, {}).get("Aliases") or []):
                found.add((network, container))
    return found


def check_upstream(dial, network):
    """One container only, on the site's own internal network, and it answers."""
    require(run("docker", "network", "inspect", "-f", "{{.Internal}}", network).strip() == "true",
            f"{network} must be an internal network")
    holders = networks_with_alias(dial.split(":")[0])
    require(len(holders) == 1 and next(iter(holders))[0] == network,
            f"{dial} must be exactly one running container, on {network}")
    try:
        in_proxy("wget", "-Y", "off", "-q", "-T", "5", "-O", os.devnull, f"http://{dial}/")
    except Refused:
        raise Refused(f"Caddy cannot read http://{dial}/") from None
