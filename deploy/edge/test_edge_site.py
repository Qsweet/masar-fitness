"""python3 -m unittest discover -s deploy/edge. No Docker and no network: Caddy is a fake that keeps one config."""
import copy
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest import mock

sys.path.insert(0, str(Path(__file__).parent))
sys.dont_write_bytecode = True
import edge_site as tool  # noqa: E402
import site_rules as rules  # noqa: E402

NAME = "city.example"


def route(hosts, handler, **extra):
    return {"match": [{"host": hosts}], "terminal": True,
            "handle": [{"handler": "subroute", "routes": [{"handle": [handler]}]}], **extra}


def proxy(dial="city-web:8080", **extra):
    return {"handler": "reverse_proxy", "upstreams": [{"dial": dial}], **extra}


def redirect(target="https://city.example{http.request.uri}", **extra):
    return {"handler": "static_response", "status_code": 301, "headers": {"Location": [target]}, **extra}


def config(*routes, **top):
    return {"apps": {"http": {"servers": {"srv0": {"listen": [":443"], "routes": list(routes)}}}}, **top}


OWN = route(["club.example", "start.club.example"], proxy("app:3000"))
SITE = [route(["www." + NAME], redirect()), route([NAME], proxy())]
CADDYFILE = "\n".join(["R " + json.dumps(OWN), rules.IMPORT_LINE]) + "\n"


def text_of(routes):
    return "\n".join("R " + json.dumps(item) for item in routes) + "\n"


def fake_adapt(text):
    if "BROKEN" in text:
        raise rules.Refused("caddy: invalid")
    return config(*[json.loads(line[2:]) for line in text.splitlines() if line.startswith("R ")])


class SiteRules(unittest.TestCase):
    def refused(self, *routes, name=NAME, **top):
        with self.assertRaises(rules.Refused):
            rules.check_site(name, config(*routes, **top))

    def test_accepts_proxy_and_www_redirect(self):
        rules.check_site(NAME, config(*SITE))

    def test_refuses_other_hosts(self):
        self.refused(*SITE, route(["club.example"], proxy()))
        self.refused(route(["www." + NAME], proxy()))
        self.refused(route([NAME, "x." + NAME], proxy()))

    def test_refuses_path_matchers_and_match_all(self):
        both = route([NAME], proxy())
        both["match"][0]["path"] = ["/api/*"]
        self.refused(both)
        self.refused({"handle": [proxy()], "terminal": True})

    def test_refuses_unsafe_upstreams(self):
        for dial in ("app:3000", "db:5432", "localhost:2019", "127.0.0.1:2019", "evil.example:80",
                     "masar-app-1:3000", "/run/docker.sock", "city-web:8080/x"):
            with self.subTest(dial):
                self.refused(route([NAME], proxy(dial)))

    def test_refuses_other_directives(self):
        for handler in ({"handler": "file_server", "root": "/data"}, {"handler": "vars", "root": "/data"},
                        {"handler": "static_response", "body": "{file./data/x}"}, proxy(transport={}),
                        redirect("https://city.example/{env.SECRET}"), redirect("https://evil.example/"),
                        redirect(body="x")):
            with self.subTest(handler):
                self.refused(route([NAME], handler))

    def test_refuses_global_options(self):
        self.refused(*SITE, admin={"listen": "0.0.0.0:2019"})
        extra = config(*SITE)
        extra["apps"]["tls"] = {}
        with self.assertRaises(rules.Refused):
            rules.check_site(NAME, extra)

    def test_refuses_bad_names(self):
        for name in ("city", "../x.example", "www.city.example", "City.example", "a..example", ""):
            with self.subTest(name):
                self.refused(*SITE, name=name)

    def test_main_site_relatives_are_not_ours(self):
        for name in ("club.example", "preview.club.example", "example"):
            with self.subTest(name), self.assertRaises(rules.Refused):
                rules.check_not_ours(name, {"club.example"})
        rules.check_not_ours("myclub.example", {"club.example"})

    def test_detects_changes_outside_the_site(self):
        rules.check_only_site_changed(NAME, config(OWN), config(OWN, *SITE))
        changed = copy.deepcopy(OWN)
        changed["match"][0]["host"].pop()
        with self.assertRaises(rules.Refused):
            rules.check_only_site_changed(NAME, config(OWN), config(changed, *SITE))

    def test_import_line_matches_the_deployed_caddyfile(self):
        text = (Path(__file__).parent.parent / "Caddyfile").read_text(encoding="utf8")
        self.assertIn(rules.IMPORT_LINE, text.splitlines())


