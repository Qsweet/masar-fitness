import { CONSENT_VERSION } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  createOrder,
  loadPurchaseContext,
  markOrderPaid,
  purgeExpiredTracking,
  recordOrderTracking,
  type Db,
} from "./index";
import { TEST_NOW } from "./test-support/commerce-constants";
import { createPlan, createTestClub, type TestProduct } from "./test-support/commerce-fixtures";
import {
  orderInput,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";

/** القرار 172 (ترحيل `20270102090000_tracking_ga_session`): رقم جلسة GA4 مع الطلب. */
const PRICE = 60_000;
const SESSION = "1766700000";
const DAY_MS = 86_400_000;
const AFTER_RETENTION = new Date(TEST_NOW.getTime() + 91 * DAY_MS);

let db: Db;
let plan: TestProduct;
let buyers = 0;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  const clubId = await createTestClub(db);
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1, bonusMonths: 0 });
});

beforeEach(async () => {
  await db.$executeRaw`TRUNCATE tracking_outbox, order_tracking, tracking_browser_purchases,
    memberships, order_discounts, order_items, orders, customers CASCADE`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function trackedOrder(gaSessionId: string | null): Promise<string> {
  buyers += 1;
  const buyer = testBuyer(testPhone(buyers));
  const { orderId } = unwrap(await createOrder(db, orderInput(plan.slug, PRICE, { buyer })));
  await recordOrderTracking(db, {
    orderId,
    consent: { analytics: true, ads: false, version: CONSENT_VERSION, at: TEST_NOW },
    firstTouch: null,
    lastTouch: null,
    gaClientId: "123.456",
    gaSessionId,
    fbp: null,
    fbc: null,
    scid: null,
    ttp: null,
    obref: null,
    oppref: null,
    clientIp: null,
    userAgent: null,
    pageUrl: null,
    now: TEST_NOW,
  });
  return orderId;
}

async function pay(orderId: string): Promise<void> {
  const payment = {
    provider: "test_pay",
    providerPaymentId: `p-${orderId}`,
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: TEST_NOW }));
}

describe("رقم جلسة GA4 مع الطلب", () => {
  it("العمود يقبل الفراغ بلا قيمة افتراضية", async () => {
    const columns = await db.$queryRaw<{ is_nullable: string; column_default: string | null }[]>`
      SELECT is_nullable, column_default FROM information_schema.columns
      WHERE table_name = 'order_tracking' AND column_name = 'ga_session_id'`;
    expect(columns).toEqual([{ is_nullable: "YES", column_default: null }]);
  });

  it("يُختم ويصل الباني كما هو، وغيابه null ولا يمنع قراءة الطلب", async () => {
    const withSession = await trackedOrder(SESSION);
    const without = await trackedOrder(null);
    await pay(withSession);
    await pay(without);
    expect(await loadPurchaseContext(db, withSession)).toMatchObject({
      gaClientId: "123.456",
      gaSessionId: SESSION,
    });
    expect(await loadPurchaseContext(db, without)).toMatchObject({
      gaClientId: "123.456",
      gaSessionId: null,
    });
  });

  it("القاعدة ترفض ما ليس عشرة أرقام", async () => {
    for (const bad of [
      "",
      "176670000",
      "17667000001",
      "17667x0000",
      "1766700000\n",
      " 1766700000",
    ]) {
      await expect(trackedOrder(bad)).rejects.toThrow(/order_tracking_ga_session_id_shape/);
    }
  });

  it("التفريغ يصفّره، والـtrigger يرفض تعديله وحده", async () => {
    const orderId = await trackedOrder(SESSION);
    await expect(db.$executeRaw`
      UPDATE order_tracking SET ga_session_id = NULL WHERE order_id = ${orderId}::uuid`).rejects.toThrow(
      "order_tracking_immutable",
    );
    expect(
      await purgeExpiredTracking(db, { now: AFTER_RETENTION, batchSize: 5, maxBatches: 1 }),
    ).toMatchObject({ orders: 1 });
    expect(await db.orderTracking.findUniqueOrThrow({ where: { orderId } })).toMatchObject({
      gaClientId: null,
      gaSessionId: null,
      consentAnalytics: true,
      purgedAt: AFTER_RETENTION,
    });
  });

  it("تفريغ الصورة القديمة (بلا ذكر العمود) ينجح ويصفّره، ويبقى رفض ما يُبقي معرّفًا آخر", async () => {
    const orderId = await trackedOrder(SESSION);
    await expect(db.$executeRaw`
      UPDATE order_tracking SET purged_at = now() WHERE order_id = ${orderId}::uuid`).rejects.toThrow(
      "order_tracking_immutable",
    );
    await db.$executeRaw`
      UPDATE order_tracking SET ga_client_id = NULL, purged_at = now()
      WHERE order_id = ${orderId}::uuid`;
    expect(await db.orderTracking.findUniqueOrThrow({ where: { orderId } })).toMatchObject({
      gaClientId: null,
      gaSessionId: null,
    });
  });
});
