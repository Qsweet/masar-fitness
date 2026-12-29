"""python3 -m unittest discover -s deploy/edge. The real shell commands with a slow fake caddy: who may still reload?"""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).parent))
sys.dont_write_bytecode = True
import caddy_reload as reloads  # noqa: E402
import shared_proxy  # noqa: E402
import site_rules as rules  # noqa: E402

CADDY = '#!/bin/sh\necho started >>"$LOG"\nwhile [ -e "$HOLD" ]; do sleep 0.02; done\necho loaded >>"$LOG"\n'


class Reload(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.hold, self.log = self.root / "hold", self.root / "log"
        (self.root / "caddy").write_text(CADDY, encoding="utf8")
        (self.root / "caddy").chmod(0o755)
        self.env = {"PATH": f"{self.root}:{os.environ['PATH']}", "LOG": str(self.log), "HOLD": str(self.hold)}
        for module, name, value in ((reloads, "FOLDER", str(self.root / "state")), (shared_proxy, "in_proxy", self.inside)):
            patch = mock.patch.object(module, name, value)
            patch.start()
            self.addCleanup(patch.stop)

    def inside(self, *args):
        done = subprocess.run(args, env=self.env, capture_output=True, text=True, timeout=20)
        rules.require(done.returncode == 0, f"exit {done.returncode}")
        return done.stdout

    def start(self, number=None):
        """A reload whose client is gone: we never hear from it again."""
        self.hold.touch()
        process = subprocess.Popen(["sh", "-c", reloads.RELOAD, "sh", reloads.FOLDER, number or reloads.quiesce(), "x"],
                                   env=self.env)
        self.addCleanup(process.wait)
        self.addCleanup(self.hold.unlink, missing_ok=True)
        return process

    def wait_for(self, word):
        end = time.monotonic() + 10
        while not (self.log.exists() and word in self.log.read_text(encoding="utf8")):
            self.assertLess(time.monotonic(), end, f"never {word}")
            time.sleep(0.01)

    def unknown(self, reason):
        with self.assertRaises(reloads.ReloadUnknown) as caught:
            reloads.quiesce()
        self.assertIn(reason, str(caught.exception))

    def test_reloads_one_after_another(self):
        reloads.reload()
        reloads.reload()
        self.assertEqual(self.log.read_text(encoding="utf8"), "started\nloaded\n" * 2)

    def test_a_running_request_blocks_until_it_ends(self):
        process = self.start()
        self.wait_for("started")
        self.unknown("still running")
        with self.assertRaises(reloads.ReloadUnknown):
            reloads.reload()
        self.hold.unlink()
        process.wait()
        self.assertTrue(reloads.quiesce())
        self.assertEqual(self.log.read_text(encoding="utf8"), "started\nloaded\n")

    def test_a_request_that_starts_after_quiesce_does_nothing(self):
        number = reloads.quiesce()
        reloads.quiesce()
        self.assertEqual(self.start(number).wait(), 75)
        self.assertFalse(self.log.exists())

    def test_a_request_that_died_needs_a_restart(self):
        process = self.start()
        self.wait_for("started")
        process.kill()
        process.wait()
        self.unknown("still running")  # caddy itself still works and holds the lock
        self.hold.unlink()
        self.wait_for("loaded")
        end = time.monotonic() + 10
        while time.monotonic() < end:
            try:
                self.unknown("died")
                break
            except AssertionError:
                time.sleep(0.01)
        self.unknown("planned window")
        (self.root / "state/running").write_text("an earlier run of the container\n", encoding="utf8")
        self.assertTrue(reloads.quiesce())

    def test_a_failed_reload_is_a_known_outcome(self):
        (self.root / "caddy").write_text("#!/bin/sh\nexit 1\n", encoding="utf8")
        with self.assertRaises(rules.Refused):
            reloads.reload()
        self.assertTrue(reloads.quiesce())


if __name__ == "__main__":
    unittest.main()
