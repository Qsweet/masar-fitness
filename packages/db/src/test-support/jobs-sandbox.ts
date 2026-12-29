import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * مثبّت المهام المجدولة (deploy/jobs، docs/OPERATIONS_JOBS.md) بأوامر `id` و`docker` و`systemctl` مزيفة
 * في PATH، ومجلد systemd مؤقت: بلا root وبلا Docker وبلا systemd.
 */
export const ROOT = fileURLToPath(new URL("../../../..", import.meta.url));
export const dir = mkdtempSync(join(tmpdir(), "masar-jobs-"));
export const bin = join(dir, "bin");
export const masar = join(dir, "masar");
export const systemd = join(dir, "systemd");
const log = join(dir, "calls.log");

const READ_ONLY =
  /^(systemctl (show|list-timers|is-enabled|is-active|cat)( |$)|docker inspect |docker exec masar-app-1 (test -f \/app\/\S+|pnpm --silent --filter @masar\/db memberships:scheduled --count-due)$)/;

const EXECUTABLE = 0o755;

export function stub(name: string, body: string): void {
  writeFileSync(join(bin, name), `#!/bin/sh\necho "${name} $*" >> "${log}"\n${body}\n`);
  chmodSync(join(bin, name), EXECUTABLE);
}

export function run(
  script: string,
  args: string[] = [],
  env: Record<string, string> = {},
  root: string = ROOT,
) {
  writeFileSync(log, "");
  const result = spawnSync("bash", [`deploy/jobs/${script}`, ...args], {
    cwd: root,
    env: {
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      CALLS_LOG: log,
      MASAR_DIR: masar,
      MASAR_SYSTEMD_DIR: systemd,
      MASAR_DOCKER_BIN: join(bin, "docker"),
      ...env,
    },
    encoding: "utf8",
  });
  const calls = readFileSync(log, "utf8").split("\n").filter(Boolean);
  // كل أمر يُعدّ تغييرًا إلا قائمة قراءة صريحة، فلا يمر restart ولا mask ولا docker compose
  const changes = calls.filter((c) => /^(systemctl|docker) /.test(c) && !READ_ONLY.test(c));
  return { status: result.status, output: result.stdout + result.stderr, calls, changes };
}

export const installed = () => readdirSync(systemd).sort();

export function resetSandbox(): void {
  rmSync(dir, { recursive: true, force: true });
  for (const path of [bin, join(masar, "deploy"), systemd]) {
    mkdirSync(path, { recursive: true });
  }
  writeFileSync(join(masar, "deploy/compose.yml"), "name: masar\n");
  writeFileSync(join(masar, "deploy/.env"), "");
  stub("id", 'echo "${FAKE_UID:-0}"');
  stub(
    "docker",
    `case "$1" in
  inspect) [ -n "\${NO_APP:-}" ] && exit 1
    case "$*" in *Health*) echo "true \${HEALTH:-healthy}" ;; *) echo true ;; esac ;;
  exec) case "$*" in *"\${MISSING_SCRIPT:-nothing-missing}"*) exit 1 ;; *--count-due*) echo "\${DUE-0}" ;; esac ;;
esac`,
  );
  stub(
    "systemctl",
    `case "$1" in
  is-enabled)
    [ "\${MASKED_BY_SYSTEMD:-none}" = "$2" ] && { echo masked; exit 1; }
    case "$*" in *"\${ALREADY_ON:-nothing-on}"*) exit 0 ;; esac
    exit 1 ;;
  is-active) case "$*" in *"\${ALREADY_ON:-nothing-on}"*) exit 0 ;; esac; exit 3 ;;
esac
if [ "$1" = show ]; then
  case "$*" in
    *LoadState*) echo loaded ;;
    *ActiveState*) case "$2" in "\${INACTIVE:-none}") echo inactive ;; *) echo active ;; esac ;;
    *ExecMainExitTimestamp*) echo "Tue 2026-12-22 10:00:00 UTC" ;;
    *Result*) case "$2" in "\${FAILED:-none}") echo exit-code ;; *) echo success ;; esac ;;
    *) echo 0 ;;
  esac
fi`,
  );
}

export function removeSandbox(): void {
  rmSync(dir, { recursive: true, force: true });
}
