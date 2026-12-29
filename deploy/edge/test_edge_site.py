"""python3 -m unittest discover -s deploy/edge. No Docker and no network: Caddy is a fake that keeps one config."""
import copy
import io
import json
import os
from pathlib import Path
import sys
import subprocess
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest import mock

sys.path.insert(0, str(Path(__file__).parent))
sys.dont_write_bytecode = True
import caddy_reload as reloads  # noqa: E402
import edge_site as tool  # noqa: E402
import shared_proxy as proxy_io  # noqa: E402
import site_rules as rules  # noqa: E402
from fixtures import APPROVED, NAME, NETWORK, OWN, SITE, config, proxy, route  # noqa: E402


def text_of(routes):
    """Fake Caddyfile lines. Hex, so the braces of JSON are not read as Caddy placeholders."""
    return "".join(f"R {json.dumps(item).encode().hex()}\n" for item in routes)


CADDYFILE = text_of([OWN]) + rules.IMPORT_LINE + "\n"


def fake_adapt(text):
    if "BROKEN" in text:
        raise rules.Refused("caddy: invalid")
    return config(*[json.loads(bytes.fromhex(line[2:])) for line in text.splitlines() if line.startswith("R ")])


class FinalAnswer(unittest.TestCase):
    def answer(self, output, code=0):
        done = subprocess.CompletedProcess([], code, stdout=output)
        with mock.patch.object(proxy_io.subprocess, "run", return_value=done):
            return proxy_io.final_answer(NAME, {NAME, "www." + NAME})

    def test_reads_curl(self):
        self.assertEqual(self.answer("200 https://city.example/"), "ok")
        self.assertEqual(self.answer("000 https://city.example/", 35), proxy_io.PENDING)
        self.assertIn("redirect loop", self.answer("301 https://city.example/", 47))
        for fault in (7, 28, 60):  # refused, timed out, untrusted certificate
            self.assertIn("no answer", self.answer("000 https://city.example/", fault))
        self.assertIn("another host", self.answer("200 https://evil.example/"))
        self.assertIn("502", self.answer("502 https://city.example/"))


class Killed(BaseException):
    """The process dies: nothing after this point runs, not even the restore."""


