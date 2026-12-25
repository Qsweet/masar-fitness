import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { plainDate } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, markOrderPaid, recordManualPayment, type Db } from "./index";
import { TEST_NOW } from "./test-support/commerce-constants";
import { testDatabaseUrl, unwrap } from "./test-support/commerce-orders";
import {
  ACKNOWLEDGEMENTS,
  addPreviewOrder,
  addSeedMemberOrder,
  addUnprovenPaidOrder,
  buildDemoWorld,
  cleanDemoWorld,
  databaseDigest,
  newPlanOrder,
  PLAN_PRICE,
  purgeArguments,
  runTool,
  type DemoWorld,
} from "./test-support/demo-purge-fixtures";
import { NO_OTHER_WORK } from "./test-support/demo-purge-money-fixtures";
import { insertRawAttempt } from "./test-support/payments-fixtures";

/**
 * deploy/demo-purge.mjs يرفض (20) أو يتراجع (1) ولا يغيّر صفًا: طلب يبدو حقيقيًا، عدد أو حدّ لا يطابق،
 * صف أحدث من الحدّ، نسخة احتياطية غير مُقرّة أو قديمة، مخطط لا تعرفه الأداة، وفشل في منتصف الحذف.
 */
const REFUSED = 20;
const USAGE = 2;
const FAILED = 1;
const HOUR_MS = 3_600_000;
const STALE_HOURS = 7;

let db: Db;
let world: DemoWorld;
const status = mkdtempSync(join(tmpdir(), "masar-backup-status-"));

const sql = (text: string) => db.$executeRawUnsafe(text);

/** يتوقع الرمز والرسالة، وأن بصمة القاعدة كلها كما كانت قبل التشغيل. */
async function expectUntouched(args: string[], code: number, message: string, env = {}) {
  const before = await databaseDigest(db);
  const run = runTool(args, env);
  expect(run.output).toContain(message);
  expect(run.code).toBe(code);
  expect(await databaseDigest(db)).toBe(before);
}

const SNAPSHOT = "a1b2c3d4".repeat(8);

/** سجل النسخة كما يكتبه backup.sh، ومعه سجل تجربة الاسترجاع كما يكتبه restore.sh (أو بلا سجل تجربة). */
function backupRecord(hoursAgo: number, ok = true, drilled: string | null = SNAPSHOT) {
  const finishedAt = new Date(Date.now() - hoursAgo * HOUR_MS).toISOString();
  const backup = { format: 1, kind: "backup", ok, finishedAt, snapshot: SNAPSHOT };
  writeFileSync(join(status, "last-success.json"), JSON.stringify(backup));
  const drill = { format: 1, kind: "drill", ok: true, finishedAt, snapshot: drilled };
  const proof = { ...drill, mode: "scratch", tables: 61, rows: 400, mediaFiles: 0 };
  if (drilled === null) rmSync(join(status, "last-drill.json"), { force: true });
  else writeFileSync(join(status, "last-drill.json"), JSON.stringify(proof));
  return { BACKUP_STATUS_DIR: status };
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
  await sql("DROP TRIGGER IF EXISTS demo_purge_test_fail ON orders");
  await sql("DROP TRIGGER IF EXISTS demo_purge_test_skip ON order_items");
  await sql("DROP FUNCTION IF EXISTS demo_purge_test_skip()");
  await sql("DROP TABLE IF EXISTS demo_purge_test_referrer");
  await cleanDemoWorld(db, world);
  await db.$disconnect();
  rmSync(status, { recursive: true, force: true });
});

