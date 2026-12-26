import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { importArticles } from "./blog/import";
import { createDb, type Db } from "./index";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import {
  addOrderChildren,
  addPreviewOrder,
  addSeedMemberOrder,
  addTestModeOrder,
  addVisitorRows,
  buildDemoWorld,
  BUYER_NAME,
  cleanDemoWorld,
  databaseDigest,
  newPlanOrder,
  OLD_PROGRAM_NAME,
  purgeArguments,
  runTool,
  type DemoWorld,
} from "./test-support/demo-purge-fixtures";

/**
 * deploy/demo-purge.mjs على PostgreSQL حقيقي: الجرد لا يكتب، والتجربة لا تغيّر، والتنظيف يحذف الخطة
 * بالضبط ويُبقي الموظفين والإعدادات والمحتوى والكتالوج. حالات الرفض في الملف المجاور.
 */
const PREVIEW_ORDERS = 3;
/** معاينة ×3، العضو التجريبي، مزوّد في بيئة الاختبار، وطلب لم يُدفع وانتهت مهلته. */
const DEMO_ORDERS = PREVIEW_ORDERS + 3;

let db: Db;
let world: DemoWorld;
let people: Awaited<ReturnType<typeof addVisitorRows>>;
let previewOrders: string[];

/** ما يجب أن يبقى بلا أي تغيير: يُقارن قبل التنظيف وبعده. */
async function keptDigest(): Promise<string> {
  const rows = await db.$queryRaw<{ d: string }[]>`
    SELECT md5(concat_ws('|',
      (SELECT string_agg(t::text, ',' ORDER BY id) FROM clubs t),
      (SELECT string_agg(t::text, ',' ORDER BY id) FROM staff_users t),
      (SELECT string_agg(t::text, ',' ORDER BY id) FROM products t WHERE slug <> 'demo-addon'),
      (SELECT string_agg(t::text, ',' ORDER BY id) FROM product_versions t),
      (SELECT string_agg(t::text, ',' ORDER BY id) FROM product_benefits t),
      (SELECT string_agg(t::text, ',' ORDER BY 1, 2) FROM product_addons t),
      (SELECT string_agg(t::text, ',' ORDER BY version_id) FROM digital_offers t),
      (SELECT string_agg(t::text, ',' ORDER BY id) FROM promotions t WHERE code NOT LIKE 'DEMO%'),
      (SELECT string_agg(t::text, ',' ORDER BY id) FROM blog_articles t),
      (SELECT string_agg(t::text, ',' ORDER BY id) FROM blog_article_versions t),
      (SELECT string_agg(t::text, ',' ORDER BY id) FROM wallet_accounts t),
      (SELECT string_agg(t::text, ',' ORDER BY id) FROM tracking_outbox t WHERE order_id IS NULL)
    )) AS d`;
  return rows[0]?.d ?? "";
}

