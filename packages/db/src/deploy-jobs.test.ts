import { existsSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  installed,
  removeSandbox,
  resetSandbox,
  ROOT,
  run,
  systemd,
} from "./test-support/jobs-sandbox";

const AUTO = [
  "masar-payments-reconcile",
  "masar-orders-expire",
  "masar-tracking-dispatch",
  "masar-tracking-purge",
  "masar-order-receipts",
  "masar-installments",
  "masar-digital-delivery",
  "masar-crm-dispatch",
  "masar-leads-purge",
];
/** على الخادم نفسه لا داخل الصورة، وبعد المهام في القائمة. */
const HEARTBEAT = "masar-jobs-heartbeat";
const TIMERS = [...AUTO, HEARTBEAT];
const MEMBERSHIPS = "masar-memberships-activate";
const OPTIONAL = [MEMBERSHIPS];
const UNIT_FILES = [...TIMERS, ...OPTIONAL].flatMap((n) => [`${n}.service`, `${n}.timer`]).sort();
const FOREIGN = ["masar-backup.timer", "masar-update.service", "other-app.timer"];

beforeEach(resetSandbox);
afterAll(removeSandbox);

describe("مثبّت المهام المجدولة", () => {
  it("يثبّت الوحدات ويفعّل المؤقتات ومنها الإيصالات والتسليم الرقمي عدا الاختيارية، وتكراره يعطي النتيجة نفسها", () => {
    const first = run("install.sh");
    expect(first.status, first.output).toBe(0);
    expect(installed()).toEqual(UNIT_FILES);
    expect(first.changes).toEqual([
      "systemctl daemon-reload",
      `systemctl enable --now ${TIMERS.map((n) => `${n}.timer`).join(" ")}`,
    ]);
    const second = run("install.sh");
    expect(second.status, second.output).toBe(0);
    expect(installed()).toEqual(UNIT_FILES);
    expect(second.changes).toEqual(first.changes);
    expect(second.calls.join("\n")).not.toMatch(/docker (compose|restart|stop|start|run)/);
  });

  it("تفعيل العضوية المجدولة يُفعَّل بطلبه الصريح فقط", () => {
    const plain = run("install.sh");
    expect(plain.output).toContain(
      `${MEMBERSHIPS}.timer is copied but NOT enabled (use --with-membership-activation)`,
    );
    expect(plain.changes.join("\n")).not.toContain(MEMBERSHIPS);
    const result = run("install.sh", ["--with-membership-activation"]);
    expect(result.status, result.output).toBe(0);
    expect(result.changes.at(-1)).toContain(` ${MEMBERSHIPS}.timer`);
  });

  it.each(OPTIONAL)("إعادة التثبيت بلا الخيار تقول إن %s ما زال يعمل ولا توقفه", (name) => {
    const result = run("install.sh", [], { ALREADY_ON: `${name}.timer` });
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain(`${name}.timer is STILL RUNNING`);
    expect(result.output).toContain(`systemctl disable --now ${name}.timer`);
    expect(result.output).not.toContain(`${name}.timer is copied but NOT enabled`);
    expect(result.changes.join("\n")).not.toContain(name);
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
    ["صورة بلا مرسِل الإيصالات", [], { MISSING_SCRIPT: "order-receipts" }, "deploy the new image"],
    ["خيار مجهول", ["--now"], {}, "unknown argument"],
    ["خيار اختياري بلا مهمة", ["--with-digital-delivery"], {}, "unknown argument"],
    ["إزالة مع --force", ["--uninstall", "--force"], {}, "takes only --dry-run"],
    ["إزالة مع خيار", ["--uninstall", "--with-membership-activation"], {}, "takes only --dry-run"],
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
  it("سليمة: خروج صفر، والعالق لا يُعدّ ومؤقته يعمل لأن الدورة التالية تكتبه", () => {
    const result = run("status.sh", [], { DUE: "3" });
    expect(result.status, result.output).toBe(0);
    expect(result.calls.join("\n")).not.toContain("--count-due");
    expect(result.changes).toEqual([]);
  });

  it("صورة بلا سجل مزوّدي المطابقة: تحذير وخروج 1 ولو نجحت الدورات", () => {
    const result = run("status.sh", [], { MISSING_SCRIPT: "providers.ts" });
    expect(result.status).toBe(1);
    expect(result.output).toContain("Tabby and Tamara attempts are NOT being reconciled");
    expect(result.changes).toEqual([]);
  });

  it("صورة أقدم بلا مرسِل الإيصالات: pnpm يخرج بصفر، فالحالة تقول إن المهمة لا تعمل", () => {
    const result = run("status.sh", [], { MISSING_SCRIPT: "dispatch-order-receipts" });
    expect(result.status).toBe(1);
    expect(result.output).toContain("has no /app/apps/web/scripts/dispatch-order-receipts.ts");
    expect(result.output.match(/NOT DOING ANYTHING/g)).toHaveLength(1);
  });

  it("دورة فاشلة أو مؤقت متوقف: خروج 1", () => {
    const failed = run("status.sh", [], { FAILED: "masar-orders-expire.service" });
    expect(failed.status).toBe(1);
    expect(failed.output).toContain("journalctl -u masar-orders-expire.service");
    const stopped = run("status.sh", [], { INACTIVE: "masar-payments-reconcile.timer" });
    expect(stopped.status).toBe(1);
    expect(stopped.output).toContain("masar-payments-reconcile: NOT RUNNING");
    const receipts = run("status.sh", [], { INACTIVE: "masar-order-receipts.timer" });
    expect(receipts.status).toBe(1);
    for (const name of OPTIONAL) {
      expect(run("status.sh", [], { INACTIVE: `${name}.timer` }).status).toBe(0);
    }
  });
});

describe("تجديدات عالقة ومؤقت التفعيل غير مفعّل", () => {
  const off = { INACTIVE: `${MEMBERSHIPS}.timer` };

  it.each([
    ["عالق", { DUE: "3" }, "WARNING: 3 paid renewal(s) are due but NOT activated"],
    ["تعذّر العدّ", { DUE: "" }, "WARNING: cannot count due renewals"],
    ["صورة بلا الأمر", { MISSING_SCRIPT: "--count-due" }, "WARNING: cannot count due renewals"],
  ])("%s: تحذير مميز وخروج 1 بلا أي تغيير", (_label, env, message) => {
    const result = run("status.sh", [], { ...off, ...env });
    expect(result.status).toBe(1);
    expect(result.output).toContain(message);
    expect(result.changes).toEqual([]);
  });
});

describe("وحدات systemd", () => {
  it("مسار docker الذي يفحصه المثبّت هو المكتوب في الوحدات", () => {
    const installer = readFileSync(join(ROOT, "deploy/jobs/install.sh"), "utf8");
    expect(installer).toContain("MASAR_DOCKER_BIN:-/usr/bin/docker");
    run("install.sh");
    for (const name of [...AUTO, ...OPTIONAL]) {
      const service = readFileSync(join(systemd, `${name}.service`), "utf8");
      expect(service).toContain("ExecStart=/usr/bin/docker compose ");
    }
  });

  it("كل خدمة oneshot بمهلة، وكل مؤقت له أمر في package.json", () => {
    run("install.sh");
    for (const name of [...AUTO, ...OPTIONAL]) {
      const service = readFileSync(join(systemd, `${name}.service`), "utf8");
      expect(service).toContain("Type=oneshot");
      expect(service).toMatch(/TimeoutStartSec=\d+min/);
      const match = /exec -T app pnpm --filter @masar\/(\w+) (\S+)$/m.exec(service);
      const manifest = JSON.parse(
        readFileSync(
          join(ROOT, match?.[1] === "web" ? "apps" : "packages", match?.[1] ?? "", "package.json"),
          "utf8",
        ),
      ) as { scripts: Record<string, string> };
      expect(manifest.scripts).toHaveProperty([match?.[2] ?? ""]);
    }
  });
});