describe("طلب يبدو حقيقيًا يمنع التنظيف كله", () => {
  it("مدفوع عند مزوّد بلا محاولة في بيئة الاختبار", async () => {
    await addUnprovenPaidOrder(db, world);
    const inventory = runTool(["inventory"]);
    expect(inventory.code).toBe(REFUSED);
    expect(inventory.output).toContain("DO NOT PURGE: 1 order(s) cannot be proven demo");
    expect(inventory.output).not.toContain("purge arguments:");
    const cutoff = `--cutoff=${new Date().toISOString()}`;
    const args = ["purge", "--expect-orders=3", ...NO_OTHER_WORK, cutoff];
    await expectUntouched([...args, ...ACKNOWLEDGEMENTS], REFUSED, "orders not provably demo");
    await expectUntouched([...args, ...ACKNOWLEDGEMENTS, "--dry-run"], REFUSED, "not provably");
  });

  it("محاولة دفع في البيئة الحية، ولو لم يُدفع الطلب", async () => {
    const orderId = await newPlanOrder(db, world);
    await insertRawAttempt(db, {
      clubId: world.clubId,
      orderId,
      amountMinor: PLAN_PRICE,
      provider: "moyasar",
      providerMode: "live",
    });
    const cutoff = `--cutoff=${new Date().toISOString()}`;
    const args = ["purge", "--expect-orders=3", ...NO_OTHER_WORK, cutoff];
    await expectUntouched([...args, ...ACKNOWLEDGEMENTS], REFUSED, "live-mode payment attempt");
  });

  it("تسوية يدوية سجّلها موظف", async () => {
    // مهلة الطلب مفتوحة عند TEST_NOW، والتسوية تُكتب فيه
    const orderId = await newPlanOrder(db, world);
    unwrap(
      await recordManualPayment(db, {
        paymentId: randomUUID(),
        orderId,
        clubId: world.clubId,
        details: {
          method: "bank_transfer",
          externalReference: "TRF-9001",
          receivedOn: plainDate(2026, 6, 15),
          note: null,
        },
        amountMinor: PLAN_PRICE,
        currency: "SAR",
        staffId: world.staffId,
        now: TEST_NOW,
      }),
    );
    const cutoff = `--cutoff=${new Date().toISOString()}`;
    const args = ["purge", "--expect-orders=3", ...NO_OTHER_WORK, cutoff];
    await expectUntouched([...args, ...ACKNOWLEDGEMENTS], REFUSED, "settled manually by staff");
  });

  it("مزوّد المعاينة بلا علاماتها، وطلب ما زال مفتوحًا للدفع", async () => {
    const forged = await newPlanOrder(db, world);
    unwrap(
      await markOrderPaid(db, {
        orderId: forged,
        payment: {
          provider: "preview",
          providerPaymentId: "not-the-order-id",
          amountMinor: PLAN_PRICE,
          currency: "SAR",
        },
        actor: "provider",
        now: TEST_NOW,
        withoutReceipt: true,
      }),
    );
    const open = await newPlanOrder(db, world, new Date());
    const report = runTool(["inventory"]).output;
    expect(report).toContain("preview provider without the preview markers");
    expect(report).toContain("still open for payment");
    expect(report).toContain("DO NOT PURGE: 2 order(s)");
    expect(open).not.toBe(forged);
  });
});

