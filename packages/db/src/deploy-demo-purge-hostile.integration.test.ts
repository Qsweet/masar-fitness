import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "./index";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import {
  addPreviewOrder,
  addSeedMemberOrder,
  buildDemoWorld,
  cleanDemoWorld,
  databaseDigest,
  purgeArguments,
  runTool,
  type DemoWorld,
} from "./test-support/demo-purge-fixtures";
import { startTool } from "./test-support/demo-purge-money-fixtures";

/**
 * deploy/demo-purge.mjs في ظروف معادية (سيناريوهات المراجعة العدائية): أعلام مكتوبة خطأ، اتصال يُقطع في
 * منتصف الحذف، موقع يكتب أثناء التنظيف، معاملة للموقع تمسك صف طلب، ومحفّز وُجد معطّلًا.
 */
const USAGE = 2;
const REFUSED = 20;
const FAILED = 1;
const POLL_MS = 50;
const POLL_LIMIT = 200;
const SLOW_TEST_TIMEOUT_MS = 60_000;
const ROLL_BACK = "roll back the competing transaction";

let db: Db;
let world: DemoWorld;

const sql = (text: string) => db.$executeRawUnsafe(text);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const disabledTriggers = () =>
  db
    .$queryRawUnsafe<
      { n: number }[]
    >("SELECT count(*)::int AS n FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'O'")
    .then((rows) => rows[0]?.n);

/** حذف الطلبات ينام ثواني داخل معاملة الأداة: نافذة يتدخل فيها الاختبار. */
async function slowOrderDelete(seconds: number): Promise<void> {
  await sql(`CREATE FUNCTION demo_purge_test_slow() RETURNS trigger LANGUAGE plpgsql
    AS 'BEGIN PERFORM pg_sleep(${String(seconds)}); RETURN NULL; END'`);
  await sql(`CREATE TRIGGER demo_purge_test_slow BEFORE DELETE ON orders
    FOR EACH STATEMENT EXECUTE FUNCTION demo_purge_test_slow()`);
}

async function dropSlowOrderDelete(): Promise<void> {
  await sql("DROP TRIGGER IF EXISTS demo_purge_test_slow ON orders");
  await sql("DROP FUNCTION IF EXISTS demo_purge_test_slow()");
}

/** معرّف جلسة الأداة حين تصل إلى حذف الطلبات. */
async function purgeBackend(): Promise<number> {
  for (let tries = 0; tries < POLL_LIMIT; tries += 1) {
    const found = await db.$queryRawUnsafe<{ pid: number }[]>(
      "SELECT pid FROM pg_stat_activity WHERE query LIKE 'DELETE FROM orders%' AND state = 'active'",
    );
    if (found[0] !== undefined) return found[0].pid;
    await sleep(POLL_MS);
  }
  throw new Error("الأداة لم تصل إلى حذف الطلبات");
}

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

beforeEach(async () => {
  world = await buildDemoWorld(db);
  await addPreviewOrder(db, world);
  await addSeedMemberOrder(db, world);
});

afterAll(async () => {
  await dropSlowOrderDelete();
  await sql("ALTER TABLE orders ENABLE TRIGGER orders_forbid_delete");
  await sql("DELETE FROM rate_limit_counters WHERE scope = 'demo_purge_test'");
  await cleanDemoWorld(db, world);
  await db.$disconnect();
});

describe("سطر الأمر", () => {
  it("علم بقيمة غير yes خطأ استعمال، ولا يُحسب «لا»: --dry-run=true لا ينفّذ الحذف", async () => {
    const good = purgeArguments();
    const before = await databaseDigest(db);
    const real = good.filter((arg) => !arg.startsWith("--dry-run"));
    for (const flag of ["dry-run", "backup-verified", "suspend-delete-guards"]) {
      const others = real.filter((arg) => arg !== `--${flag}`);
      for (const value of ["true", "no", "1", "false", "YES", ""]) {
        const run = runTool([...others, `--${flag}=${value}`]);
        expect([flag, value, run.code]).toEqual([flag, value, USAGE]);
        expect(run.output).toContain("USAGE, nothing changed");
      }
    }
    expect(runTool([...real, "--dry-run=yes"]).output).toContain("DRY RUN, rolled back");
    expect(await databaseDigest(db)).toBe(before);
    expect(await db.order.count()).toBe(2);
  });

  it("وسيط مجهول أو مكرر أو ناقص، ووضع مجهول، وحدّ زمني بلا Z: خطأ استعمال بلا تغيير", async () => {
    const good = purgeArguments();
    const before = await databaseDigest(db);
    const withCutoff = (cutoff: string) =>
      good.map((arg) => (arg.startsWith("--cutoff=") ? `--cutoff=${cutoff}` : arg));
    const cases = [
      withCutoff("2026-12-25T05:02:27"),
      withCutoff("2026-12-25T05:02:27+03:00"),
      [...good, "--expect-orders=2"],
      [...good, "x"],
      good.filter((arg) => !arg.startsWith("--expect-customers")),
      good.map((arg) => (arg.startsWith("--expect-wallet") ? "--expect-wallet-zeroing=0" : arg)),
      ["purge", "--bogus"],
      ["purge"],
      ["delete"],
      ["inventory", "--x"],
      ["rename", "--expect-products=1", "--dry-run=true"],
    ];
    for (const args of cases) {
      const run = runTool(args);
      expect([args.join(" "), run.code]).toEqual([args.join(" "), USAGE]);
      expect(run.output.trim().split("\n")).toHaveLength(1);
    }
    expect(await databaseDigest(db)).toBe(before);
  });
});