class Tool(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.sites = self.root / "sites"
        self.sites.mkdir(mode=0o755)
        (self.root / "Caddyfile").write_text(CADDYFILE, encoding="utf8")
        (self.root / "registry").write_text(json.dumps({NAME: {"network": NETWORK, "upstreams": APPROVED}}), encoding="utf8")
        self.file = self.root / "site.txt"
        self.write(SITE)
        self.running = fake_adapt(CADDYFILE)
        self.reloads = 0
        self.failing_reloads = set()
        self.sick_after = None
        self.dns = {}
        self.answer = "ok"
        self.holders = {(NETWORK, "id")}
        self.patch(tool, CADDYFILE=self.root / "Caddyfile", SITES=self.sites, JOURNAL=self.root / "pending.json",
                   REGISTRY=self.root / "registry", LOCKS=[self.root / "lock"], RETRY_SECONDS=0,
                   ignore_signals=lambda: None)
        self.patch(proxy_io, adapt=fake_adapt, active=lambda: copy.deepcopy(self.running),
                   container_caddyfile=lambda: CADDYFILE, in_proxy=lambda *_, **__: "", http_code=self.http_code,
                   final_answer=lambda *_: self.answer, POLL_SECONDS=0, networks_with_alias=lambda _: self.holders,
                   addresses=lambda host: self.dns.get(host, {"192.0.2.1"}),
                   run=lambda *args, **_: "true" if "network" in args else "default")

        self.patch(reloads, reload=self.reload, quiesce=self.quiesce)
        self.in_flight = None

    def quiesce(self):
        """An earlier reload whose client gave up is still running inside the container."""
        if self.in_flight is not None:
            raise reloads.ReloadUnknown("still running")

    def patch(self, module, **values):
        for name, value in values.items():
            patch = mock.patch.object(module, name, value)
            patch.start()
            self.addCleanup(patch.stop)

    def write(self, routes):
        self.file.write_text(text_of(routes), encoding="utf8")

    def reload(self):
        self.reloads += 1
        rules.require(self.reloads not in self.failing_reloads, "reload failed")
        self.running = self.disk()

    def disk(self):
        return fake_adapt(rules.compose_text(CADDYFILE, tool.read_sites()))

    def http_code(self, host, path="/"):
        return "502" if self.sick_after is not None and self.reloads == self.sick_after else "200"

    def call(self, *args):
        with redirect_stdout(io.StringIO()) as out, redirect_stderr(io.StringIO()):
            self.code = tool.main([str(arg) for arg in args])
        return out.getvalue()

    def refused(self, *args, reason=""):
        before = self.running
        with self.assertRaises(rules.Refused) as caught:
            self.call(*args)
        self.assertIn(reason, str(caught.exception))
        self.assertEqual(self.running, before)

    def installed(self):
        return sorted(os.listdir(self.sites))

    def settled(self):
        self.assertFalse(tool.JOURNAL.exists())
        self.assertEqual(self.disk(), self.running)

    def test_check_writes_nothing(self):
        self.assertIn("CHECK OK", self.call("check", NAME, self.file))
        self.assertEqual((self.installed(), self.reloads), ([], 0))

    def test_add_then_remove(self):
        base = self.running
        self.assertIn("HTTPS OK on city.example, www.city.example", self.call("add", NAME, self.file))
        self.assertEqual((self.installed(), self.running), ([NAME + ".caddy"], config(OWN, *SITE)))
        self.assertIn("SITE ACTIVE", self.call("add", NAME, self.file))
        self.assertEqual(self.reloads, 1)
        self.settled()
        self.call("remove", NAME)
        self.assertEqual((self.installed(), self.running), ([], base))
        self.settled()

    def test_every_single_failure_restores_the_previous_state(self):
        def bad_answer():
            self.answer = "redirect loop"

        def sick():
            self.sick_after = self.reloads + 1

        def no_reload():
            self.failing_reloads = {self.reloads + 1}

        for fault in (bad_answer, sick, no_reload):
            for replace in (False, True):
                with self.subTest(fault=fault.__name__, replace=replace):
                    self.setUp()
                    if replace:
                        self.write([route([NAME], proxy())])
                        self.call("add", NAME, self.file)
                        self.write(SITE)
                    before = self.installed(), self.disk()
                    fault()
                    self.refused("add", NAME, self.file)
                    self.assertEqual((self.installed(), self.disk()), before)
                    self.settled()

    def test_failed_restore_is_remembered_and_recovered(self):
        base = self.running
        self.sick_after, self.failing_reloads = 1, {2, 3, 4}
        with self.assertRaises(rules.Refused) as caught:
            self.call("add", NAME, self.file)
        self.assertIn("RESTORE INCOMPLETE", str(caught.exception))
        self.assertNotEqual(self.disk(), self.running)
        self.assertTrue(tool.JOURNAL.exists())
        self.assertIn("UNFINISHED", self.call("list"))
        for command in (("add", NAME, self.file), ("check", NAME, self.file)):
            self.refused(*command, reason="recover")
        self.failing_reloads = {5, 6, 7}
        self.refused("recover", reason="RESTORE INCOMPLETE")
        self.assertIn("RECOVERED", self.call("recover"))
        self.assertEqual((self.installed(), self.running), ([], base))
        self.settled()
        self.assertIn("SITE ACTIVE", self.call("add", NAME, self.file))

    def dies_on_decision(self):
        real = tool.write_journal

        def write(name, old, new, settled=None):
            if settled:
                raise Killed
            real(name, old, new)
        return write

    def killed_at(self, stage):
        """Dies just before or after one step. The restore never runs."""
        def dies_after(real):
            def step(*args):
                real(*args)
                raise Killed
            return step

        def dead(*_):
            raise Killed

        module, name, value = {
            "journal written": (tool, "put", dead), "file written": (reloads, "reload", dead),
            "reloaded": (reloads, "reload", dies_after(self.reload)), "verified": (tool, "write_journal", self.dies_on_decision()),
        }[stage]
        return mock.patch.object(module, name, value), mock.patch.object(tool, "restore", dead)

    def test_a_kill_at_any_stage_is_recovered(self):
        for operation in ("add", "replace", "remove"):
            for stage in ("journal written", "file written", "reloaded", "verified"):
                with self.subTest(operation=operation, stage=stage):
                    self.setUp()
                    if operation != "add":
                        self.write([route([NAME], proxy())] if operation == "replace" else SITE)
                        self.call("add", NAME, self.file)
                        self.write(SITE)
                    before = self.installed(), self.disk()
                    (self.sites / ".new-left").write_text("half", encoding="utf8")
                    step, restore = self.killed_at(stage)
                    with step, restore, self.assertRaises(Killed):
                        self.call(*(("remove", NAME) if operation == "remove" else ("add", NAME, self.file)))
                    self.refused("remove", NAME, reason="recover")
                    self.assertIn("RECOVERED", self.call("recover"))
                    self.assertEqual((self.installed(), self.disk()), before)
                    self.settled()

    def test_recover_with_nothing_pending_changes_nothing(self):
        self.assertIn("nothing to recover", self.call("recover"))
        self.assertEqual(self.reloads, 0)

    def test_recover_keeps_hands_off_unknown_states(self):
        step, restore = self.killed_at("file written")
        with step, restore, self.assertRaises(Killed):
            self.call("add", NAME, self.file)
        path = self.sites / (NAME + ".caddy")
        text = path.read_text(encoding="utf8")
        path.write_text(text + "# by hand\n", encoding="utf8")
        self.refused("recover", reason="changed by hand meanwhile: city.example.caddy (must be the text in pending.json or absent)")
        path.write_text(text, encoding="utf8")
        self.running = config(OWN, route(["preview.club.example"], proxy()))
        self.refused("recover", reason="review route")

    def test_pending_certificate_is_not_a_failure(self):
        self.answer = proxy_io.PENDING
        self.assertIn("NOT PROVEN", self.call("add", NAME, self.file))
        self.assertEqual(self.code, 3)
        self.settled()
        self.call("verify", NAME)
        self.assertEqual(self.code, 3)
        self.running = config(OWN, *SITE, route(["preview.club.example"], proxy()))
        self.answer = "ok"
        self.assertIn("HTTPS OK", self.call("verify", NAME))
        self.assertEqual(self.code, 0)

    def test_refuses_while_the_review_route_is_on(self):
        self.running = config(OWN, route(["preview.club.example"], proxy()))
        self.refused("add", NAME, self.file, reason="review route")
        self.assertEqual(self.installed(), [])

    def test_refuses_before_the_site_is_ready(self):
        self.dns = {"www." + NAME: {"198.51.100.7"}}
        self.refused("add", NAME, self.file, reason="DNS")
        self.dns = {}
        for holders in (set(), {("masar_default", "id")}, {(NETWORK, "id"), ("masar_default", "other")}):
            self.holders = holders
            self.refused("add", NAME, self.file, reason="exactly one running container")
        self.assertEqual(self.installed(), [])

    def test_refuses_an_unapproved_domain(self):
        (self.root / "registry").write_text("{}", encoding="utf8")
        self.refused("add", NAME, self.file, reason="not approved")

    def test_refuses_broken_files_and_stale_caddyfile(self):
        self.file.write_text("BROKEN", encoding="utf8")
        self.refused("add", NAME, self.file)
        self.write(SITE)
        tool.CADDYFILE.write_text(CADDYFILE + "# newer\n", encoding="utf8")
        self.refused("add", NAME, self.file, reason="older Caddyfile")

    def test_refuses_a_folder_others_can_write(self):
        self.sites.chmod(0o777)
        self.refused("add", NAME, self.file)

    def test_refuses_while_a_deploy_holds_the_lock(self):
        with proxy_io.locked(tool.LOCKS):
            self.refused("add", NAME, self.file, reason="busy")
        self.assertIn("SITE ACTIVE", self.call("add", NAME, self.file))


if __name__ == "__main__":
    unittest.main()
