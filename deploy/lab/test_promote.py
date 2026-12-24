"""No Docker privileges or network needed."""
import unittest
from unittest.mock import patch
import promote as p


class TestRelease(unittest.TestCase):
    old = ("saved", "old-id", "732c7e6")
    new = ("candidate", "new-id", "79f2c9e")

    def rehearsal(self, fail):
        active = ["old-id"]
        changes = []

        def change(tag, *args):
            self.assertEqual(args[-1], "app")
            self.assertIn("--no-deps", args)
            self.assertIn("--no-build", args)
            self.assertIn("--pull", args)
            self.assertIn("never", args)
            changes.append(tag)
            active[0] = {"saved": "old-id", "candidate": "new-id"}[tag]
            if fail == "startup" and tag == "candidate":
                raise RuntimeError("simulated startup failure")

        def check(version):
            if fail == "checkout" and version == self.new[2]:
                raise RuntimeError("checkout unavailable")

        with (patch.object(p.signal, "signal"),
              patch.object(p, "image", side_effect={"saved": "old-id", "candidate": "new-id"}.get),
              patch.object(p, "inspect", side_effect=lambda _: {"Image": active[0]}),
              patch.object(p, "compose", side_effect=change),
              patch.object(p, "dependencies", return_value="unchanged"),
              patch.object(p, "verify_config"),
              patch.object(p, "check_http", side_effect=check)):
            code = p.deploy(self.old, self.new, "unchanged")
        return code, changes

    def test_success(self):
        self.assertEqual(self.rehearsal(None), (0, ["candidate"]))

    def test_rollback(self):
        for failure in ("startup", "checkout"):
            with self.subTest(failure=failure):
                self.assertEqual(self.rehearsal(failure), (1, ["candidate", "saved"]))

    def test_detect_wrong_price(self):
        with patch.object(p, "get", side_effect=[
            '{"status":"ok","version":"79f2c9e","db":"up"}\n200',
            "ok\n200", "ok\n200", "ok\n200",
            'name="slug" value="yalla-start-299" name="amount" value="49900" name="agreement"\n200'
        ]):
            with self.assertRaisesRegex(RuntimeError, "checkout mismatch"):
                p.check_http("79f2c9e")


if __name__ == "__main__":
    unittest.main()
