import { randomUUID } from "node:crypto";
import {
  createDb,
  createOrder,
  markOrderPaid,
  recordOrderTracking,
  saveIntegration,
  type Db,
} from "@masar/db";
import {
  createPlan,
  createTestClub,
  createTestStaff,
  insertRawAttempt,
  orderInput,
  resetCommerceTables,
  testDatabaseUrl,
  unwrap,
  type TestProduct,
} from "@masar/db/test-support";
import { CONSENT_VERSION } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runDispatch } from "./dispatch";
import { sealTrackingSecret } from "./secret";
import { createFakeTransport, type FakeTransport } from "./transport";

const PRICE = 60_000;
const KEY = new Uint8Array(Array.from({ length: 32 }, (_, index) => index));
const SITE = "https://masar.test";

let db: Db;
let clubId: string;
let staffId: string;
let plan: TestProduct;
let fake: FakeTransport;
let now: Date;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  staffId = (await createTestStaff(db, clubId, { role: "owner" })).id;
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1, bonusMonths: 0 });
});

beforeEach(async () => {
  await db.$executeRaw`TRUNCATE tracking_outbox, payment_incidents, payment_attempts, order_tracking, tracking_integrations, audit_logs,
    memberships, order_discounts, order_items, orders, customers CASCADE`;
  fake = createFakeTransport();
  now = new Date();
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function enableGa4() {
  const sealed = sealTrackingSecret(KEY, clubId, "ga4", "ga4-server-token");
  unwrap(
    await saveIntegration(db, {
      clubId,
      provider: "ga4",
      enabled: true,
      config: { measurementId: "G-ABC1234" },
      testEventCode: null,
      secret: { kind: "set", ...sealed },
      staffId,
      actor: `staff:${staffId}`,
      now,
    }),
  );
}

async function paidOrder(gaClientId: string | null = "123.456"): Promise<string> {
  const { orderId } = unwrap(await createOrder(db, orderInput(plan.slug, PRICE)));
  await insertRawAttempt(db, { clubId, orderId, amountMinor: PRICE });
  await recordOrderTracking(db, {
    orderId,
    consent: { analytics: true, ads: true, version: CONSENT_VERSION, at: now },
    firstTouch: null,
    lastTouch: null,
    gaClientId,
    gaSessionId: null,
    fbp: null,
    fbc: null,
    scid: null,
    ttp: null,
    obref: null,
    oppref: null,
    clientIp: "203.0.113.9",
    userAgent: "Mozilla/5.0",
    pageUrl: null,
    now,
  });
  const payment = {
    provider: "test_pay",
    providerPaymentId: randomUUID(),
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now }));
  return orderId;
}

function dispatch() {
  return runDispatch({
    db,
    transport: fake.transport,
    adminKey: KEY,
    siteUrl: SITE,
    clock: () => now,
  });
}

describe("الاسترداد في GA4 (القرار 206)", () => {
  async function reverse(
    orderId: string,
    facts: Record<string, string | number>,
    otherPayment?: string,
  ) {
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    const data = {
      ...facts,
      providerPaymentId: otherPayment ?? order.paidProviderPaymentId,
    };
    // محاولة الدفعة المكررة فُتحت قبل السداد (`paidOrder`)
    const attempt =
      otherPayment === undefined
        ? null
        : await db.paymentAttempt.findFirstOrThrow({ where: { orderId } });
    await db.paymentIncident.create({
      data: {
        clubId,
        orderId,
        attemptId: attempt?.id ?? null,
        kind: "provider_reversed",
        data,
        openedAt: now,
      },
    });
  }

  function sentRefunds() {
    return fake.requests
      .map((request) => JSON.parse(request.body) as { events: { name: string; params: object }[] })
      .flatMap((body) => body.events)
      .filter((event) => event.name === "refund");
  }

  it("ما أعاده المزوّد يُرسل مرة واحدة بمبلغه وبرقم الطلب نفسه", async () => {
    await enableGa4();
    const orderId = await paidOrder();
    await dispatch();
    await reverse(orderId, {
      providerStatus: "refunded",
      amountMinor: PRICE,
      refundedMinor: 15_050,
    });
    await dispatch();
    await dispatch();
    await dispatch();
    const { reference } = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(sentRefunds()).toEqual([
      { name: "refund", params: { transaction_id: reference, value: 150.5, currency: "SAR" } },
    ]);
  });

  it("الإلغاء الكامل بمبلغ الدفعة، وما لا يُعرف مبلغه لا يُرسل", async () => {
    await enableGa4();
    const full = await paidOrder();
    const unknown = await paidOrder();
    await dispatch();
    await reverse(full, { providerStatus: "voided", amountMinor: PRICE });
    await reverse(unknown, { providerStatus: "partially_refunded", amountMinor: PRICE });
    await dispatch();
    expect(await dispatch()).toMatchObject({ sent: 1, skipped: 1 });
    expect(sentRefunds()).toMatchObject([{ params: { value: PRICE / 100 } }]);
    const row = await db.trackingOutbox.findFirstOrThrow({
      where: { orderId: unknown, eventName: "refund" },
    });
    expect(row.lastReason).toBe("refund_amount_unknown");
  });

  it("إعادة دفعة مكررة لا تمس بيعة الطلب، واسترداد دفعته بعدها يُرسل بمبلغه", async () => {
    await enableGa4();
    const orderId = await paidOrder();
    await dispatch();
    await reverse(orderId, { providerStatus: "voided", amountMinor: PRICE }, "duplicate-payment");
    await dispatch();
    await dispatch();
    expect(sentRefunds()).toEqual([]);
    await reverse(orderId, { providerStatus: "refunded", amountMinor: PRICE, refundedMinor: 100 });
    await dispatch();
    await dispatch();
    expect(sentRefunds()).toMatchObject([{ params: { value: 1 } }]);
  });

  it("طلب لم يصل شراؤه إلى GA4 لا يُرسل له استرداد", async () => {
    await enableGa4();
    const orderId = await paidOrder(null);
    await dispatch();
    await reverse(orderId, { providerStatus: "voided", amountMinor: PRICE });
    await dispatch();
    expect(await db.trackingOutbox.count({ where: { eventName: "refund" } })).toBe(0);
  });
});
