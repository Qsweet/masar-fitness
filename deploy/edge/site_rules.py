"""Rules for one independent site served by the shared Caddy. Pure functions over Caddy JSON, no I/O."""
import re

NAME = re.compile(r"^(?!www\.)(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$")
# The only substitution a site file may use: the requested path, in a redirect. {$VAR}, {env.*}, {file.*} are refused.
PLACEHOLDER = re.compile(r"\{[^\s{}]+\}?")
IMPORT_LINE = "import /etc/caddy/sites/*.caddy"
REDIRECTS = {301, 302, 307, 308}
REDIRECT_TARGET = re.compile(r"^https://([a-z0-9.-]+)(?:/[A-Za-z0-9._~/-]*)?(?:\{http\.request\.uri\})?$")


class Refused(RuntimeError):
    """The request is unsafe or the server is not in the expected state."""


def require(ok, reason):
    if not ok:
        raise Refused(reason)


def allowed_hosts(name):
    return {name, "www." + name}


def compose_text(caddyfile, sites):
    """The Caddyfile with the import line replaced by the given site files (name -> text), in glob order."""
    lines = caddyfile.splitlines()
    require(lines.count(IMPORT_LINE) == 1, "the active Caddyfile does not import the sites folder")
    at = lines.index(IMPORT_LINE)
    texts = [sites[key] for key in sorted(sites)]
    return "\n".join(lines[:at] + texts + lines[at + 1:]) + "\n"


def server_routes(config):
    servers = config["apps"]["http"]["servers"]
    require(list(servers) == ["srv0"] and servers["srv0"]["listen"] == [":443"], "unexpected listeners")
    return servers["srv0"]["routes"]


def route_hosts(route):
    match = route.get("match", [])
    require(len(match) == 1 and set(match[0]) == {"host"}, "every site block must match host names only")
    return set(match[0]["host"])


def hosts_of(config):
    return {host for route in server_routes(config) for host in route_hosts(route)}


def check_text(text):
    """Before Caddy reads the file: {$VAR} and import disappear in the adapted result, so they are refused here."""
    require(set(PLACEHOLDER.findall(text)) <= {"{uri}"}, "only the {uri} placeholder is allowed")
    require(not any(line.split()[:1] == ["import"] for line in text.splitlines()), "import is not allowed")


def check_proxy(handler, approved):
    require(set(handler) == {"handler", "upstreams"}, "reverse_proxy options are not allowed")
    for upstream in handler["upstreams"]:
        require(set(upstream) == {"dial"} and upstream["dial"] in approved,
                "the upstream is not approved for this site in deploy/edge/sites.json")


def check_redirect(handler, hosts):
    location = handler.get("headers", {}).get("Location", [])
    require(set(handler) == {"handler", "status_code", "headers"} and set(handler["headers"]) == {"Location"}
            and handler["status_code"] in REDIRECTS and len(location) == 1, "only plain redirects are allowed")
    target = REDIRECT_TARGET.match(location[0])
    require(target and target.group(1) in hosts, "a redirect must stay on the site's own https hosts")


def terminal_handler(route, nested=False):
    """The single handler of a site block. No matchers inside, so exactly one can ever answer."""
    require(set(route) <= ({"handle"} if nested else {"match", "handle", "terminal"}), "unexpected route options")
    require(len(route.get("handle", [])) == 1, "a site block must hold exactly one reverse_proxy or redir")
    handler = route["handle"][0]
    if handler.get("handler") != "subroute":
        return handler
    require(set(handler) == {"handler", "routes"} and len(handler["routes"]) == 1,
            "a site block must hold exactly one reverse_proxy or redir")
    return terminal_handler(handler["routes"][0], nested=True)


def check_site(name, config, approved):
    """The site file adapted alone: its own hosts, reverse_proxy and redir, and nothing else."""
    require(NAME.match(name), "invalid site name")
    hosts = allowed_hosts(name)
    require(set(config) == {"apps"} and set(config["apps"]) == {"http"}
            and set(config["apps"]["http"]) == {"servers"}, "global options, tls and log are not allowed")
    routes = server_routes(config)
    require(set(config["apps"]["http"]["servers"]["srv0"]) == {"listen", "routes"}, "unexpected server options")
    served, redirected = set(), {}
    for route in routes:
        require(route.get("terminal") is True, "unexpected route options")
        require(route_hosts(route) <= hosts, f"only {name} and www.{name} are allowed in this file")
        handler = terminal_handler(route)
        if handler.get("handler") == "reverse_proxy":
            check_proxy(handler, approved)
            served |= route_hosts(route)
        elif handler.get("handler") == "static_response":
            check_redirect(handler, hosts)
            target = REDIRECT_TARGET.match(handler["headers"]["Location"][0]).group(1)
            redirected.update(dict.fromkeys(route_hosts(route), target))
        else:
            raise Refused(f"directive not allowed: {handler.get('handler')}")
    require(name in hosts_of(config), f"the file does not serve {name}")
    require(set(redirected.values()) <= served, "a redirect must end at a host this file serves, not at a redirect")


def upstreams(config):
    found = set()

    def walk(value):
        if isinstance(value, dict):
            if value.get("handler") == "reverse_proxy":
                found.update(item["dial"] for item in value["upstreams"])
            for item in value.values():
                walk(item)
        elif isinstance(value, list):
            for item in value:
                walk(item)

    walk(config)
    return sorted(found)


def check_not_ours(name, own_hosts):
    """Neither a host of the main site nor a parent or child of one, even if it is not live now."""
    for host in own_hosts:
        related = host == name or host.endswith("." + name) or name.endswith("." + host)
        require(not related, f"{name} belongs to the main site ({host})")


def check_only_site_changed(name, before, after):
    """Outside this site's own routes, the two configurations are identical, including the order."""
    hosts = allowed_hosts(name)

    def without_site(config):
        rest = [route for route in server_routes(config) if not route_hosts(route) <= hosts]
        server = {**config["apps"]["http"]["servers"]["srv0"], "routes": rest}
        http = {**config["apps"]["http"], "servers": {"srv0": server}}
        return {**config, "apps": {**config["apps"], "http": http}}

    require(without_site(before) == without_site(after), "the change touches routes of other sites")
