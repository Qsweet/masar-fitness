import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { changes, DeployHarness, steps } from "./test-support/deploy-harness";

/**
 * مسار النشر deploy/update.sh (docs/DEPLOYMENT.md «النشر الآلي والتراجع») على خادم وهمي: الترحيل قبل التبديل
 * (EA-019)، وصورة التراجع والحالة (EA-032)، والنسخة شرط للترحيل (EA-034). محاكاة، لا Docker حقيقي.
 */
// عمليات git وbash حقيقية: تطول على جهاز مزدحم
vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
let server: DeployHarness;

beforeEach(() => {
  server = new DeployHarness();
});
afterEach(() => {
  server.cleanup();
});

describe("ترتيب النشر", () => {
  it("بناء ثم نسخة ثم ترحيل، والحاوية تُبدَّل بعدها، وprevious بعد التحقق وحده", () => {
    const next = server.commit();
    server.database("pending");
    const result = server.update();
    expect(result.status, result.output).toBe(0);
    expect(steps(result.calls)).toEqual(
      "build plan backup migrate plan keep switch up smoke schema previous".split(" "),
    );
    expect([server.running(), server.head(), server.tag("previous")]).toEqual([
      next,
      next,
      server.first,
    ]);
    expect(server.mark("deploy-status")).toContain("state=success");
    expect(changes(server.update().calls)).toEqual([]);
  });

  it("بلا ترحيلات: لا نسخة ولا ترحيل", () => {
    server.commit();
    const result = server.update();
    expect(result.status, result.output).toBe(0);
    expect(steps(result.calls)).not.toContain("backup");
    expect(steps(result.calls)).not.toContain("migrate");
  });

  it("كل أمر Compose باسم المشروع، ولا تنظيف عام ولا حذف بالقوة", () => {
    server.commit();
    server.database("pending");
    const { calls } = server.update();
    for (const call of calls.filter((c) => c.includes(" compose "))) {
      expect(call).toContain("compose --project-name masar -f ");
    }
    expect(calls.join("\n")).not.toMatch(/prune|\brmi\b|\bdown\b|volume|image rm (-f|--force)/);
  });
});

describe("إعداد الوكيل قبل النشر (القرار 213)", () => {
  it("إعداد Caddy تالف: لا ترحيل ولا تبديل، ويُنشر بعد إصلاحه", () => {
    const next = server.commit();
    server.database("pending");
    const result = server.update([], { BAD_PROXY: "bad.example.caddy" });
    expect(result.status).toBe(1);
    expect(steps(result.calls)).toEqual(["build"]);
    expect([server.running(), server.head()]).toEqual([server.first, server.first]);
    expect(server.databaseState()).toBe("pending");
    expect(server.mark("deploy-status")).toContain("step=proxy");
    expect(server.mark("deploy-status")).toContain("bad.example.caddy");
    expect(server.update().status).toBe(0);
    expect(server.running()).toBe(next);
  });

  it("الترقية الأولى يشغّلها السكربت السابق بلا فحص، والتي تليها تفحص: لذلك نشرتان", () => {
    server.installUpdaterWithoutProxyCheck();
    const first = server.commit();
    const old = server.update([], { BAD_PROXY: "bad.example.caddy" });
    expect(old.status, old.output).toBe(0);
    expect(old.calls.join("\n")).not.toContain("caddy validate");
    server.commit();
    const second = server.update([], { BAD_PROXY: "bad.example.caddy" });
    expect(second.status).toBe(1);
    expect(steps(second.calls)).toEqual(["build"]);
    expect(server.running()).toBe(first);
  });
});

