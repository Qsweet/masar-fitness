"""python3 -m unittest discover -s deploy/lab -p test_enable_review.py

The real enable-review.sh with fake docker, curl and getent. After every outcome review.json must say what Caddy runs,
because run-preview.sh trusts it.
"""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).parent / "enable-review.sh"
CADDYFILE = "mastersway.co {\n}\n"
TOOLS = {
    "getent": 'echo "187.7.74.194 STREAM $2"',
    "sleep": "exit 0",
    "curl": r'''
case "$*" in
  *api/health*) echo '{"status":"ok","db":"up"}' ;;
  *--config*) printf 200 ;;
  *) printf '%s' "${REVIEW_CODE:-401}" ;;
esac''',
    "docker": r'''
S="$FAKE_STATE"
case "$*" in
  "context show") echo default ;;
  *"wget -qO-"*) cat "$S/active" ;;
  *"cat /etc/caddy/Caddyfile") cat "$S/Caddyfile" ;;
  *"caddy adapt"*) python3 -c 'import json,sys; print(json.dumps({"text": sys.stdin.read()}))' ;;
  *"caddy reload"*)
    n=$(($(cat "$S/reloads") + 1)); echo "$n" >"$S/reloads"
    case " ${FAIL_RELOADS:-} " in *" $n "*) exit 1 ;; esac
    cat >"$S/active"
    if [ "${KILL_AFTER_RELOAD:-}" = "$n" ]; then kill -9 "$PPID"; fi ;;
  *"caddy hash-password"*) printf '$2a$%056d' 0 ;;
  *NetworkSettings.Networks*) cat "$S/networks" ;;
  *.Config.Image*) echo masar-lab-preview:aaaaaaaaaaaa ;;
  "network inspect -f {{.Internal}} {{index"*) echo "true masar_lab" ;;
  "network inspect"*) echo true ;;
  "network connect masar_lab_review masar-caddy-1") echo masar_lab_review >>"$S/networks" ;;
  "network disconnect masar_lab_review masar-caddy-1")
    [ -z "${FAIL_DISCONNECT:-}" ] || exit 1
    sed -i /masar_lab_review/d "$S/networks" ;;
  "compose "* | *check-preview.mjs) ;;
  *) echo "unexpected docker $*" >&2; exit 97 ;;
esac''',
}


class EnableReview(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.private = self.root / "deploy/lab/private"
        self.private.mkdir(parents=True)
        (self.root / "bin").mkdir()
        for name, body in TOOLS.items():
            tool = self.root / "bin" / name
            tool.write_text(f"#!/usr/bin/env bash\nset -euo pipefail\n{body}\n", encoding="utf8")
            tool.chmod(0o755)
        block = (SCRIPT.parent / "preview.Caddyfile").read_text(encoding="utf8")
        (self.root / "deploy/lab/preview.Caddyfile").write_text(block, encoding="utf8")
        (self.root / "Caddyfile").write_text(CADDYFILE, encoding="utf8")
        (self.root / "networks").write_text("masar_default\n", encoding="utf8")
        self.restart_caddy()

    def restart_caddy(self):
        """Caddy loads its file again: the review route is gone, attachments stay."""
        (self.root / "active").write_text(json.dumps({"text": CADDYFILE}), encoding="utf8")

    def run_script(self, *args, **env):
        (self.root / "reloads").write_text("0", encoding="utf8")
        done = subprocess.run(["bash", str(SCRIPT), *args], capture_output=True, text=True, timeout=30, env={
            "PATH": f"{self.root}/bin:{os.environ['PATH']}", "FAKE_STATE": str(self.root),
            "MASAR_LAB_DIR": str(self.root), "MASAR_UPDATE_LOCK": str(self.root / "lock"), **env})
        self.assertNotIn("unexpected docker", done.stderr)
        return done

    def expect(self, done, ok, route_on, attached):
        output = done.stdout + done.stderr
        self.assertEqual(done.returncode == 0, ok, output)
        active = json.loads((self.root / "active").read_text(encoding="utf8"))
        self.assertEqual("preview.mastersway.co" in active["text"], route_on, output)
        self.assertEqual((self.private / "review.json").exists(), route_on, output)
        self.assertEqual("masar_lab_review" in (self.root / "networks").read_text(encoding="utf8"), attached, output)

    def test_on_then_off(self):
        self.expect(self.run_script(), True, True, True)
        self.expect(self.run_script("off"), True, False, False)
        self.expect(self.run_script("off"), True, False, False)
        self.expect(self.run_script(), True, True, True)

    def test_failed_activation_leaves_no_mark(self):
        self.expect(self.run_script(REVIEW_CODE="502"), False, False, False)
        self.expect(self.run_script(FAIL_RELOADS="1"), False, False, False)

    def test_failed_activation_and_failed_restore_say_the_route_is_on(self):
        done = self.run_script(REVIEW_CODE="502", FAIL_RELOADS="2")
        self.expect(done, False, True, True)
        self.assertIn("RESTORE FAILED", done.stderr)
        self.expect(self.run_script("off"), True, False, False)

    def test_failed_disconnect_can_be_repeated(self):
        self.run_script()
        done = self.run_script("off", FAIL_DISCONNECT="1")
        self.expect(done, False, False, True)
        self.assertIn("still attached", done.stderr)
        self.expect(self.run_script("off"), True, False, False)

    def test_failed_off_keeps_the_mark(self):
        self.run_script()
        self.expect(self.run_script("off", FAIL_RELOADS="1"), False, True, True)

    def test_stale_mark_after_caddy_restarts(self):
        self.run_script()
        self.restart_caddy()
        self.expect(self.run_script("off"), True, False, False)
        self.run_script()
        self.restart_caddy()
        self.expect(self.run_script(), True, True, True)
        self.restart_caddy()
        self.expect(self.run_script(REVIEW_CODE="502"), False, False, False)

    def test_kill_after_the_route_is_on(self):
        self.assertNotEqual(self.run_script(KILL_AFTER_RELOAD="1").returncode, 0)
        self.expect(self.run_script("off"), True, False, False)

    def test_unknown_configuration_is_never_replaced(self):
        self.run_script()
        other = json.dumps({"text": "preview.mastersway.co and something else"})
        (self.root / "active").write_text(other, encoding="utf8")
        self.assertNotEqual(self.run_script("off").returncode, 0)
        self.assertEqual((self.root / "active").read_text(encoding="utf8"), other)


if __name__ == "__main__":
    unittest.main()