class Tool(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.sites = Path(folder.name) / "sites"
        self.sites.mkdir(mode=0o755)
        disk = Path(folder.name) / "Caddyfile"
        disk.write_text(CADDYFILE, encoding="utf8")
        self.file = Path(folder.name) / "site.txt"
        self.file.write_text(text_of(SITE), encoding="utf8")
        self.running = fake_adapt(CADDYFILE)
        self.reloads = 0
        self.sick_after = None
        self.dns = {}
        self.upstream_up = True
        for target, value in {
            "CADDYFILE": disk, "SITES": self.sites, "LOCKS": [Path(folder.name) / "lock"], "adapt": fake_adapt,
            "active": lambda: copy.deepcopy(self.running), "reload": self.reload, "in_proxy": self.in_proxy,
            "http_code": self.http_code, "addresses": lambda host: self.dns.get(host, {"192.0.2.1"}),
            "run": lambda *args, **_: "default\n",
        }.items():
            patch = mock.patch.object(tool, target, value)
            patch.start()
            self.addCleanup(patch.stop)

    def in_proxy(self, *args, data=None):
        if args[0] == "cat":
            return CADDYFILE
        rules.require(args[0] == "wget" and self.upstream_up, "upstream down")
        return ""

    def reload(self):
        self.reloads += 1
        self.running = fake_adapt(rules.compose_text(CADDYFILE, tool.read_sites()))

    def http_code(self, host, path="/"):
        return "502" if self.sick_after is not None and self.reloads == self.sick_after else "200"

    def call(self, *args):
        with redirect_stdout(io.StringIO()) as out, redirect_stderr(io.StringIO()):
            tool.main([str(arg) for arg in args])
        return out.getvalue()

    def refused(self, *args):
        before = self.running
        with self.assertRaises(rules.Refused):
            self.call(*args)
        self.assertEqual(self.running, before)

    def installed(self):
        return sorted(os.listdir(self.sites))

    def test_check_writes_nothing(self):
        self.assertIn("CHECK OK", self.call("check", NAME, self.file))
        self.assertEqual((self.installed(), self.reloads), ([], 0))

    def test_add_then_remove(self):
        base = self.running
        self.assertIn("SITE ACTIVE", self.call("add", NAME, self.file))
        self.assertEqual(self.installed(), [NAME + ".caddy"])
        self.assertEqual(self.running, config(OWN, *SITE))
        self.assertIn("already active", self.call("add", NAME, self.file))
        self.assertEqual(self.reloads, 1)
        self.call("remove", NAME)
        self.assertEqual((self.installed(), self.running), ([], base))

    def test_unhealthy_main_site_after_reload_restores_everything(self):
        self.sick_after = 1
        self.refused("add", NAME, self.file)
        self.assertEqual((self.installed(), self.reloads), ([], 2))

    def test_failed_replacement_restores_the_old_file(self):
        self.call("add", NAME, self.file)
        old = (self.sites / (NAME + ".caddy")).read_text(encoding="utf8")
        self.file.write_text(text_of([route([NAME], proxy("new-web:80"))]), encoding="utf8")
        self.sick_after = 2
        self.refused("add", NAME, self.file)
        self.assertEqual((self.sites / (NAME + ".caddy")).read_text(encoding="utf8"), old)

    def test_refuses_while_the_review_route_is_on(self):
        self.running = config(OWN, route(["preview.club.example"], proxy()))
        self.refused("add", NAME, self.file)
        self.assertEqual(self.installed(), [])

    def test_refuses_before_dns_points_here_or_the_site_answers(self):
        self.dns = {"www." + NAME: {"198.51.100.7"}}
        self.refused("add", NAME, self.file)
        self.dns = {}
        self.upstream_up = False
        self.refused("add", NAME, self.file)
        self.assertEqual(self.installed(), [])

    def test_refuses_broken_files_and_stale_caddyfile(self):
        self.file.write_text("BROKEN", encoding="utf8")
        self.refused("add", NAME, self.file)
        self.file.write_text(text_of(SITE), encoding="utf8")
        tool.CADDYFILE.write_text(CADDYFILE + "# newer\n", encoding="utf8")
        self.refused("add", NAME, self.file)

    def test_refuses_a_folder_others_can_write(self):
        self.sites.chmod(0o777)
        self.refused("add", NAME, self.file)

    def test_refuses_while_a_deploy_holds_the_lock(self):
        held = tool.take_locks()
        self.addCleanup(lambda: [lock.close() for lock in held])
        self.refused("add", NAME, self.file)


if __name__ == "__main__":
    unittest.main()