describe("الترحيل قبل التبديل (EA-019)", () => {
  it("فشل الترحيل: الموقع القديم يخدم، ولا تبديل، ولا إعادة آلية", () => {
    const next = server.commit();
    server.database("pending");
    const result = server.update([], { FAIL_MIGRATE: "1" });
    expect(result.status).toBe(1);
    expect(result.output).toContain("migrate resolve --rolled-back");
    expect(result.output).toMatch(/BRANCH=main \S+\/deploy\/update\.sh --force/);
    expect(steps(result.calls)).not.toContain("up");
    expect([server.running(), server.tag("latest"), server.head()]).toEqual([
      server.first,
      server.first,
      server.first,
    ]);
    expect(server.tag("candidate")).toBe(next);
    expect(server.mark("deploy-status")).toMatch(/state=failed\nstep=migrate/);
    const again = server.update();
    expect(again.status).toBe(1);
    expect(changes(again.calls)).toEqual([]);
    expect(server.mark("deploy-status")).toMatch(/step=migrate/);
  });

  it("سجل ترحيل فاشل سابق: يتوقف قبل النسخة والترحيل", () => {
    server.commit();
    server.database("failed");
    const result = server.update();
    expect(result.status).toBe(1);
    expect(steps(result.calls)).toEqual(["build", "plan"]);
    expect(server.running()).toBe(server.first);
  });
});

describe("لا ترحيل بلا نسخة (EA-034)", () => {
  it("بلا مستودع نسخ: رفض، ثم انتظار بلا بناء، ثم نشر متى كُتب الإعداد", () => {
    const next = server.commit();
    server.database("pending");
    server.configureBackup(false);
    const refused = server.update();
    expect(refused.status).toBe(1);
    expect(refused.output).toContain("no backup repository is configured");
    expect(steps(refused.calls)).not.toContain("migrate");
    expect(server.databaseState()).toBe("pending");
    const waiting = server.update();
    expect(waiting.status).toBe(1);
    expect(changes(waiting.calls)).toEqual([]);
    server.configureBackup(true);
    expect(server.update().status).toBe(0);
    expect(server.running()).toBe(next);
  });

  it("فشل النسخة: لا ترحيل، وثلاث محاولات ثم يتوقف", () => {
    server.commit();
    server.database("pending");
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const result = server.update([], { FAIL_BACKUP: "1" });
      expect(result.status).toBe(1);
      expect(result.output).toContain(`attempt ${String(attempt)} of 3`);
      expect(steps(result.calls)).toEqual(["build", "plan", "backup"]);
    }
    expect(changes(server.update().calls)).toEqual([]);
    expect([server.running(), server.databaseState()]).toEqual([server.first, "pending"]);
  });

  it("خيار أول تثبيت لا يتجاوز النسخة على قاعدة فيها جداول", () => {
    server.commit();
    server.database("pending");
    server.configureBackup(false);
    const result = server.update(["--force", "--first-install-without-backup"]);
    expect(result.status).toBe(1);
    expect(steps(result.calls)).not.toContain("migrate");
  });

  it("قاعدة فارغة: تُرفض بلا الخيار، وتُنشأ به في أول تثبيت", () => {
    server.noContainer();
    server.database("empty");
    server.configureBackup(false);
    const refused = server.update(["--force"]);
    expect(refused.status).toBe(1);
    expect(refused.output).toContain("the database is EMPTY");
    const installed = server.update(["--force", "--first-install-without-backup"]);
    expect(installed.status, installed.output).toBe(0);
    expect(steps(installed.calls)).toEqual([
      "build",
      "plan",
      "migrate",
      "plan",
      "switch",
      "up",
      "smoke",
      "schema",
    ]);
    expect(server.running()).toBe(server.first);
  });
});

