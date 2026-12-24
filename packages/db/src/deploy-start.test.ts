import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

/**
 * إقلاع الحاوية (deploy/start.sh): يتحقق من المخطط ولا يرحّل إلا قاعدة فارغة (EA-019)، والبذرة التجريبية بعد
 * إذن db-check وحده (EA-035)، وفشل استيراد المقالات لا يمنع الإقلاع (القرار 129). وتجهيز الخادم
 * (deploy/bootstrap.sh) لا يفعّل البذرة. `pnpm` و`node` مزيفان في PATH، بلا قاعدة ولا خادم.
 */
const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "masar-start-"));
const log = join(dir, "calls.log");
const MIGRATE = "pnpm --filter @masar/db migrate:deploy";
const IMPORT = "pnpm --filter @masar/db blog:import";
const SEED = "pnpm --filter @masar/db seed:demo";
const SERVE = expect.stringContaining("next start") as unknown as string;
const BOOT = "node deploy/db-check.mjs boot";
const ASK = "node deploy/db-check.mjs seed";

function stub(name: string, body: string): void {
  writeFileSync(join(dir, name), `#!/bin/sh\necho "${name} $*" >> "${log}"\n${body}\nexit 0\n`);
  chmodSync(join(dir, name), 0o755);
}

function boot(options: { failing?: string; schema?: number; seed?: number; demo?: string } = {}) {
  stub("pnpm", `case "$*" in *${options.failing ?? "nothing-fails"}*) exit 1 ;; esac`);
  stub(
    "node",
    `case "$*" in *boot) exit ${String(options.schema ?? 0)} ;; *seed) exit ${String(options.seed ?? 0)} ;; esac`,
  );
  writeFileSync(log, "");
  const run = spawnSync("/bin/sh", ["deploy/start.sh"], {
    cwd: ROOT,
    env: { PATH: `${dir}:${process.env.PATH ?? ""}`, SEED_DEMO_DATA: options.demo ?? "" },
    encoding: "utf8",
  });
  return { status: run.status, calls: readFileSync(log, "utf8").trim().split("\n") };
}

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("إقلاع الحاوية", () => {
  it("مخطط مطابق: يقلع بلا ترحيل، وفشل استيراد المقالات لا يمنعه", () => {
    const { status, calls } = boot({ failing: "blog:import" });
    expect(status).toBe(0);
    expect(calls).toEqual([BOOT, IMPORT, SERVE]);
  });

  it.each([10, 11, 12, 1])("مخطط لا يطابق (رمز %i): يتوقف ولا يرحّل", (schema) => {
    const { status, calls } = boot({ schema });
    expect(status).toBe(schema);
    expect(calls).toEqual([BOOT]);
  });

  it("قاعدة فارغة: تُنشأ ثم يقلع، وفشل إنشائها يمنعه", () => {
    expect(boot({ schema: 13 }).calls).toEqual([BOOT, MIGRATE, IMPORT, SERVE]);
    const failed = boot({ schema: 13, failing: "migrate:deploy" });
    expect(failed.status).not.toBe(0);
    expect(failed.calls).toEqual([BOOT, MIGRATE]);
  });

  it("البذرة التجريبية: بطلب صريح وبعد إذن الفحص، والرفض لا يمنع الموقع", () => {
    expect(boot().calls).not.toContain(ASK);
    expect(boot({ demo: "yes" }).calls).toEqual([BOOT, IMPORT, ASK, SEED, `${SEED}-member`, SERVE]);
    const refused = boot({ demo: "yes", seed: 20 });
    expect(refused.status).toBe(0);
    expect(refused.calls).toEqual([BOOT, IMPORT, ASK, SERVE]);
  });
});

describe("تجهيز الخادم", () => {
  const source = readFileSync(join(ROOT, "deploy/bootstrap.sh"), "utf8");
  const written = /<<ENV\n([\s\S]*?)\nENV\n/.exec(source)?.[1] ?? "";

  it("ملف الإعداد الذي يكتبه بلا بذرة ولا فهرسة ولا دفع", () => {
    expect(written).toContain("SITE_INDEXABLE=false");
    expect(written).not.toMatch(/SEED|PREVIEW|PAYMENTS|CHECKOUT/);
  });

  it("سكربت نشر قديم على القرص: يتوقف قبل كتابة الإعداد وتشغيله", () => {
    const commands = "apt-get systemctl ssh-keygen ssh-keyscan git curl install docker openssl";
    for (const name of commands.split(" ")) stub(name, "");
    const server = join(dir, "server");
    for (const path of ["masar/.git", "masar/deploy", "root/.ssh"]) {
      mkdirSync(join(server, path), { recursive: true });
    }
    writeFileSync(join(server, "masar/deploy/update.sh"), `#!/bin/sh\necho OLD >> "${log}"\n`);
    writeFileSync(log, "");
    const script = source
      .replaceAll("/opt/masar", join(server, "masar"))
      .replaceAll("/root", join(server, "root"))
      .replaceAll("/etc/systemd", join(server, "systemd"));
    const run = spawnSync("/bin/bash", ["-c", script], {
      env: { PATH: `${dir}:${process.env.PATH ?? ""}` },
      encoding: "utf8",
    });
    expect(run.status, run.stdout + run.stderr).toBe(1);
    expect(run.stderr).toContain("predates");
    expect(readFileSync(log, "utf8")).not.toContain("OLD");
    expect(existsSync(join(server, "masar/deploy/.env"))).toBe(false);
  });

  it("--dry-run لا يشغّل أي أمر يغيّر الخادم", () => {
    for (const name of ["apt-get", "systemctl", "ssh-keygen", "git", "curl", "install", "docker"]) {
      stub(name, "");
    }
    writeFileSync(log, "");
    const run = spawnSync("/bin/bash", ["deploy/bootstrap.sh", "--dry-run"], {
      cwd: ROOT,
      env: { PATH: `${dir}:${process.env.PATH ?? ""}` },
      encoding: "utf8",
    });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain("nothing was changed");
    expect(readFileSync(log, "utf8").trim().split("\n")).toEqual([
      "systemctl show masar-update.service -p Environment",
      "docker compose version",
    ]);
  });
});
