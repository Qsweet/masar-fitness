import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { changes, DeployHarness, steps } from "./test-support/deploy-harness";

/**
 * حراس deploy/update.sh على الخادم الوهمي نفسه (deploy-update.test.ts): الفرع المتتبَّع، والتجربة الجافة،
 * وإكمال نشر وصل كله دفعة واحدة بالسكربت القديم.
 */
vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
let server: DeployHarness;

beforeEach(() => {
  server = new DeployHarness();
});
afterEach(() => {
  server.cleanup();
});

describe("كل شيء وصل دفعة واحدة بالسكربت القديم", () => {
  const COMPLETION = "build plan backup migrate plan keep switch up smoke schema previous".split(
    " ",
  );

  it("السابقة تعود للخدمة أولًا، ثم يكتمل النشر بنسخة ثم ترحيل ثم تبديل", () => {
    const next = server.commit();
    server.replacedWithoutMigrating(next);
    const result = server.update();
    expect(result.status, result.output).toBe(0);
    expect(steps(result.calls)).toEqual(["up", "smoke", ...COMPLETION]);
    expect([server.running(), server.databaseState(), server.tag("previous")]).toEqual([
      next,
      "current",
      server.first,
    ]);
  });

  it.each([[[]], [["--force"]]])(
    "بلا مستودع نسخ (%j): السابقة تخدم بلا بناء ولا ترحيل، والحالة تقول العلاج، و--force يُكمل",
    (args: string[]) => {
      const next = server.commit();
      server.replacedWithoutMigrating(next);
      server.configureBackup(false);
      const result = server.update(args);
      expect(result.status).toBe(1);
      expect(steps(result.calls)).toEqual(["up", "smoke"]);
      expect([server.running(), server.databaseState(), server.head()]).toEqual([
        server.first,
        "pending",
        next,
      ]);
      expect(server.mark("deploy-status")).toMatch(
        /^state=failed\n[^]*no backup repository[^]*is serving[^]*BRANCH=main \S+update\.sh --force/,
      );
      expect(changes(server.update().calls)).toEqual([]);
      expect(server.running()).toBe(server.first);
      server.configureBackup(true);
      const completed = server.update(["--force"]);
      expect(completed.status, completed.output).toBe(0);
      expect([server.running(), server.databaseState(), server.tag("previous")]).toEqual([
        next,
        "current",
        server.first,
      ]);
    },
  );

  it.each([{ FAIL_BUILD: "1" }, { FAIL_BACKUP: "1" }, { FAIL_MIGRATE: "1" }])(
    "فشل الإكمال (%j): السابقة تبقى في الخدمة",
    (fault: Record<string, string>) => {
      server.replacedWithoutMigrating(server.commit());
      const result = server.update([], fault);
      expect(result.status).toBe(1);
      expect(server.running()).toBe(server.first);
      expect(server.mark("deploy-status")).toMatch(/is serving.*update\.sh --force/);
    },
  );

  it("لا صورة سابقة ولا مستودع نسخ: الحالة تقول إن الموقع متوقف، ولا ترحيل", () => {
    server.replacedWithoutMigrating(server.commit(), false);
    server.configureBackup(false);
    const result = server.update();
    expect(result.status).toBe(1);
    expect(steps(result.calls)).toEqual([]);
    expect(server.mark("deploy-status")).toMatch(/no backup repository.*the site is DOWN/);
  });

  it("لا صورة سابقة والنسخ مهيَّأ: يكتمل النشر", () => {
    const next = server.commit();
    server.replacedWithoutMigrating(next, false);
    const result = server.update();
    expect(result.status, result.output).toBe(0);
    expect(server.running()).toBe(next);
  });

  it("--dry-run يقول ما سيفعله ولا يستبدل الحاوية", () => {
    const next = server.commit();
    server.replacedWithoutMigrating(next);
    const result = server.update(["--dry-run"]);
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain("would first restore");
    expect([steps(result.calls), server.running()]).toEqual([[], next]);
    expect(server.mark("deploy-status")).toBeUndefined();
  });

  it("حلقة إعادة تشغيل والمخطط مطابق: لا إعادة نشر، والقاعدة تُفحص مرة واحدة", () => {
    server.looping();
    const result = server.update();
    expect(result.status).toBe(1);
    expect(result.output).toContain("restart-looping on the deployed commit");
    expect(steps(result.calls)).toEqual([]);
    expect(result.calls.join("\n")).toContain("db-check.mjs plan");
    expect(changes(server.update().calls)).toEqual([]);
  });
});

