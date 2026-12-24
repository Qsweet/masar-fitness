import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { claimDueEvents, purgeExpiredTracking, type Db } from "../index";
import {
  createPlan,
  createTestClub,
  insertRawOrder,
  TEST_NOW,
  type TestProduct,
} from "../test-support/commerce-fixtures";
import { createDbClients, disconnectAll } from "../test-support/commerce-orders";
import { analyzeTable } from "../test-support/planner-stats";
import { resetCommerceTables } from "../test-support/reset-database";

/**
 * حد الدفعة صلب ولو كانت إحصاءات الجدول قديمة (ENG-093): مهلة الحجز تُحسب من `limit`، فدفعة أكبر منه قد
 * تنقضي مهلتها ومرسِلها ما زال يرسل. والمرسِلون على اتصالات منفصلة لا يحجزون السطر نفسه.
 */
const ROWS = 40;
const LIMIT = 5;
const WORKERS = 4;
const LEASE_MS = 900_000;
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const LATER = new Date(TEST_NOW.getTime() + ROWS * MINUTE_MS);
const AFTER_RETENTION = new Date(TEST_NOW.getTime() + 91 * DAY_MS);

let clients: Db[];
let db: Db;
let clubId: string;
let plan: TestProduct;
let orderIds: string[];

beforeAll(async () => {
  clients = createDbClients(WORKERS);
  const [first] = clients;
  if (first === undefined) throw new Error("no client");
  db = first;
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  plan = await createPlan(db, clubId, { priceMinor: 60_000, durationMonths: 1 });
  orderIds = [];
  for (let index = 0; index < ROWS; index += 1) {
    orderIds.push((await insertRawOrder(db, { clubId, lines: [{ product: plan }] })).orderId);
  }
});

beforeEach(async () => {
  await db.$executeRaw`TRUNCATE tracking_outbox, order_tracking`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await disconnectAll(clients);
});

function at(index: number): Date {
  return new Date(TEST_NOW.getTime() + index * MINUTE_MS);
}

/** أحداث مستحقة بترتيب الطلبات، والإحصاءات من أول سطر وحده. */
async function queueEvents(): Promise<void> {
  for (const [index, orderId] of orderIds.entries()) {
    const due = at(index);
    await db.$executeRaw`
      INSERT INTO tracking_outbox (id, club_id, order_id, provider, event_name, event_id, kind, status,
        attempts, next_attempt_at, event_time, created_at, updated_at)
      VALUES (gen_random_uuid(), ${clubId}::uuid, ${orderId}::uuid, 'meta', 'purchase',
        ${`purchase.${orderId}`}, 'live', 'pending', 0, ${due}, ${due}, ${due}, ${due})`;
    if (index === 0) await analyzeTable(db, "tracking_outbox");
  }
}

async function trackOrders(): Promise<void> {
  for (const [index, orderId] of orderIds.entries()) {
    await db.$executeRaw`
      INSERT INTO order_tracking (order_id, club_id, consent_analytics, consent_ads, client_ip, created_at)
      VALUES (${orderId}::uuid, ${clubId}::uuid, false, false, '203.0.113.9', ${at(index)})`;
    if (index === 0) await analyzeTable(db, "order_tracking");
  }
}

describe("حجز دفعة من طابور التحويلات", () => {
  it("إحصاءات قديمة: الحد بالضبط، والأقدم أولًا", async () => {
    await queueEvents();
    const claimed = await claimDueEvents(db, LATER, LIMIT, LEASE_MS);
    expect(claimed.map((event) => event.orderId).sort()).toEqual(orderIds.slice(0, LIMIT).sort());
    expect(await db.trackingOutbox.count({ where: { claimToken: { not: null } } })).toBe(LIMIT);
  });

  it("مرسِلون متزامنون: كل سطر مرة واحدة، ولا دفعة فوق الحد", async () => {
    await queueEvents();
    const batches: string[][] = [];
    await Promise.all(
      clients.map(async (client) => {
        let events = await claimDueEvents(client, LATER, LIMIT, LEASE_MS);
        while (events.length > 0) {
          batches.push(events.map((event) => event.orderId));
          events = await claimDueEvents(client, LATER, LIMIT, LEASE_MS);
        }
      }),
    );
    expect(Math.max(...batches.map((batch) => batch.length))).toBe(LIMIT);
    expect(batches.flat().sort()).toEqual([...orderIds].sort());
  });

  it("سطر مقفول في معاملة أخرى يُتخطى بلا انتظار", async () => {
    await queueEvents();
    const other = clients[1] ?? db;
    await other.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT 1 FROM tracking_outbox WHERE order_id = ${orderIds[0]}::uuid FOR UPDATE`;
      const claimed = await claimDueEvents(db, LATER, 1, LEASE_MS);
      expect(claimed.map((event) => event.orderId)).toEqual([orderIds[1]]);
    });
  });
});

describe("دفعات تفريغ القياس", () => {
  const options = { now: AFTER_RETENTION, batchSize: LIMIT, maxBatches: 1 };

  it("إحصاءات قديمة: دفعة الطلبات بالحد، والأقدم أولًا", async () => {
    await trackOrders();
    expect((await purgeExpiredTracking(db, options)).orders).toBe(LIMIT);
    const purged = await db.orderTracking.findMany({ where: { purgedAt: { not: null } } });
    expect(purged.map((row) => row.orderId).sort()).toEqual(orderIds.slice(0, LIMIT).sort());
  });

  it("إحصاءات قديمة: دفعة إغلاق الطابور بالحد", async () => {
    await queueEvents();
    expect((await purgeExpiredTracking(db, options)).outbox).toBe(LIMIT);
    expect(await db.trackingOutbox.count({ where: { status: "dead" } })).toBe(LIMIT);
  });

  it("مهمتان متزامنتان: لا يُعدّ سطر مرتين", async () => {
    await trackOrders();
    await queueEvents();
    const all = { ...options, maxBatches: ROWS };
    const runs = await Promise.all(clients.map((client) => purgeExpiredTracking(client, all)));
    const total = (pick: (run: (typeof runs)[number]) => number) =>
      runs.reduce((sum, run) => sum + pick(run), 0);
    expect(total((run) => run.orders)).toBe(ROWS);
    expect(total((run) => run.outbox)).toBe(ROWS);
  });
});
