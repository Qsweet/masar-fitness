import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

/**
 * مثبّت المهام المجدولة (deploy/jobs، docs/OPERATIONS_JOBS.md) بأوامر `id` و`docker` و`systemctl` مزيفة
 * في PATH، ومجلد systemd مؤقت: بلا root وبلا Docker وبلا systemd.
 */
const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "masar-jobs-"));
const bin = join(dir, "bin");
const masar = join(dir, "masar");
const systemd = join(dir, "systemd");
const log = join(dir, "calls.log");

const AUTO = [
  "masar-payments-reconcile",
  "masar-orders-expire",
  "masar-tracking-dispatch",
  "masar-tracking-purge",
];
const DIGITAL = "masar-digital-delivery";
const UNIT_FILES = [...AUTO, DIGITAL].flatMap((n) => [`${n}.service`, `${n}.timer`]).sort();
const FOREIGN = ["masar-backup.timer", "masar-update.service", "other-app.timer"];

const READ_ONLY =
  /^(systemctl (show|list-timers|is-enabled|is-active|cat)( |$)|docker inspect |docker exec masar-app-1 test -f \/app\/\S+$)/;

function stub(name: string, body: string): void {
  writeFileSync(join(bin, name), `#!/bin/sh\necho "${name} $*" >> "${log}"\n${body}\n`);
  chmodSync(join(bin, name), 0o755);
}