describe("السكربت القديم لا يعود إلى القرص", () => {
  it("الجديدة معطوبة والسابقة أقدم من السكربتات المحصَّنة: الصورة تعود وHEAD يبقى", () => {
    server.cleanup();
    server = new DeployHarness({ oldScripts: true });
    const bad = server.commit();
    server.replacedWithoutMigrating(bad);
    const result = server.update([], { BAD_SMOKE: bad });
    expect(result.status).toBe(1);
    expect([server.running(), server.head(), server.hasHardenedScripts()]).toEqual([
      server.first,
      bad,
      true,
    ]);
    expect(server.mark("deploy-status")).toMatch(/^state=failed\n[^]*is serving[^]*predates/);
    expect(changes(server.update().calls)).toEqual([]);
    expect(server.running()).toBe(server.first);
    const fixed = server.commit();
    const next = server.update();
    expect(next.status, next.output).toBe(0);
    expect(server.running()).toBe(fixed);
  });

  it.each([[[]], [["--force"]], [["--dry-run"]]])(
    "رأس فرع بلا السكربتات المحصَّنة يُرفض (%j)",
    (args: string[]) => {
      server.commitOldScripts();
      const result = server.update(args);
      expect(result.status).toBe(1);
      expect(result.output).toContain("predates");
      expect(changes(result.calls)).toEqual([]);
      expect([server.running(), server.head(), server.hasHardenedScripts()]).toEqual([
        server.first,
        server.first,
        true,
      ]);
    },
  );
});

describe("الفرع المتتبَّع", () => {
  it("تشغيل يدوي بلا BRANCH: يقرأ فرع الخدمة، ويطبعه في الخطة والسجل والحالة", () => {
    server.commit();
    const env = { BRANCH: "", SERVICE_ENV: "BRANCH=main" };
    expect(server.update(["--dry-run"], env).output).toMatch(/would deploy .* from branch main/);
    const result = server.update([], env);
    expect(result.status, result.output).toBe(0);
    expect(result.output).toMatch(/deploying \S+ from branch main/);
    expect(server.mark("deploy-status")).toMatch(/^branch=main$/m);
  });

  it("فرع الخدمة يغلب الافتراضي: لا يُنشر main حين تتبع الخدمة فرعًا آخر", () => {
    server.commit();
    const result = server.update(["--force"], { BRANCH: "", SERVICE_ENV: "BRANCH=release-x" });
    expect(result.status).toBe(1);
    expect(changes(result.calls)).toEqual([]);
    expect([server.running(), server.head()]).toEqual([server.first, server.first]);
  });

  it.each(["", "BRANCH=--upload-pack=x"])("فرع لا يُعرف أو لا يصح (%j): رفض", (service) => {
    server.commit();
    const result = server.update(["--force"], { BRANCH: "", SERVICE_ENV: service });
    expect(result.status).toBe(1);
    expect(result.output).toContain("BRANCH=");
    expect(changes(result.calls)).toEqual([]);
    expect(server.running()).toBe(server.first);
    expect(server.mark("deploy-status")).toMatch(/state=refused\nstep=branch/);
  });

  it("إعادة bootstrap.sh على خادم قائم تبقى على فرع الخدمة", () => {
    const plan = (service: string) =>
      server.run("bootstrap.sh", ["--dry-run"], { BRANCH: "", SERVICE_ENV: service }).output;
    expect(plan("BRANCH=release-x")).toContain("masar-update.timer for release-x");
    expect(plan("")).toContain("masar-update.timer for main");
  });

  it("فشل git fetch يظهر في الحالة، ثم تعود النتيجة السابقة متى نجح الجلب", () => {
    server.commit();
    server.update();
    const before = server.mark("deploy-status");
    server.network(false);
    for (let cycle = 0; cycle < 2; cycle += 1) expect(server.update().status).toBe(1);
    expect(server.mark("deploy-status")).toMatch(/state=failed\nstep=fetch/);
    expect(server.mark("deploy-history")?.match(/step=fetch/g)).toHaveLength(1);
    expect(server.run("deploy-status.sh").status).toBe(1);
    server.network(true);
    expect(server.update().status).toBe(0);
    expect(server.mark("deploy-status")).toBe(before);
  });
});

describe("التجربة الجافة والحالة", () => {
  it.each([
    [
      "إصدار غريب",
      () => {
        server.promote("abc1234");
      },
      "Refusing to build",
    ],
    [
      "حلقة إعادة تشغيل",
      () => {
        server.looping();
      },
      "restart-looping",
    ],
    [
      "جلب فاشل",
      () => {
        server.network(false);
      },
      "git fetch",
    ],
  ])("--dry-run لا يكتب حالة ولا سجلًا: %s", (_name, arrange, message) => {
    if (message !== "restart-looping") server.commit();
    arrange();
    const result = server.update(["--dry-run"]);
    expect(result.status).toBe(1);
    expect(result.output).toContain(message);
    expect([server.mark("deploy-status"), server.mark("deploy-history")]).toEqual([
      undefined,
      undefined,
    ]);
  });

  it("--dry-run لا يغيّر شيئًا", () => {
    server.commit();
    const result = server.update(["--dry-run", "--force"]);
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain("would deploy");
    expect(changes(result.calls)).toEqual([]);
    expect([server.head(), server.mark("deploy-status")]).toEqual([server.first, undefined]);
  });

  it("deploy-status.sh: صفر بعد نشر سليم، و1 بعد تراجع، بلا أي تغيير", () => {
    server.commit();
    server.update();
    expect(server.run("deploy-status.sh").status).toBe(0);
    const bad = server.commit();
    server.update([], { BAD_HEALTH: bad });
    const result = server.run("deploy-status.sh");
    expect(result.status).toBe(1);
    expect(result.output).toContain("state=rolled_back");
    expect(changes(result.calls)).toEqual([]);
  });

  it("خيار مجهول يُرفض", () => {
    expect(server.update(["--now"]).status).toBe(2);
  });
});
