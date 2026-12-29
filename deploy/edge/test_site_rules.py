"""python3 -m unittest discover -s deploy/edge. What a site file may and may not contain."""
import copy
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).parent))
sys.dont_write_bytecode = True
import site_rules as rules  # noqa: E402
from fixtures import APPROVED, NAME, OWN, SITE, config, proxy, redirect, route  # noqa: E402


class SiteRules(unittest.TestCase):
    def refused(self, *routes, name=NAME, **top):
        with self.assertRaises(rules.Refused):
            rules.check_site(name, config(*routes, **top), APPROVED)

    def test_accepts_proxy_and_redirect_in_either_direction(self):
        rules.check_site(NAME, config(*SITE), APPROVED)
        rules.check_site(NAME, config(route(["www." + NAME], proxy()),
                                      route([NAME], redirect("https://www.city.example/"))), APPROVED)

    def test_refuses_other_hosts(self):
        self.refused(*SITE, route(["club.example"], proxy()))
        self.refused(route(["www." + NAME], proxy()))
        self.refused(route([NAME, "x." + NAME], proxy()))

    def test_refuses_path_matchers_and_match_all(self):
        both = route([NAME], proxy())
        both["match"][0]["path"] = ["/api/*"]
        self.refused(both)
        self.refused({"handle": [proxy()], "terminal": True})

    def test_refuses_every_upstream_outside_the_approved_list(self):
        for dial in ("app:3000", "db:5432", "localhost:2019", "127.0.0.1:2019", "evil.example:80", "other-web:8080",
                     "city-web:9090", "{http.request.header.X}", "/run/docker.sock"):
            with self.subTest(dial):
                self.refused(route([NAME], proxy(dial)))

    def test_refuses_redirect_loops(self):
        self.refused(route([NAME], redirect()))
        self.refused(route([NAME], redirect("https://www.city.example/")), route(["www." + NAME], redirect()))
        self.refused(route([NAME, "www." + NAME], redirect()))

    def test_refuses_two_answers_in_one_block(self):
        both = route([NAME], proxy())
        both["handle"][0]["routes"].insert(0, {"handle": [redirect()]})
        self.refused(both)

    def test_refuses_other_directives(self):
        for handler in ({"handler": "file_server", "root": "/data"}, {"handler": "vars", "root": "/data"},
                        {"handler": "static_response", "body": "{file./data/x}"}, proxy(transport={}),
                        redirect("https://city.example/{env.SECRET}"), redirect("https://evil.example/"),
                        redirect(body="x")):
            with self.subTest(handler):
                self.refused(route([NAME], handler))

    def test_refuses_substitution_and_import_in_the_text(self):
        rules.check_text("a.example {\n\tredir https://a.example{uri} permanent\n}\n")
        for text in ("{$SITE_HOST} {\n}", "redir https://a{env.X}", "x {file./etc/passwd}", "{http.request.host}",
                     "a {\n\timport /data/*\n}"):
            with self.subTest(text), self.assertRaises(rules.Refused):
                rules.check_text(text)

    def test_refuses_global_options(self):
        self.refused(*SITE, admin={"listen": "0.0.0.0:2019"})
        extra = config(*SITE)
        extra["apps"]["tls"] = {}
        with self.assertRaises(rules.Refused):
            rules.check_site(NAME, extra, APPROVED)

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


if __name__ == "__main__":
    unittest.main()
