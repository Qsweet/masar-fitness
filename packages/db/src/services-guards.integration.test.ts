import { CONSENT_VERSION, type ServiceOfferTerms } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { enqueueCrmEvents, readCrmPayload } from "./crm";
import { resolvePaymentIncident } from "./orders-admin/resolve-incident";
import {
  bookServiceSlot,
  cancelServiceSlot,
  closeServiceEntitlement,
  createDb,
  createOrder,
  isPrivateServiceOrder,
  loadPurchaseContext,
  markOrderPaid,
  recordOrderTracking,
  saveIntegration,
  type Db,
} from "./index";
import { createPlan, createTestClub, type TestProduct } from "./test-support/commerce-fixtures";
import {
  failure,
  orderInput,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "./test-support/commerce-orders";
import { resetCommerceTables, truncateSalesState } from "./test-support/reset-database";
import {
  TEST_OPEN_HOURS,
  buyService,
  createServiceProduct,
  createTestCoach,
  createTestSlot,
  placeServiceOrder,
  servicePayment,
  type PaidService,
} from "./test-support/service-fixtures";
import { createTestStaff } from "./test-support/staff-fixtures";

/** القرار 173: إغلاق الحق وتحرير المواعيد، وحواجز الحادثة والتتبع ونظام علاقات العملاء. قيم اختبار. */
const PRICE = 95_000;
const HOUR_MS = 3_600_000;
const PAID_AT = new Date("2027-01-10T06:00:00Z");
const NOW = new Date("2027-01-10T07:00:00Z");
const SEALED = "v1.aXY.dGFn.Y2lwaGVy";
const REHAB: ServiceOfferTerms = {
  category: "rehab",
  package: { kind: "sessions", sessions: 8 },
  validityDays: 45,
  sessionMinutes: 45,
  private: true,
};
const SWIM: ServiceOfferTerms = { ...REHAB, category: "swimming", private: false };

let db: Db;
let clubId: string;
let staffActor: `staff:${string}`;
let staffId: string;
let rehab: TestProduct;
let swim: TestProduct;
let plan: TestProduct;
let coachId: string;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  staffId = (await createTestStaff(db, clubId, { role: "owner" })).id;
  staffActor = `staff:${staffId}`;
  rehab = await createServiceProduct(db, clubId, PRICE, REHAB);
  swim = await createServiceProduct(db, clubId, PRICE, SWIM);
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1 });
  coachId = await createTestCoach(db, clubId, "rehab", PAID_AT);
});

