"""No Docker privileges or network needed."""
import unittest
from unittest.mock import patch
import release_articles as r

SHA = "a" * 40
STATE = {"image": "old-id", "rollback": "saved", "candidate": "new-id",
         "migrations": [f"{n:02}|sum" for n in range(r.BASE_MIGRATIONS)]}


class TestArticles(unittest.TestCase):
    def run_deploy(self, code=0, published=0, migrated=None):
        steps = []
        with (patch.object(r, "ready", return_value=STATE),
              patch.object(r.p, "dependencies", return_value="same"),
              patch.object(r, "one_off", side_effect=lambda sha, command: steps.append("migrate")),
              patch.object(r, "check_migrated", side_effect=migrated),
              patch.object(r.p, "deploy", side_effect=lambda old, new, before: steps.append(old[2] + new[2]) or code),
              patch.object(r, "import_drafts", side_effect=lambda sha: steps.append("import") or published),
              patch.object(r, "hidden", side_effect=lambda: steps.append("hidden"))):
            try:
                return r.deploy(SHA), steps
            except RuntimeError:
                return "stopped", steps

    def test_order(self):
        self.assertEqual(self.run_deploy(), (0, ["migrate", "79f2c9eaaaaaaa", "import", "hidden"]))

    def test_no_import_after_app_rollback(self):
        self.assertEqual(self.run_deploy(code=1), (1, ["migrate", "79f2c9eaaaaaaa"]))

    def test_failed_migration_never_switches(self):
        self.assertEqual(self.run_deploy(migrated=RuntimeError("drift")), ("stopped", ["migrate"]))

    def test_migration_must_match_reviewed_file(self):
        applied = [*STATE["migrations"], r.MIGRATION + "|sum"]
        for checksum, accepted in (("sum", True), ("other", False)):
            with (self.subTest(checksum=checksum), patch.object(r, "shell", return_value=checksum + "  -"),
                  patch.object(r, "query", return_value="\n".join(applied))):
                if accepted:
                    r.check_migrated(SHA, STATE)
                    r.check_migrated(SHA, {**STATE, "migrations": applied})
                else:
                    with self.assertRaisesRegex(RuntimeError, "unexpected migrations"):
                        r.check_migrated(SHA, STATE)

    def test_rollback_blocked_by_published_topic(self):
        with (patch.object(r.p, "inspect", return_value={"Image": "new-id"}),
              patch.object(r, "newest", return_value=("folder", STATE)),
              patch.object(r, "query", return_value="2") as query, patch.object(r.p, "switch") as switch):
            with self.assertRaisesRegex(RuntimeError, "archive 2"):
                r.rollback(SHA)
            switch.assert_not_called()
            self.assertIn("v.topic IN", query.call_args.args[0])


if __name__ == "__main__":
    unittest.main()