describe("انقطاع وتزامن", () => {
  it(
    "قطع اتصال الأداة في منتصف الحذف: سطر FAILED واحد، تراجع كامل، ولا محفّز معطّل",
    async () => {
      const args = purgeArguments();
      await slowOrderDelete(20);
      try {
        const before = await databaseDigest(db);
        const run = startTool(args);
        const pid = await purgeBackend();
        await db.$queryRawUnsafe(`SELECT pg_terminate_backend(${String(pid)})`);
        const result = await run;
        expect(result.code).toBe(FAILED);
        const lines = result.output.trim().split("\n");
        expect(lines.filter((line) => line.startsWith("demo-purge: FAILED"))).toHaveLength(1);
        expect(result.output).not.toMatch(/^\s+at /m);
        expect(result.output).not.toContain("COMMITTED");
        expect(await disabledTriggers()).toBe(0);
        expect(await databaseDigest(db)).toBe(before);
      } finally {
        await dropSlowOrderDelete();
      }
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  it(
    "الموقع يكتب عدّادًا وسطر تدقيق أثناء التنظيف: الزيادة مقبولة والتنظيف يُعتمد",
    async () => {
      const args = purgeArguments();
      await slowOrderDelete(2);
      try {
        const run = startTool(args);
        await purgeBackend();
        await sql(`INSERT INTO rate_limit_counters (scope, subject_hash, hits, window_ends_at)
          VALUES ('demo_purge_test', repeat('a', 64), 1, now() + interval '1 hour')`);
        await sql(`INSERT INTO audit_logs (id, club_id, entity_type, entity_id, action, actor, data,
            created_at)
          VALUES (gen_random_uuid(), '${world.clubId}', 'club', '${world.clubId}', 'test_event',
            'system', '{}', now())`);
        const result = await run;
        expect(result.output).toContain("COMMITTED");
        expect(result.code).toBe(0);
        expect(await db.order.count()).toBe(0);
        expect(await disabledTriggers()).toBe(0);
      } finally {
        await dropSlowOrderDelete();
        await sql("DELETE FROM rate_limit_counters WHERE scope = 'demo_purge_test'");
      }
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  it(
    "معاملة للموقع تمسك صف طلب: الأداة تنسحب بسطر BUSY، ومعاملة الموقع تكتب وتُعتمد",
    async () => {
      const args = purgeArguments();
      const before = await databaseDigest(db);
      const other = createDb(testDatabaseUrl());
      let survived = false;
      try {
        await other.$transaction(
          async (tx) => {
            await tx.$executeRawUnsafe("SELECT id FROM orders FOR UPDATE");
            const run = runTool(args);
            expect(run.output).toContain("BUSY, nothing changed");
            expect(run.output.trim().split("\n")).toHaveLength(1);
            expect(run.code).toBe(FAILED);
            // لو بقي قفل للأداة لانتظرت هذه الكتابة أو أُلغيت بتشابك
            await tx.$executeRawUnsafe("UPDATE orders SET status = status");
            survived = true;
            throw new Error(ROLL_BACK);
          },
          { timeout: SLOW_TEST_TIMEOUT_MS },
        );
      } catch (error) {
        if (!(error instanceof Error) || error.message !== ROLL_BACK) throw error;
      } finally {
        await other.$disconnect();
      }
      expect(survived).toBe(true);
      expect(await databaseDigest(db)).toBe(before);
    },
    SLOW_TEST_TIMEOUT_MS,
  );
});

describe("محفّز وُجد معطّلًا", () => {
  it("الجرد يطبعه ولا يوصي بتنظيف، والتنظيف يرفض", async () => {
    const args = purgeArguments();
    await sql("ALTER TABLE orders DISABLE TRIGGER orders_forbid_delete");
    try {
      const before = await databaseDigest(db);
      const inventory = runTool(["inventory"]);
      expect(inventory.output).toContain("triggers not enabled: 1");
      expect(inventory.output).toContain("orders.orders_forbid_delete=D");
      expect(inventory.output).toContain("DO NOT PURGE: 1 trigger(s) are not enabled");
      expect(inventory.output).not.toContain("purge arguments:");
      expect(inventory.code).toBe(REFUSED);
      const run = runTool(args);
      expect(run.output).toContain("triggers are not enabled: orders.orders_forbid_delete=D");
      expect(run.code).toBe(REFUSED);
      expect(await databaseDigest(db)).toBe(before);
    } finally {
      await sql("ALTER TABLE orders ENABLE TRIGGER orders_forbid_delete");
    }
  });
});
