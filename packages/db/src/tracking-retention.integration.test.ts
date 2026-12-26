import { randomUUID } from "node:crypto";
import { CONSENT_VERSION } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  createOrder,
  loadPurchaseContext,
  Prisma,
  purgeExpiredTracking,
  PURGE_REASON,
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

/** القرار 90-6: التفريغ بعد 90 يومًا من إنشاء الطلب، بدفعات، والإعادة بلا أثر. */
const PRICE = 60_000;
const DAY_MS = 86_400_000;
const AFTER_RETENTION = new Date(TEST_NOW.getTime() + 91 * DAY_MS);
const BEFORE_RETENTION = new Date(TEST_NOW.getTime() + 89 * DAY_MS);

let db: Db;
let clubId: string;
let plan: TestProduct;
let buyers = 0;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 3, bonusMonths: 0 });
});

beforeEach(async () => {
  await db.$executeRaw`TRUNCATE tracking_outbox, order_tracking, tracking_browser_purchases,
    memberships, order_discounts, order_items, orders, customers CASCADE`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function trackedOrder(): Promise<string> {
  buyers += 1;
  const buyer = testBuyer(testPhone(buyers));
  const { orderId } = unwrap(await createOrder(db, orderInput(plan.slug, PRICE, { buyer })));
  await recordOrderTracking(db, {
    orderId,
    consent: { analytics: true, ads: true, version: CONSENT_VERSION, at: TEST_NOW },
    firstTouch: {
      values: { utm_source: "snapchat", ScCid: "7b3a7917" },
      at: 1,
      landing: "/memberships",
    },
    lastTouch: {
      values: { twclid: "26ab3x9kq0", gclid: "Cj0KCQ", oppref: "oppref_abc" },
      at: 2,
      landing: "/",
    },
    gaClientId: "123.456",
    gaSessionId: "1700000000",
    fbp: "fb.1.1700000000000.123",
    fbc: "fb.1.1700000000000.IwAR",
    scid: "a1b2c3d4-e5f6",
    ttp: "ttp-value-1234",
    obref: "123e4567-e89b-42d3-a456-426614174000",
    oppref: "op/pref+cookie=",
    clientIp: "203.0.113.9",
    userAgent: "Mozilla/5.0",
    pageUrl: "https://example.test/checkout?fbclid=IwAR",
    now: TEST_NOW,
  });
  return orderId;
}

async function row(orderId: string) {
  return db.orderTracking.findUniqueOrThrow({ where: { orderId } });
}

const OPTIONS = { batchSize: 2, maxBatches: 10 } as const;

describe("تفريغ معرّفات القياس", () => {
  it("قبل 90 يومًا لا شيء، وبعدها تُصفَّر المعرّفات وتبقى الحملة وصفحة الهبوط والموافقة", async () => {
    const orderId = await trackedOrder();
    expect(await purgeExpiredTracking(db, { now: BEFORE_RETENTION, ...OPTIONS })).toEqual({
      orders: 0,
      outbox: 0,
    });
    expect((await row(orderId)).clientIp).toBe("203.0.113.9");

    expect(await purgeExpiredTracking(db, { now: AFTER_RETENTION, ...OPTIONS })).toEqual({
      orders: 1,
      outbox: 0,
    });
    const purged = await row(orderId);
    expect(purged).toMatchObject({
      gaClientId: null,
      gaSessionId: null,
      fbp: null,
      fbc: null,
      scid: null,
      ttp: null,
      obref: null,
      oppref: null,
      clientIp: null,
      userAgent: null,
      pageUrl: null,
      consentAds: true,
      consentAnalytics: true,
      purgedAt: AFTER_RETENTION,
    });
    expect(purged.firstTouch).toEqual({
      values: { utm_source: "snapchat" },
      at: 1,
      landing: "/memberships",
    });
    expect(purged.lastTouch).toEqual({ values: {}, at: 2, landing: "/" });
    expect(await loadPurchaseContext(db, orderId)).toBeNull(); // غير مدفوع؛ السطر نفسه يُقرأ
  });

  it("بالدفعات حتى يفرغ الكل، والإعادة لا تغيّر شيئًا", async () => {
    const ids = [await trackedOrder(), await trackedOrder(), await trackedOrder()];
    expect((await purgeExpiredTracking(db, { now: AFTER_RETENTION, ...OPTIONS })).orders).toBe(3);
    const again = await purgeExpiredTracking(db, {
      now: new Date(AFTER_RETENTION.getTime() + DAY_MS),
      ...OPTIONS,
    });
    expect(again.orders).toBe(0);
    for (const id of ids) {
      expect((await row(id)).purgedAt).toEqual(AFTER_RETENTION);
    }
    const capped = await trackedOrder();
    await purgeExpiredTracking(db, { now: AFTER_RETENTION, batchSize: 1, maxBatches: 0 });
    expect((await row(capped)).purgedAt).toBeNull();
  });

  it("الـtrigger يقبل التفريغ وحده: لا تعديل آخر ولا تفريغ ناقص ولا إعادة", async () => {
    const orderId = await trackedOrder();
    await expect(db.$executeRaw`
      UPDATE order_tracking SET consent_ads = false WHERE order_id = ${orderId}::uuid`).rejects.toThrow(
      "order_tracking_immutable",
    );
    await expect(db.$executeRaw`
      UPDATE order_tracking SET client_ip = NULL, purged_at = now()
      WHERE order_id = ${orderId}::uuid`).rejects.toThrow("order_tracking_immutable");
    // تفريغ يُبقي مرجع متصفح OpenAI أو كوكي oppref (القرار 93) ناقص فمرفوض
    await expect(db.$executeRaw`
      UPDATE order_tracking SET ga_client_id = NULL, fbp = NULL, fbc = NULL, scid = NULL, ttp = NULL,
        oppref = NULL, client_ip = NULL, user_agent = NULL, page_url = NULL,
        first_touch = tracking_scrub_touch(first_touch), last_touch = tracking_scrub_touch(last_touch),
        purged_at = now()
      WHERE order_id = ${orderId}::uuid`).rejects.toThrow("order_tracking_immutable");
    await expect(db.$executeRaw`
      UPDATE order_tracking SET ga_client_id = NULL, fbp = NULL, fbc = NULL, scid = NULL, ttp = NULL,
        obref = NULL, client_ip = NULL, user_agent = NULL, page_url = NULL,
        first_touch = tracking_scrub_touch(first_touch), last_touch = tracking_scrub_touch(last_touch),
        purged_at = now()
      WHERE order_id = ${orderId}::uuid`).rejects.toThrow("order_tracking_immutable");
    await purgeExpiredTracking(db, { now: AFTER_RETENTION, ...OPTIONS });
    await expect(db.$executeRaw`
      UPDATE order_tracking SET purged_at = now() WHERE order_id = ${orderId}::uuid`).rejects.toThrow(
      "order_tracking_immutable",
    );
  });

  it("الطابور: المعلّق لطلب فُرِّغ يُغلق ولو أُدرج متأخرًا، والمحجوز الآن والمرسَل يبقيان", async () => {
    const orderId = await trackedOrder();
    const lease = new Date(AFTER_RETENTION.getTime() + DAY_MS);
    const rows: readonly (readonly [string, string, Date, Date, boolean])[] = [
      // المنصة، الحالة، وقت الإدراج، موعد المحاولة، محجوز
      ["meta", "pending", AFTER_RETENTION, AFTER_RETENTION, false], // تسوية متأخرة بعد الحد
      ["snap", "sent", TEST_NOW, TEST_NOW, false],
      ["tiktok", "pending", TEST_NOW, lease, true], // في يد مرسِل الآن
      ["ga4", "pending", TEST_NOW, TEST_NOW, true], // حجز انقضت مهلته
      ["openai", "pending", TEST_NOW, TEST_NOW, false], // القرار 93
    ];
    for (const [provider, status, createdAt, next, claimed] of rows) {
      await db.$executeRaw`
        INSERT INTO tracking_outbox (id, club_id, order_id, provider, event_name, event_id, kind,
          status, attempts, next_attempt_at, event_time, created_at, updated_at, claim_token)
        VALUES (gen_random_uuid(), ${clubId}::uuid, ${orderId}::uuid, ${provider}, 'purchase',
          ${`purchase.${orderId}`}, 'live', ${status}, 1, ${next}, ${createdAt}, ${createdAt},
          ${createdAt}, ${claimed ? randomUUID() : null}::uuid)`;
    }
    expect((await purgeExpiredTracking(db, { now: AFTER_RETENTION, ...OPTIONS })).outbox).toBe(3);
    const after = await db.trackingOutbox.findMany({
      where: { orderId },
      orderBy: { provider: "asc" },
    });
    expect(after.map((item) => [item.provider, item.status, item.lastReason])).toEqual([
      ["ga4", "dead", PURGE_REASON],
      ["meta", "dead", PURGE_REASON],
      ["openai", "dead", PURGE_REASON],
      ["snap", "sent", null],
      ["tiktok", "pending", null],
    ]);
    expect(after[0]?.claimToken).toBeNull();
  });

  it("الـtrigger يرفض تفريغًا يبقي معرّف نقر في لمسة، وتعديل رابط الصفحة وحده", async () => {
    const orderId = await trackedOrder();
    const identifiers = Prisma.sql`ga_client_id = NULL, fbp = NULL, fbc = NULL, scid = NULL,
      ttp = NULL, client_ip = NULL, user_agent = NULL, page_url = NULL, purged_at = now()`;
    for (const touches of [
      Prisma.sql`first_touch = first_touch, last_touch = tracking_scrub_touch(last_touch)`,
      Prisma.sql`first_touch = tracking_scrub_touch(first_touch), last_touch = last_touch`,
    ]) {
      await expect(db.$executeRaw`
        UPDATE order_tracking SET ${identifiers}, ${touches}
        WHERE order_id = ${orderId}::uuid`).rejects.toThrow("order_tracking_immutable");
    }
    await expect(db.$executeRaw`
      UPDATE order_tracking SET page_url = NULL WHERE order_id = ${orderId}::uuid`).rejects.toThrow(
      "order_tracking_immutable",
    );
  });
});
