"""python3 -m unittest discover -s deploy/edge. On every exit disk and Caddy agree, or the journal is there to recover."""
import subprocess
import unittest
from unittest import mock

import test_edge_site as base
from test_edge_site import NAME, SITE, Killed, reloads, rules, tool


class Journal(unittest.TestCase):
    def world(self, operation="add"):
        """A fake server just before one operation, and the arguments that start it."""
        world = base.Tool()
        self.addCleanup(world.doCleanups)
        world.setUp()
        if operation != "add":
            world.write(SITE if operation == "remove" else [base.route([NAME], base.proxy())])
            world.call("add", NAME, world.file)
            world.write(SITE)
        return world, ("remove", NAME) if operation == "remove" else ("add", NAME, world.file)

    def attempt(self, world, args):
        try:
            world.call(*args)
        except (OSError, rules.Refused, Killed):
            pass
        self.assertTrue(tool.JOURNAL.exists() or world.disk() == world.running, "they differ and there is no journal")

    def recovered(self, world):
        world.failing_reloads.clear()
        world.sick_after = None
        world.call("recover")
        world.settled()

    def test_any_failed_or_killed_disk_step(self):
        """Every write, delete and sync of an operation in turn, with a rollback that cannot reload either."""
        for operation in ("add", "replace", "remove"):
            for sick in (False, True):
                for error in (OSError, Killed):
                    for step in range(1, 40):
                        with self.subTest(operation=operation, sick=sick, error=error.__name__, step=step):
                            if not self.fails_at(step, error, operation, sick):
                                break
                    self.assertGreater(step, 6)
                    self.assertLess(step, 39)

    def fails_at(self, step, error, operation, sick):
        world, args = self.world(operation)
        world.sick_after = world.reloads + 1 if sick else None
        world.failing_reloads = {world.reloads + 2, world.reloads + 3, world.reloads + 4}
        calls = 0

        def counted(real):
            def run(*values, **named):
                nonlocal calls
                calls += 1
                # A dead process does nothing more, a failing disk fails once
                if calls == step or (error is Killed and calls > step):
                    raise error
                return real(*values, **named)
            return run

        unlink, replace = tool.Path.unlink, tool.os.replace
        with mock.patch.object(tool, "sync_folder", counted(tool.sync_folder)), \
                mock.patch.object(tool.os, "replace", counted(replace)), \
                mock.patch.object(tool.os, "link", counted(tool.os.link)), \
                mock.patch.object(tool.os, "unlink", counted(tool.os.unlink)), \
                mock.patch.object(tool.Path, "unlink", lambda path, **named: counted(unlink)(path, **named)):
            self.attempt(world, args)
        self.recovered(world)
        return calls >= step

    def test_a_confirmed_operation_is_closed_not_undone(self):
        world, args = self.world()
        with mock.patch.object(tool.Path, "unlink", side_effect=OSError), self.assertRaises(rules.Refused) as caught:
            world.call(*args)
        self.assertIn("agree on the new state", str(caught.exception))
        self.assertIn("was completed", world.call("recover"))
        self.assertEqual(world.installed(), [NAME + ".caddy"])
        world.settled()

    def test_a_reload_that_outlives_its_client_keeps_the_journal(self):
        for operation in ("add", "replace", "remove"):
            world, args = self.world(operation)
            before = world.installed(), world.disk()

            def client_timeout():
                world.in_flight = world.disk()
                raise subprocess.TimeoutExpired("docker exec", 45)

            with mock.patch.object(reloads, "reload", client_timeout), self.assertRaises(rules.Refused) as caught:
                world.call(*args)
            self.assertIn("RESTORE INCOMPLETE (still running)", str(caught.exception))
            world.refused("recover", reason="still running")
            self.assertTrue(tool.JOURNAL.exists())
            world.running, world.in_flight = world.in_flight, None  # it lands late
            world.call("recover")
            self.assertEqual((world.installed(), world.disk()), before)
            world.settled()

    def test_a_file_that_appears_during_the_checks_is_kept(self):
        for operation in ("add", "replace", "remove"):
            world, args = self.world(operation)
            file, text = world.sites / (NAME + ".caddy"), "# by hand\n"
            real = reloads.quiesce

            def late(at):
                calls = []

                def quiesce():
                    real()
                    calls.append(1)
                    if len(calls) == at:
                        file.write_text(text, encoding="utf8")
                return quiesce

            with mock.patch.object(reloads, "quiesce", late(1)):
                world.refused(*args, reason="Nothing was written")
            self.assertEqual(file.read_text(encoding="utf8"), text)
            self.assertFalse(tool.JOURNAL.exists())

    def test_put_never_replaces_a_text_it_did_not_see(self):
        world, _ = self.world()
        file = world.sites / (NAME + ".caddy")
        file.write_text("# by hand\n", encoding="utf8")
        for text, current in (("new", None), ("new", "old"), (None, "old")):
            with self.assertRaises(tool.ExternalChange):
                tool.put(NAME, text, current)
        with mock.patch.object(tool, "read_sites", dict), self.assertRaises(FileExistsError):
            tool.put(NAME, "new", None)  # it appeared after the last look
        self.assertEqual(file.read_text(encoding="utf8"), "# by hand\n")

    def test_advice_names_the_file_and_no_content(self):
        found = {NAME: "secret", "other.example": "secret", "extra.example": "secret"}
        said = str(tool.edited(found, [{"other.example": "x"}, {NAME: "y", "other.example": "x"}], NAME))
        self.assertIn(NAME + ".caddy (must be the text in pending.json or absent)", said)
        self.assertIn("other.example.caddy (must be as it was before this operation)", said)
        self.assertIn("extra.example.caddy (must be absent)", said)
        self.assertNotIn("secret", said)

    def test_manual_edit_during_verification_is_kept(self):
        path = tool.Path
        for change in (path.unlink, lambda file: file.write_text("# by hand\n", encoding="utf8")):
            world, args = self.world()
            file = world.sites / (NAME + ".caddy")

            def verify(_):
                change(file)
                return "ok"

            with mock.patch.object(tool, "verify_site", verify), self.assertRaises(tool.ExternalChange):
                world.call(*args)
            self.assertTrue(tool.JOURNAL.exists())
            self.assertFalse(file.exists() and file.read_text(encoding="utf8") != "# by hand\n")
            if file.exists():
                world.refused("recover", reason="changed by hand")
                file.unlink()
            self.recovered(world)

    def test_manual_edit_or_other_config_during_restore_is_kept(self):
        for kind in ("file", "config"):
            world, args = self.world()
            world.sick_after = 1
            file, real, other = world.sites / (NAME + ".caddy"), world.reload, base.config(base.OWN, base.OWN)

            def reload():
                real()
                if world.reloads == 2 and kind == "file":
                    file.write_text("# by hand\n", encoding="utf8")
                elif world.reloads == 2:
                    world.running = other

            with mock.patch.object(reloads, "reload", reload), self.assertRaises(tool.ExternalChange):
                world.call(*args)
            self.assertTrue(tool.JOURNAL.exists())
            if kind == "file":
                self.assertEqual(file.read_text(encoding="utf8"), "# by hand\n")
                file.unlink()
            else:
                self.assertEqual(world.running, other)
                world.running = world.disk()
            self.recovered(world)


if __name__ == "__main__":
    unittest.main()