beforeEach(async () => {
  await truncateSalesState(db);
  await db.$executeRaw`TRUNCATE service_slots, crm_outbox, tracking_outbox, order_tracking,
    tracking_integrations, payment_incidents CASCADE`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

function slotIn(hours: number, capacity = 2): Promise<string> {
  const startsAt = new Date(NOW.getTime() + hours * HOUR_MS);
  return createTestSlot(db, { clubId, coachId, startsAt, capacity, now: PAID_AT });
}

function book(owner: PaidService, slotId: string, now = NOW) {
  const by = { kind: "staff", actor: staffActor } as const;
  const entitlementId = owner.entitlementId;
  return bookServiceSlot(db, {
    clubId,
    entitlementId,
    slotId,
    by,
    facilityHours: TEST_OPEN_HOURS,
    now,
  });
}

function close(owner: PaidService, now = NOW) {
  const input = {
    orderId: owner.orderId,
    clubId,
    reason: "refunded",
    actor: staffActor,
    now,
  } as const;
  return closeServiceEntitlement(db, input);
}

function slotRow(id: string) {
  return db.serviceSlot.findUniqueOrThrow({ where: { id } });
}

describe("إغلاق الحق وتحرير المواعيد", () => {
  it("الإغلاق يلغي الحجوزات القادمة ويحرّر مقاعدها، ويبقي ما بدأ، وهو نهائي", async () => {
    const owner = await buyService(db, rehab, testPhone(1), PAID_AT);
    const past = await slotIn(1);
    const upcoming = await slotIn(48);
    unwrap(await book(owner, past));
    unwrap(await book(owner, upcoming));
    const later = new Date(NOW.getTime() + 2 * HOUR_MS);
    expect(unwrap(await close(owner, later))).toMatchObject({
      cancelledBookings: 1,
      replayed: false,
    });
    expect((await slotRow(upcoming)).bookedCount).toBe(0);
    expect((await slotRow(past)).bookedCount).toBe(1);
    expect(unwrap(await close(owner, later)).replayed).toBe(true);
    expect(failure(await book(owner, await slotIn(72), later)).reason).toBe(
      "booking.entitlement_not_active",
    );
    const cancelled = await db.serviceBooking.findFirstOrThrow({ where: { slotId: upcoming } });
    expect(cancelled).toMatchObject({ status: "cancelled", cancelReason: "entitlement_closed" });
  });

  it("حق معلّق لا يُغلق من هنا، وحق نادٍ آخر لا يُرى", async () => {
    const orderId = await placeServiceOrder(db, rehab, testPhone(2), NOW);
    const pending = { orderId, entitlementId: "", customerId: "" };
    expect(failure(await close(pending)).reason).toBe("service_entitlement.not_active");
    const owner = await buyService(db, rehab, testPhone(1), PAID_AT);
    const otherClub = await createTestClub(db);
    const foreign = await closeServiceEntitlement(db, {
      orderId: owner.orderId,
      clubId: otherClub,
      reason: "staff_closed",
      actor: staffActor,
      now: NOW,
    });
    expect(failure(foreign).reason).toBe("service_entitlement.not_found");
  });

  it("إلغاء الموعد يعيد الجلسات إلى أصحابها، ولا يُلغى موعد بدأ", async () => {
    const first = await buyService(db, rehab, testPhone(1), PAID_AT);
    const second = await buyService(db, rehab, testPhone(2), PAID_AT);
    const slotId = await slotIn(24);
    unwrap(await book(first, slotId));
    unwrap(await book(second, slotId));
    const input = { clubId, slotId, actor: staffActor };
    const started = new Date(NOW.getTime() + 24 * HOUR_MS);
    expect(failure(await cancelServiceSlot(db, { ...input, now: started })).reason).toBe(
      "slot.already_started",
    );
    expect(unwrap(await cancelServiceSlot(db, { ...input, now: NOW }))).toMatchObject({
      cancelledBookings: 2,
    });
    expect(unwrap(await cancelServiceSlot(db, { ...input, now: NOW })).replayed).toBe(true);
    const booked = await db.serviceEntitlement.findMany({ select: { sessionsBooked: true } });
    expect(booked.map((row) => row.sessionsBooked)).toEqual([0, 0]);
    expect(failure(await book(first, slotId)).reason).toBe("booking.slot_not_open");
  });

  it("طلب استُرد كله لا يُحجز عليه حتى لو نُسي إغلاق حقه (سدّ القاعدة)", async () => {
    const owner = await buyService(db, rehab, testPhone(1), PAID_AT);
    await db.$executeRaw`UPDATE orders SET status = 'refunded', refunded_at = now() WHERE id = ${owner.orderId}::uuid`;
    expect(failure(await book(owner, await slotIn(24))).reason).toBe(
      "booking.entitlement_not_active",
    );
  });
});

describe("حادثة الدفع المعكوسة", () => {
  it("«رجع المال» مرفوضة والحق مفتوح، ومقبولة بعد إغلاقه", async () => {
    const owner = await buyService(db, rehab, testPhone(1), PAID_AT);
    const incident = await db.paymentIncident.create({
      data: { clubId, orderId: owner.orderId, kind: "provider_reversed", data: {}, openedAt: NOW },
    });
    const resolve = () =>
      resolvePaymentIncident(db, {
        orderId: owner.orderId,
        incidentId: incident.id,
        clubId,
        outcome: "money_returned",
        note: "راجعت لوحة المزوّد",
        actor: staffActor,
        now: NOW,
      });
    expect(failure(await resolve()).reason).toBe("incident.service_entitlement_open");
    unwrap(await close(owner));
    unwrap(await resolve());
  });
});

describe("الخدمة الخاصة لا يخرج اسمها", () => {
  async function trackedPaidOrder(service: TestProduct, mobile: string): Promise<string> {
    const orderId = await placeServiceOrder(db, service, mobile, PAID_AT);
    await recordOrderTracking(db, {
      orderId,
      consent: { analytics: true, ads: true, version: CONSENT_VERSION, at: PAID_AT },
      firstTouch: null,
      lastTouch: null,
      gaClientId: "123.456",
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
      now: PAID_AT,
    });
    const payment = servicePayment(PRICE);
    unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: PAID_AT }));
    return orderId;
  }

  it("لا تحويل شراء للمنصات ولا حمولة له؛ والخدمة العامة تُرسل كغيرها", async () => {
    unwrap(
      await saveIntegration(db, {
        clubId,
        provider: "meta",
        enabled: true,
        config: { pixelId: "1234567890", sendHashedPhone: true },
        testEventCode: null,
        secret: { kind: "set", sealed: SEALED, last4: "abcd" },
        staffId,
        actor: staffActor,
        now: PAID_AT,
      }),
    );
    const privateOrder = await trackedPaidOrder(rehab, testPhone(1));
    const publicOrder = await trackedPaidOrder(swim, testPhone(2));
    expect(await isPrivateServiceOrder(db, privateOrder)).toBe(true);
    expect(await isPrivateServiceOrder(db, publicOrder)).toBe(false);
    expect(await db.trackingOutbox.count({ where: { orderId: privateOrder } })).toBe(0);
    expect(await db.trackingOutbox.count({ where: { orderId: publicOrder } })).toBe(1);
    expect(await loadPurchaseContext(db, privateOrder)).toBeNull();
    expect(await loadPurchaseContext(db, publicOrder)).not.toBeNull();
  });
});