describe("صورة التراجع والفشل الظاهر (EA-032)", () => {
  it.each(["BAD_HEALTH", "BAD_SMOKE"])(
    "إصدار معطوب (%s): يعود ما كان يعمل، وprevious لا تتحرك إلا بنشر سليم",
    (fault) => {
      const good = server.commit();
      server.update();
      const bad = server.commit();
      const result = server.update([], { [fault]: bad });
      expect(result.status).toBe(1);
      expect([server.running(), server.head(), server.tag("previous")]).toEqual([
        good,
        good,
        server.first,
      ]);
      expect(server.mark("deploy-status")).toContain("state=rolled_back");
      expect(server.mark("deploy-history")).toContain("rolled_back step=switch");
      const again = server.update();
      expect(again.status).toBe(1);
      expect(changes(again.calls)).toEqual([]);
      const fixed = server.commit();
      expect(server.update().status).toBe(0);
      expect([server.running(), server.tag("previous")]).toEqual([fixed, good]);
    },
  );

  it("فشل التراجع أيضًا: خروج 1 وحالة ظاهرة، والمعطوبة لا تصير previous", () => {
    const bad = server.commit();
    const result = server.update([], { BAD_HEALTH: `${bad} ${server.first}` });
    expect(result.status).toBe(1);
    expect(result.output).toContain("also failed");
    expect(server.mark("deploy-status")).toMatch(/state=failed\nstep=switch/);
    expect(server.tag("previous")).toBeUndefined();
    expect(changes(server.update().calls)).toEqual([]);
  });

  it("حاوية معطوبة صحّت لاحقًا لا تُحفظ صورةَ تراجع", () => {
    const bad = server.commit();
    server.noContainer();
    expect(server.update([], { BAD_SMOKE: bad }).status).toBe(1);
    expect(server.running()).toBe(bad);
    server.commit();
    const result = server.update();
    expect(result.status, result.output).toBe(0);
    expect(server.tag("previous")).toBeUndefined();
  });

  it("إعادة نشر الصورة نفسها لا تضيّع صورة التراجع", () => {
    server.commit();
    server.update();
    expect(server.update(["--force"]).status).toBe(0);
    expect(server.tag("previous")).toBe(server.first);
  });

  it("فشل البناء: ثلاث محاولات ثم يتوقف، والحاوية وlatest كما هما", () => {
    server.commit();
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      expect(server.update([], { FAIL_BUILD: "1" }).status).toBe(1);
      expect([server.running(), server.head()]).toEqual([server.first, server.first]);
    }
    expect(changes(server.update().calls)).toEqual([]);
    expect(server.update(["--force"]).status).toBe(0);
  });

  it("صورة قديمة تحت وسم candidate لا تُرحّل ولا تُشغَّل", () => {
    server.commit();
    const result = server.update([], { STALE_CANDIDATE: server.first });
    expect(result.status).toBe(1);
    expect(result.output).toContain("was not built from");
    expect(steps(result.calls)).toEqual(["build"]);
    expect(changes(server.update().calls)).toEqual([]);
  });

  it("انقطاع قبل التبديل لا يُحسب نشرًا: الدورة التالية تنشر", () => {
    const next = server.commit();
    expect(server.update([], { KILL_AT: "build" }).status).toBeNull();
    expect([server.head(), server.running()]).toEqual([next, server.first]);
    const result = server.update();
    expect(result.status, result.output).toBe(0);
    expect([server.running(), server.tag("previous")]).toEqual([next, server.first]);
  });

  it("انقطاع بعد التبديل: يُتحقق من الجديدة، وإن كانت معطوبة يُتراجع", () => {
    const next = server.commit();
    server.update([], { KILL_AT: "up" });
    expect(server.running()).toBe(next);
    const result = server.update([], { BAD_SMOKE: next });
    expect(result.status).toBe(1);
    expect(server.running()).toBe(server.first);
    expect(server.mark("deploy-in-progress")).toBeUndefined();
  });

  it("إصدار نُشر بالصورة وليس في الفرع لا يُستبدل آليًّا", () => {
    server.commit();
    server.promote("abc1234");
    const result = server.update();
    expect(result.status).toBe(1);
    expect(result.output).toContain("Refusing to build or start anything");
    expect(changes(result.calls)).toEqual([]);
  });
});