const count = (table: string) =>
  db
    .$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM ${table}`)
    .then((rows) => rows[0]?.n ?? -1);

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

beforeEach(async () => {
  world = await buildDemoWorld(db);
  previewOrders = [];
  for (let index = 0; index < PREVIEW_ORDERS; index += 1) {
    previewOrders.push(await addPreviewOrder(db, world));
  }
  await addOrderChildren(db, world, previewOrders[0] ?? "");
  await addSeedMemberOrder(db, world);
  await addTestModeOrder(db, world);
  await newPlanOrder(db, world);
  people = await addVisitorRows(db, world);
  // لصاحب المحفظة طلب معاينة أيضًا: طلبه يُحذف وهو يبقى
  await addPreviewOrder(db, world, people.walletPhone);
  await db.trackingOutbox.create({
    data: {
      clubId: world.clubId,
      provider: "meta",
      eventName: "test_event",
      eventId: "integration-test",
      kind: "test",
      nextAttemptAt: new Date(),
      eventTime: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  });
});

afterAll(async () => {
  await cleanDemoWorld(db, world);
  await db.$disconnect();
});

describe("الجرد", () => {
  it("قراءة فقط، بحكم صريح ووسيطي التنظيف، وبلا اسم ولا جوال ولا بريد", async () => {
    const before = await databaseDigest(db);
    const run = runTool(["inventory"]);
    expect(run.code).toBe(0);
    expect(await databaseDigest(db)).toBe(before);
    expect(run.output).toContain(`PURGE-ELIGIBLE: all ${String(DEMO_ORDERS + 1)} order(s)`);
    expect(run.output).toMatch(
      /purge arguments: --expect-orders=7 --expect-customers=8 --expect-leads=1 --expect-wallet-zeroing=0:0 --cutoff=\d{4}-.*Z/,
    );
    expect(run.output).toContain(
      "deleted WITHOUT any order (signed in, never bought; confirm these): 2",
    );
    expect(run.output).toContain("triggers not enabled: 0");
    expect(run.output).toContain(`rename target: ${world.digital.program.slug}`);
    expect(run.output).toContain("4 x preview");
    expect(run.output).toContain("1 x demo-seed");
    expect(run.output).toContain("1 x provider-test-mode");
    expect(run.output).toContain("1 x unpaid");
    expect(run.output).toContain(
      "rows that REMAIN (a wallet or a partner record points at them): 1",
    );
    expect(run.output).toContain("[never funded]");
    const customers = await db.customer.findMany({ select: { phoneE164: true } });
    for (const { phoneE164 } of customers) expect(run.output).not.toContain(phoneE164);
    expect(run.output).not.toContain(BUYER_NAME);
    expect(run.output).not.toContain("@preview.invalid");
    expect(run.output).not.toContain("masar:masar");
  });
});

describe("التنظيف", () => {
  it("--dry-run يعرض الخطة ولا يغيّر صفًا ولا تسلسلًا ولا محفّزًا", async () => {
    const before = await databaseDigest(db);
    const run = runTool([...purgeArguments(), "--dry-run"]);
    expect(run.output).toContain("DRY RUN, rolled back, nothing changed (verified");
    expect(run.code).toBe(0);
    expect(run.output).toMatch(/^orders\s+7\s+7\s+0$/m);
    expect(await databaseDigest(db)).toBe(before);
  });

  it("يحذف الخطة بالضبط ويُبقي الموظفين والإعدادات والمحتوى والكتالوج", async () => {
    await importArticles(db, world.clubId);
    const kept = await keptDigest();
    const sequence = await db.$queryRaw`SELECT last_value FROM order_reference_seq`;
    const run = runTool(purgeArguments());
    expect(run.output).toContain(
      "COMMITTED (verified: every count matches the plan; every trigger is enabled)",
    );
    expect(run.code).toBe(0);
    for (const table of [
      "orders",
      "order_items",
      "memberships",
      "payment_attempts",
      "digital_enrollments",
      "digital_enrollment_freezes",
      "digital_renewals",
      "digital_activity",
      "digital_support_cases",
      "order_tracking",
      "order_receipts",
      "tracking_browser_purchases",
      "customer_sessions",
      "customer_otp_challenges",
      "assessment_requests",
    ]) {
      expect([table, await count(table)]).toEqual([table, 0]);
    }
    expect(await keptDigest()).toBe(kept);
    expect(await count("blog_articles")).toBeGreaterThan(0);
    expect(await db.$queryRaw`SELECT last_value FROM order_reference_seq`).toEqual(sequence);
    // يبقى صف صاحب المحفظة وحده: المحفظة لا تُحذف وتشير إليه
    const left = await db.customer.findMany({ select: { id: true } });
    expect(left.map((row) => row.id)).toEqual([people.walletOwner]);
    expect(await count("pg_trigger WHERE tgenabled <> 'O' AND NOT tgisinternal")).toBe(0);
  });

  it("يؤرشف الإضافة والكوبونين التجريبيين بلا تغيير سعر، ويكتب سطر تدقيق واحدًا بالأعداد", async () => {
    const prices = await db.$queryRaw`SELECT id, price_minor FROM product_versions ORDER BY id`;
    expect(runTool(purgeArguments()).code).toBe(0);
    const addon = await db.product.findUniqueOrThrow({ where: { slug: "demo-addon" } });
    expect(addon.status).toBe("archived");
    const coupons = await db.promotion.findMany({ orderBy: { code: "asc" } });
    expect(coupons.map((row) => [row.code, row.status])).toEqual([
      ["DEMO10", "archived"],
      ["DEMOONCE", "archived"],
      ["REAL10", "active"],
    ]);
    expect(await db.$queryRaw`SELECT id, price_minor FROM product_versions ORDER BY id`).toEqual(
      prices,
    );
    const audit = await db.auditLog.findMany({ where: { action: "demo_data_purged" } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actor: "system", entityType: "club" });
    expect(audit[0]?.data).toMatchObject({
      deleted_orders: 7,
      deleted_memberships: 2,
      deleted_digital_enrollments: 4,
      deleted_customers: 8,
      deleted_assessment_requests: 1,
      deleted_customer_sessions: 2,
      zeroed_wallets: 0,
      zeroed_minor: 0,
      archived_products: 1,
      archived_promotions: 2,
    });
    expect(JSON.stringify(audit[0]?.data)).not.toMatch(/\+9665|@/);
    expect(await count("audit_logs WHERE action = 'product_archived'")).toBe(1);
    expect(await count("audit_logs WHERE action = 'promotion_ended'")).toBe(2);
  });

  it("إعادة التشغيل بعد النجاح لا تغيّر شيئًا: بالوسائط القديمة ترفض، وبالجديدة لا شيء يُحذف", async () => {
    const first = purgeArguments();
    expect(runTool(first).code).toBe(0);
    const after = await databaseDigest(db);
    const stale = runTool(first);
    expect(stale.code).toBe(20);
    expect(stale.output).toContain("--expect-orders=7 but the database has 0");
    const again = runTool(purgeArguments());
    expect(again.output).toContain("NOTHING TO PURGE");
    expect(await databaseDigest(db)).toBe(after);
    // ما وصل بعد الحدّ: لا شيء، ثم عميل سجّل دخوله بعد التنظيف
    const since = (first.find((arg) => arg.startsWith("--cutoff=")) ?? "").replace(
      "cutoff",
      "since",
    );
    expect(runTool(["inventory", since]).output).toContain("NOTHING NEW since the cutoff.");
    expect(runTool(["inventory", "--since=yesterday"]).code).toBe(2);
    await db.customer.create({ data: { clubId: world.clubId, phoneE164: "+966555000999" } });
    const later = runTool(["inventory", since]).output;
    expect(later).toMatch(/^customers\s+1$/m);
    expect(later).toContain("NEW ROWS since the cutoff: 1");
  });

  it("عدد العملاء أو طلبات الزوار لا يطابق الجرد: رفض بلا تغيير", async () => {
    const before = await databaseDigest(db);
    const good = purgeArguments();
    const swap = (from: string, to: string) => good.map((arg) => (arg === from ? to : arg));
    const customers = runTool(swap("--expect-customers=8", "--expect-customers=7"));
    expect(customers.output).toContain("--expect-customers=7 but 8 would be deleted");
    expect(customers.code).toBe(20);
    const leads = runTool(swap("--expect-leads=1", "--expect-leads=0"));
    expect(leads.output).toContain("--expect-leads=0 but 1 would be deleted");
    expect(leads.code).toBe(20);
    expect(await databaseDigest(db)).toBe(before);
  });
});

describe("إعادة التسمية", () => {
  it("اسم يحوي الكلمة ولا يساويها لا يُمس: المطابقة للاسم كله", async () => {
    await db.product.update({
      where: { id: world.digital.program.productId },
      data: { nameAr: "برنامج العزم للمبتدئين", nameEn: "Azm starter" },
    });
    const before = await databaseDigest(db);
    expect(runTool(["inventory"]).output).toContain("rename command: rename --expect-products=0");
    expect(runTool(["rename", "--expect-products=1"]).code).toBe(20);
    expect(runTool(["rename", "--expect-products=0"]).output).toContain("NOTHING TO RENAME");
    expect(await databaseDigest(db)).toBe(before);
  });

  it("تجربة بلا تغيير، ثم الاسم المخزَّن «يلا ستارت» مع سطر تدقيق، ثم لا شيء", async () => {
    const before = await databaseDigest(db);
    expect(runTool(["rename", "--expect-products=2"]).code).toBe(20);
    expect(runTool(["rename", "--expect-products=1", "--dry-run"]).code).toBe(0);
    expect(await databaseDigest(db)).toBe(before);
    const run = runTool(["rename", "--expect-products=1"]);
    expect(run.output).toContain("COMMITTED: product name updated");
    const product = await db.product.findUniqueOrThrow({
      where: { id: world.digital.program.productId },
    });
    expect([product.nameAr, product.nameEn]).toEqual(["يلا ستارت", "Yalla Start"]);
    expect(product.nameAr).not.toContain(OLD_PROGRAM_NAME);
    expect(await count("audit_logs WHERE action = 'product_updated' AND actor = 'system'")).toBe(1);
    const after = await databaseDigest(db);
    expect(runTool(["rename", "--expect-products=1"]).code).toBe(20);
    const noop = runTool(["rename", "--expect-products=0"]);
    expect(noop.output).toContain("NOTHING TO RENAME");
    expect(await databaseDigest(db)).toBe(after);
  });
});