describe("الإقرارات لا تطابق", () => {
  it("عدد الطلبات، الحدّ الزمني، وصف أحدث من الحدّ", async () => {
    const good = purgeArguments();
    const cutoff = good.find((arg) => arg.startsWith("--cutoff=")) ?? "";
    const swap = (from: string, to: string[]) => good.flatMap((arg) => (arg === from ? to : arg));
    await expectUntouched(
      swap("--expect-orders=2", ["--expect-orders=3"]),
      REFUSED,
      "--expect-orders=3 but the database has 2",
    );
    await expectUntouched(swap(cutoff, []), USAGE, "purge needs");
    await expectUntouched(swap(cutoff, ["--cutoff=2026-12-25"]), USAGE, "purge needs");
    await expectUntouched(
      swap(cutoff, ["--cutoff=2999-01-01T00:00:00Z"]),
      REFUSED,
      "--cutoff is in the future",
    );
    await expectUntouched([...good, "--force"], USAGE, "unknown argument: --force");
    // طلب أُنشئ بعد الجرد: الوسائط القديمة تُرفض
    await newPlanOrder(db, world, new Date());
    await expectUntouched(
      good,
      REFUSED,
      "in orders are newer than the cutoff: run inventory again",
    );
  });

  it("بلا إقرار النسخة الاحتياطية، أو بسجل نسخة قديم أو فاشل أو غائب", async () => {
    const args = purgeArguments();
    const bare = args.filter((arg) => !arg.startsWith("--backup-verified"));
    await expectUntouched(bare, REFUSED, "--backup-verified is required");
    await expectUntouched(args, REFUSED, "not fresh", backupRecord(STALE_HOURS));
    await expectUntouched(args, REFUSED, "does not record a successful", backupRecord(0, false));
    rmSync(join(status, "last-success.json"));
    await expectUntouched(args, REFUSED, "run the backup first", { BACKUP_STATUS_DIR: status });
    await expectUntouched(args, REFUSED, "restore drill", backupRecord(1, true, null));
    await expectUntouched(args, REFUSED, "restore drill", backupRecord(1, true, "f".repeat(64)));
    const fresh = runTool([...args, "--dry-run"], backupRecord(1));
    expect(fresh.output).toContain("DRY RUN, rolled back");
    expect(fresh.code).toBe(0);
  });

  it("بلا إقرار تعليق محفّزات منع الحذف: رفض، ولو في التجربة", async () => {
    const bare = purgeArguments().filter((arg) => !arg.startsWith("--suspend-delete-guards"));
    await expectUntouched(bare, REFUSED, "--suspend-delete-guards is required");
    await expectUntouched([...bare, "--dry-run"], REFUSED, "--suspend-delete-guards is");
  });

  it("البيع مفتوح في بيئة الحاوية: رفض حتى يُغلق", async () => {
    const args = purgeArguments();
    await expectUntouched(args, REFUSED, "sales are open", { CHECKOUT_ENABLED: "true" });
    await expectUntouched(args, REFUSED, "ONLINE_SALES_ENABLED=yes", {
      ONLINE_SALES_ENABLED: "yes",
    });
    await expectUntouched(args, REFUSED, "ONLINE_PREVIEW=yes", { ONLINE_PREVIEW: "yes" });
    expect(runTool(["inventory"], { CHECKOUT_ENABLED: "true" }).output).toContain("SALES ARE OPEN");
  });

  it("SEED_DEMO_DATA=yes في بيئة الحاوية: التنظيف وإعادة التسمية يرفضان، والجرد يطبع العلم", async () => {
    const seed = { SEED_DEMO_DATA: "yes" };
    await expectUntouched(purgeArguments(), REFUSED, "SEED_DEMO_DATA=yes is set", seed);
    await expectUntouched(["rename", "--expect-products=1"], REFUSED, "seed demo data again", seed);
    const inventory = runTool(["inventory"], seed).output;
    expect(inventory).toContain(
      "SEED_DEMO_DATA=yes  SEED_DEMO_DATA_ON_A_SERVER_I_CONFIRM_IS_NOT_PRODUCTION=no",
    );
    expect(inventory).toContain("purge and rename refuse until it is turned off");
    expect(runTool(["inventory"]).output).toContain("SEED_DEMO_DATA=no  SEED_DEMO_DATA_ON");
  });
});

describe("المخطط والفشل في المنتصف", () => {
  it("جدول لا تعرفه الأداة يشير إلى الطلبات: رفض قبل أي حذف", async () => {
    const args = purgeArguments();
    await sql("CREATE TABLE demo_purge_test_referrer (order_id uuid REFERENCES orders (id))");
    try {
      await expectUntouched(args, REFUSED, "the schema is newer than this tool");
      await expectUntouched(["inventory"], REFUSED, "demo_purge_test_referrer -> orders");
    } finally {
      await sql("DROP TABLE demo_purge_test_referrer");
    }
  });

  it("خطأ عند حذف الطلبات بعد حذف ما قبلها: تراجع كامل والمحفّزات مفعّلة", async () => {
    await sql(`CREATE TRIGGER demo_purge_test_fail BEFORE DELETE ON orders
      FOR EACH ROW EXECUTE FUNCTION forbid_mutation('demo_purge_test_fail')`);
    try {
      await expectUntouched(purgeArguments(), FAILED, "FAILED, everything rolled back");
      expect(await db.membership.count()).toBe(1);
      expect(await db.digitalEnrollment.count()).toBe(1);
    } finally {
      await sql("DROP TRIGGER demo_purge_test_fail ON orders");
    }
  });

  it("عدد المحذوف لا يطابق الخطة: تراجع كامل", async () => {
    await sql(`CREATE FUNCTION demo_purge_test_skip() RETURNS trigger LANGUAGE plpgsql
      AS 'BEGIN RETURN NULL; END'`);
    await sql(`CREATE TRIGGER demo_purge_test_skip BEFORE DELETE ON order_items
      FOR EACH ROW WHEN (OLD.kind = 'membership') EXECUTE FUNCTION demo_purge_test_skip()`);
    try {
      await expectUntouched(purgeArguments(), FAILED, "order_items: deleted 1, planned 2");
    } finally {
      await sql("DROP TRIGGER demo_purge_test_skip ON order_items");
      await sql("DROP FUNCTION demo_purge_test_skip()");
    }
  });
});
