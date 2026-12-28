import { randomUUID } from "node:crypto";
import {
  createDb,
  createOrder,
  enqueueRefundConversions,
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

describe("الاسترداد في GA4 (القراران 206 و208)", () => {
  /** ما تكتبه المطابقة على محاولة الدفعة حين تقرأ استردادها من المزوّد. */
  async function refundSeen(orderId: string, refundedMinor: number, otherPayment?: string) {
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    await db.paymentAttempt.updateMany({
      where: { orderId },
      data: { providerPaymentId: otherPayment ?? order.paidProviderPaymentId, refundedMinor },
    });
  }

  /** دورتان: الأولى تُدرج والثانية ترسل. */
  async function cycle() {
    await dispatch();
    return dispatch();
  }

  function refundValues() {
    return fake.requests
      .map((request) => JSON.parse(request.body) as { events: { name: string; params: object }[] })
      .flatMap((body) => body.events)
      .filter((event) => event.name === "refund")
      .map((event) => event.params);
  }

  it("جزئيان متتاليان ثم الباقي: كل مبلغ مرة، والمجموع قيمة الطلب", async () => {
    await enableGa4();
    const orderId = await paidOrder();
    await dispatch();
    const { reference } = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    for (const total of [15_050, 40_000, PRICE]) {
      await refundSeen(orderId, total);
      await cycle();
      await cycle();
    }
    expect(refundValues()).toEqual(
      [150.5, 249.5, 200].map((value) => ({ transaction_id: reference, value, currency: "SAR" })),
    );
  });

  it("سجل الاسترداد في اللوحة وقراءة المزوّد للمال نفسه لا يُجمعان", async () => {
    await enableGa4();
    const orderId = await paidOrder();
    await dispatch();
    await refundSeen(orderId, PRICE);
    await db.refund.create({
      data: {
        clubId,
        orderId,
        amountMinor: PRICE,
        status: "completed",
        reason: "test",
        requestedAt: now,
        decidedAt: now,
        completedAt: now,
      },
    });
    await cycle();
    expect(refundValues()).toMatchObject([{ value: PRICE / 100 }]);
  });

  it("إعادة دفعة مكررة لا تمس بيعة الطلب", async () => {
    await enableGa4();
    const orderId = await paidOrder();
    await dispatch();
    await refundSeen(orderId, PRICE, "duplicate-payment");
    await cycle();
    expect(refundValues()).toEqual([]);
  });

  it("دورتان متزامنتان لا تُدرجان المال مرتين، وما فشل يحمله الحدث التالي", async () => {
    await enableGa4();
    const orderId = await paidOrder();
    await dispatch();
    await refundSeen(orderId, 100);
    await Promise.all([enqueueRefundConversions(db, now), enqueueRefundConversions(db, now)]);
    const where = { orderId, eventName: "refund" };
    expect(await db.trackingOutbox.count({ where })).toBe(1);
    await db.trackingOutbox.updateMany({ where, data: { status: "dead" } });
    await refundSeen(orderId, 250);
    await cycle();
    expect(refundValues()).toMatchObject([{ value: 2.5 }]);
  });

  it("جزئي ثانٍ والأول ينتظر الإعادة: لا مدى جديد حتى يُحسم", async () => {
    await enableGa4();
    const orderId = await paidOrder();
    await dispatch();
    await refundSeen(orderId, 100);
    await enqueueRefundConversions(db, now);
    await refundSeen(orderId, 250);
    expect(await enqueueRefundConversions(db, now)).toBe(0);
    await cycle();
    await cycle();
    expect(refundValues()).toMatchObject([{ value: 1 }, { value: 1.5 }]);
  });

  it("استرداد أُدرج بمعرّف النسخة السابقة لا يُرسل ثانية", async () => {
    await enableGa4();
    const orderId = await paidOrder();
    await dispatch();
    await db.trackingOutbox.updateMany({
      where: { orderId, eventName: "purchase" },
      data: { status: "sent" },
    });
    const row = await db.trackingOutbox.findFirstOrThrow({ where: { orderId } });
    await db.trackingOutbox.create({
      data: { ...row, id: randomUUID(), eventName: "refund", eventId: `refund.${orderId}` },
    });
    await refundSeen(orderId, PRICE);
    await cycle();
    expect(refundValues()).toEqual([]);
  });

  it("طلب لم يصل شراؤه إلى GA4 لا يُرسل له استرداد", async () => {
    await enableGa4();
    const orderId = await paidOrder(null);
    await dispatch();
    await refundSeen(orderId, PRICE);
    await cycle();
    expect(await db.trackingOutbox.count({ where: { eventName: "refund" } })).toBe(0);
  });
});