describe("طابور نظام علاقات العملاء", () => {
  it("طلبات الخدمات لا تُدرج حتى يُفتح علمها، والاشتراك يُدرج دائمًا", async () => {
    const service = await buyService(db, rehab, testPhone(1), PAID_AT);
    const input = orderInput(plan.slug, PRICE, { buyer: testBuyer(testPhone(2)), now: PAID_AT });
    const membership = unwrap(await createOrder(db, input)).orderId;
    const payment = servicePayment(PRICE);
    unwrap(
      await markOrderPaid(db, { orderId: membership, payment, actor: "provider", now: PAID_AT }),
    );
    const queued = async () =>
      (await db.crmOutbox.findMany({ where: { event: "order.paid" } })).map((row) => row.entityId);
    expect(await enqueueCrmEvents(db, NOW)).toBe(1);
    expect(await queued()).toEqual([membership]);
    expect(await enqueueCrmEvents(db, NOW, { includeServices: true })).toBe(1);
    expect((await queued()).sort()).toEqual([membership, service.orderId].sort());
  });

  it("حمولة الخدمة الخاصة باسم عام بلا معرّفها، والعامة باسمها", async () => {
    const hidden = await buyService(db, rehab, testPhone(1), PAID_AT);
    const open = await buyService(db, swim, testPhone(2), PAID_AT);
    const payload = async (orderId: string) =>
      JSON.stringify(await readCrmPayload(db, { event: "order.paid", entityId: orderId }));
    const privatePayload = await payload(hidden.orderId);
    expect(privatePayload).toContain('"slug":"private-service"');
    expect(privatePayload).not.toContain(rehab.slug);
    expect(privatePayload).not.toContain("خدمة اختبار");
    expect(privatePayload).toContain('"membership":null');
    expect(await payload(open.orderId)).toContain(swim.slug);
  });
});