function run(script: string, args: string[] = [], env: Record<string, string> = {}) {
  writeFileSync(log, "");
  const result = spawnSync("bash", [`deploy/jobs/${script}`, ...args], {
    cwd: ROOT,
    env: {
      PATH: `${bin}:${process.env.PATH ?? ""}`,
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

const installed = () => readdirSync(systemd).sort();

beforeEach(() => {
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
  exec) case "$*" in *"\${MISSING_SCRIPT:-nothing-missing}"*) exit 1 ;; esac ;;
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
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("مثبّت المهام المجدولة", () => {
  it("يثبّت الوحدات ويفعّل المؤقتات عدا التسليم الرقمي، وتكراره يعطي النتيجة نفسها", () => {
    const first = run("install.sh");
    expect(first.status, first.output).toBe(0);
    expect(installed()).toEqual(UNIT_FILES);
    expect(first.changes).toEqual([
      "systemctl daemon-reload",
      `systemctl enable --now ${AUTO.map((n) => `${n}.timer`).join(" ")}`,
    ]);
    const second = run("install.sh");
    expect(second.status, second.output).toBe(0);
    expect(installed()).toEqual(UNIT_FILES);
    expect(second.changes).toEqual(first.changes);
    expect(second.calls.join("\n")).not.toMatch(/docker (compose|restart|stop|start|run)/);
  });

  it("التسليم الرقمي يُفعَّل بطلبه الصريح فقط", () => {
    const result = run("install.sh", ["--with-digital-delivery"]);
    expect(result.status, result.output).toBe(0);
    expect(result.changes.at(-1)).toContain(`${DIGITAL}.timer`);
  });

  it("إعادة التثبيت بلا الخيار تقول إن مؤقت التسليم ما زال يعمل ولا توقفه", () => {
    const result = run("install.sh", [], { ALREADY_ON: `${DIGITAL}.timer` });
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain("STILL RUNNING");
    expect(result.output).toContain(`systemctl disable --now ${DIGITAL}.timer`);
    expect(result.output).not.toContain("NOT enabled");
    expect(result.changes.join("\n")).not.toContain(DIGITAL);
  });

  it("حاوية بلا فحص صحة تُقبل بملاحظة", () => {
    const result = run("install.sh", [], { HEALTH: "none" });
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain("defines no healthcheck");
  });

  it("التجربة الجافة لا تغيّر شيئًا، تثبيتًا وإزالة", () => {
    const dry = run("install.sh", ["--dry-run"]);
    expect(dry.status, dry.output).toBe(0);
    expect(dry.output).toContain("would run: systemctl enable --now");
    expect(dry.changes).toEqual([]);
    expect(installed()).toEqual([]);

    run("install.sh");
    const removal = run("install.sh", ["--uninstall", "--dry-run"]);
    expect(removal.status, removal.output).toBe(0);
    expect(removal.changes).toEqual([]);
    expect(installed()).toEqual(UNIT_FILES);
  });

  it("الإزالة تحذف وحداتها وحدها، وتعمل والموقع متوقف", () => {
    run("install.sh");
    for (const name of FOREIGN) {
      writeFileSync(join(systemd, name), "keep");
    }
    const result = run("install.sh", ["--uninstall"], { NO_APP: "1" });
    expect(result.status, result.output).toBe(0);
    expect(installed()).toEqual([...FOREIGN].sort());
    for (const call of result.changes.filter((c) => c !== "systemctl daemon-reload")) {
      expect(call).toMatch(/^systemctl disable --now masar-[a-z-]+\.timer$/);
      expect(call).not.toMatch(/backup|update/);
    }
    expect(run("install.sh", ["--uninstall"]).changes).toEqual([]);
  });

  it("يقول عن كل وحدة: جديدة أو مطابقة أو مختلفة، ويحفظ نسخة المختلفة", () => {
    const unit = "masar-orders-expire.timer";
    writeFileSync(join(systemd, unit), "[Timer]\nOnCalendar=hourly\n");
    const dry = run("install.sh", ["--dry-run"]);
    expect(dry.output).toContain(`${unit}: DIFFERENT`);
    expect(dry.output).toContain("-OnCalendar=hourly");
    expect(dry.output).toContain("masar-orders-expire.service: new");
    expect(dry.changes).toEqual([]);
    expect(installed()).toEqual([unit]);

    const first = run("install.sh");
    expect(first.status, first.output).toBe(0);
    const backups = installed().filter((f) => f.startsWith(`${unit}.bak-`));
    expect(backups).toHaveLength(1);
    expect(readFileSync(join(systemd, backups[0] ?? ""), "utf8")).toContain("hourly");
    const second = run("install.sh");
    expect(second.output).toContain(`${unit}: identical`);
    expect(second.output).not.toContain("DIFFERENT");
  });

  it.each(["devnull", "empty", "systemd"])(
    "وحدة محجوبة (%s) تُرفض وحدها، وبـ--force تُستبدل",
    (kind) => {
      const unit = "masar-orders-expire.timer";
      const env: Record<string, string> = {};
      if (kind === "devnull") {
        symlinkSync("/dev/null", join(systemd, unit));
      } else if (kind === "empty") {
        writeFileSync(join(systemd, unit), "");
      } else {
        env.MASKED_BY_SYSTEMD = unit;
      }
      const refused = run("install.sh", [], env);
      expect(refused.status).not.toBe(0);
      expect(refused.output).toContain("masar-orders-expire: MASKED, refused");
      expect(refused.changes.join("\n")).not.toContain("masar-orders-expire");
      expect(refused.changes.join("\n")).toContain("masar-payments-reconcile.timer");
      expect(installed()).not.toContain("masar-orders-expire.service");

      const forced = run("install.sh", ["--force"], env);
      expect(forced.status, forced.output).toBe(0);
      expect(forced.changes).toContain(`systemctl unmask ${unit}`);
      expect(readFileSync(join(systemd, unit), "utf8")).toContain("OnCalendar");
    },
  );

  it("الإزالة تبقي الحجب", () => {
    run("install.sh");
    rmSync(join(systemd, "masar-orders-expire.timer"));
    symlinkSync("/dev/null", join(systemd, "masar-orders-expire.timer"));
    const result = run("install.sh", ["--uninstall"]);
    expect(result.status, result.output).toBe(0);
    expect(installed()).toEqual(["masar-orders-expire.timer"]);
  });

  it.each([
    ["ليس root", [], { FAKE_UID: "1000" }, "run as root"],
    ["إزالة بلا root", ["--uninstall"], { FAKE_UID: "1000" }, "run as root"],
    ["لا حاوية موقع", [], { NO_APP: "1" }, "absent or not running"],
    ["لا مشروع على الخادم", [], { MASAR_DIR: "/nonexistent" }, "not a Masar server"],
    ["صورة بلا المهمة", [], { MISSING_SCRIPT: "providers.ts" }, "deploy the new image first"],
    ["خيار مجهول", ["--now"], {}, "unknown argument"],
    ["إزالة مع --force", ["--uninstall", "--force"], {}, "takes only --dry-run"],
    ["الموقع ما زال يقلع (ترحيل)", [], { HEALTH: "starting" }, "not healthy yet"],
    ["الموقع معطوب", [], { HEALTH: "unhealthy" }, "not healthy yet"],
    ["docker ليس في مساره", [], { MASAR_DOCKER_BIN: "/nonexistent/docker" }, "is missing"],
  ])("يرفض: %s", (_label, args, env, message) => {
    const result = run("install.sh", args, env);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain(message);
    expect(result.changes).toEqual([]);
    expect(existsSync(join(systemd, "masar-payments-reconcile.timer"))).toBe(false);
  });
});

describe("حالة المهام المجدولة", () => {
  it("سليمة: خروج صفر", () => {
    const result = run("status.sh");
    expect(result.status, result.output).toBe(0);
    expect(result.changes).toEqual([]);
  });

  it("صورة بلا سجل مزوّدي المطابقة: تحذير وخروج 1 ولو نجحت الدورات", () => {
    const result = run("status.sh", [], { MISSING_SCRIPT: "providers.ts" });
    expect(result.status).toBe(1);
    expect(result.output).toContain("Tabby and Tamara attempts are NOT being reconciled");
    expect(result.changes).toEqual([]);
  });

  it("دورة فاشلة أو مؤقت مطلوب متوقف: خروج 1، والاختياري المتوقف لا يُعدّ", () => {
    const failed = run("status.sh", [], { FAILED: "masar-orders-expire.service" });
    expect(failed.status).toBe(1);
    expect(failed.output).toContain("journalctl -u masar-orders-expire.service");
    const stopped = run("status.sh", [], { INACTIVE: "masar-payments-reconcile.timer" });
    expect(stopped.status).toBe(1);
    expect(stopped.output).toContain("masar-payments-reconcile: NOT RUNNING");
    expect(run("status.sh", [], { INACTIVE: `${DIGITAL}.timer` }).status).toBe(0);
  });
});

describe("وحدات systemd", () => {
  it("مسار docker الذي يفحصه المثبّت هو المكتوب في الوحدات", () => {
    const installer = readFileSync(join(ROOT, "deploy/jobs/install.sh"), "utf8");
    expect(installer).toContain("MASAR_DOCKER_BIN:-/usr/bin/docker");
    run("install.sh");
    for (const name of [...AUTO, DIGITAL]) {
      const service = readFileSync(join(systemd, `${name}.service`), "utf8");
      expect(service).toContain("ExecStart=/usr/bin/docker compose ");
    }
  });

  it("كل خدمة oneshot بمهلة، وكل مؤقت له أمر في package.json", () => {
    for (const name of [...AUTO, DIGITAL]) {
      run("install.sh");
      const service = readFileSync(join(systemd, `${name}.service`), "utf8");
      expect(service).toContain("Type=oneshot");
      expect(service).toMatch(/TimeoutStartSec=\d+min/);
      const match = /exec -T app pnpm --filter @masar\/(\w+) (\S+)$/m.exec(service);
      const manifest = JSON.parse(
        readFileSync(join(ROOT, `packages/${match?.[1] ?? ""}/package.json`), "utf8"),
      ) as { scripts: Record<string, string> };
      expect(manifest.scripts).toHaveProperty([match?.[2] ?? ""]);
    }
  });
});
