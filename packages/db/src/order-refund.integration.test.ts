import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  bookServiceSlot,
  cancelServiceSlot,
  closeServiceEntitlement,
  createDb,
  getOrderDetail,
  recordFullRefund,
  REFUND_RECORDED_ACTION,
  resolvePaymentIncident,
  staffActor,
  type Db,
} from "./index";
import { createPlan, createTestClub, type TestProduct } from "./test-support/commerce-fixtures";
import {
  createDbClients,
  disconnectAll,
  failure,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "./test-support/commerce-orders";
import { INCIDENT_TIMES, incidentFixtures } from "./test-support/incident-fixtures";
import { legacyRenewal } from "./test-support/legacy-renewal";
import { resetCommerceTables, truncateSalesState } from "./test-support/reset-database";
import {
  buyService,
  createServiceProduct,
  createTestCoach,
  createTestSlot,
  TEST_OPEN_HOURS,
} from "./test-support/service-fixtures";
import { createTestStaff } from "./test-support/staff-fixtures";

/** تسجيل استرداد كلي لاشتراك النادي وباقة الخدمة (القرار 214): الحق يسقط في المعاملة نفسها، ولا مال يتحرك. */
const PRICE = 90_000;
const HOUR_MS = 3_600_000;
const RACERS = 8;
/** المدفوع في 16 يونيو بتوقيت الرياض ينتهي في 16 يوليو؛ والتجديد في 6 يوليو يحمل 10 أيام منه. */
const { firstPaid: FIRST_PAID, renewed: RENEWED } = INCIDENT_TIMES;
const NOW = new Date("2026-07-08T09:00:00Z");

let db: Db;
let racers: Db[];
let clubId: string;
let otherClubId: string;
let plan: TestProduct;
let swim: TestProduct;
let coachId: string;
let staffId: string;
let fixtures: ReturnType<typeof incidentFixtures>;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  racers = createDbClients(4);
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  otherClubId = await createTestClub(db);
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1 });
  swim = await createServiceProduct(db, clubId, PRICE, {
    category: "swimming",
    package: { kind: "sessions", sessions: 8, freeSessions: 0 },
    sessionMinutes: 60,
    validityDays: 60,
    private: false,
  });
  coachId = await createTestCoach(db, clubId, "swimming", FIRST_PAID);
  staffId = (await createTestStaff(db, clubId, { role: "manager" })).id;
  fixtures = incidentFixtures({ db, clubId, plan, priceMinor: PRICE, staffId });
});

beforeEach(async () => {
  await truncateSalesState(db);
  await db.$executeRaw`TRUNCATE service_slots, payment_incidents, refunds CASCADE`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await disconnectAll([db, ...racers]);
});

const input = (orderId: string, club = clubId) => ({
  orderId,
  clubId: club,
  refund: { reference: randomUUID(), reason: "طلب العميل الإلغاء" },
  actor: staffActor(staffId),
  now: NOW,
});
const refund = (orderId: string, client = db) => recordFullRefund(client, input(orderId));
const detail = (orderId: string) => getOrderDetail(db, clubId, orderId, NOW);
const auditOf = (entityId: string) =>
  db.auditLog.findMany({ where: { entityId, action: REFUND_RECORDED_ACTION } });

describe("استرداد اشتراك النادي", () => {
  it("يتوقف فورًا: الطلب مسترد بمبلغه ووقته، وصف الاشتراك كما هو، وسطر تدقيق بلا سبب ولا مرجع", async () => {
    const { orderId, membershipId } = await fixtures.buy(FIRST_PAID);
    const before = await db.membership.findUniqueOrThrow({ where: { id: membershipId } });
    expect((await detail(orderId))?.membership).toMatchObject({
      status: "active",
      refund: { own: "stops", returnsUntil: null, waitingStarts: false, heldShowsActive: false },
    });
    expect(unwrap(await refund(orderId))).toEqual({ orderId, removedMs: 0, cancelledBookings: 0 });
    const order = await db.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { refunds: true },
    });
    expect(order).toMatchObject({ status: "refunded", refundedAt: NOW });
    expect(order.refunds).toMatchObject([
      { amountMinor: PRICE, status: "completed", provider: "test_pay" },
    ]);
    expect((await detail(orderId))?.membership?.status).toBe("cancelled");
    expect(await db.membership.findUniqueOrThrow({ where: { id: membershipId } })).toEqual(before);
    const audits = await auditOf(orderId);
    expect(audits.map(({ data }) => data)).toEqual([{ membershipId, refundEffect: "stops" }]);
  });

  it("تجديد حلّ محل ساري: السابق يعود بنهايته الأصلية", async () => {
    const first = await fixtures.buy(FIRST_PAID);
    const renewal = await fixtures.buy(RENEWED);
    expect((await detail(renewal.orderId))?.membership?.refund).toMatchObject({
      own: "stops",
      returnsUntil: { year: 2026, month: 7, day: 16 },
    });
    unwrap(await refund(renewal.orderId));
    expect((await detail(first.orderId))?.membership).toMatchObject({
      status: "active",
      endsOn: { year: 2026, month: 7, day: 16 },
    });
  });

  it("السابق نفسه بعد تجديده: يُسجَّل، وأيامه تبقى في التجديد ويُكتب ذلك", async () => {
    const first = await fixtures.buy(FIRST_PAID);
    const renewal = await fixtures.buy(RENEWED);
    const before = (await detail(renewal.orderId))?.membership?.endsOn;
    unwrap(await refund(first.orderId));
    expect((await detail(renewal.orderId))?.membership).toMatchObject({
      status: "active",
      endsOn: before,
    });
    const [audit] = await auditOf(first.orderId);
    expect(audit?.data).toMatchObject({ refundEffect: "days_moved" });
  });

  it("بعده اشتراك مدفوع ينتظر دوره: مدته تُكتب كاملة من يوم التسجيل", async () => {
    const first = await fixtures.buy(FIRST_PAID);
    const waiting = await legacyRenewal(db, () => fixtures.buy(RENEWED));
    expect((await detail(first.orderId))?.membership?.refund.waitingStarts).toBe(true);
    unwrap(await refund(first.orderId));
    expect((await detail(waiting.orderId))?.membership).toMatchObject({
      storedStatus: "active",
      startsOn: { year: 2026, month: 7, day: 8 },
      endsOn: { year: 2026, month: 8, day: 8 },
    });
  });

  it("حادثة عكس على الطلب: «رجع المال» مرفوضة قبل التسجيل ومقبولة بعده", async () => {
    const { orderId } = await fixtures.buy(FIRST_PAID);
    const target = { orderId, incidentId: await fixtures.open(orderId) };
    const close = () => resolvePaymentIncident(db, fixtures.input(target, "money_returned", NOW));
    expect(failure(await close()).reason).toBe("incident.membership_still_open");
    unwrap(await refund(orderId));
    unwrap(await close());
  });

  it("بعد استرداد جزئي مسجَّل: يُكتب الباقي وحده", async () => {
    const { orderId } = await fixtures.buy(FIRST_PAID);
    await db.refund.create({
      data: {
        clubId,
        orderId,
        amountMinor: 1_000,
        status: "completed",
        reason: "جزئي",
        requestedAt: NOW,
        decidedAt: NOW,
        completedAt: NOW,
        provider: "test_pay",
        providerRefundId: "part-1",
      },
    });
    unwrap(await refund(orderId));
    const rows = await db.refund.findMany({ where: { orderId }, orderBy: { amountMinor: "asc" } });
    expect(rows.map(({ amountMinor }) => amountMinor)).toEqual([1_000, PRICE - 1_000]);
  });

  it("تسجيلات متزامنة: واحد يكتب. ونادٍ آخر لا يرى الطلب، وغير المدفوع يُرفض", async () => {
    const { orderId } = await fixtures.buy(FIRST_PAID);
    expect(failure(await recordFullRefund(db, input(orderId, otherClubId))).reason).toBe(
      "order.not_found",
    );
    const results = await Promise.all(
      Array.from({ length: RACERS }, (_, index) => refund(orderId, racers[index % racers.length])),
    );
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    const reasons = results.flatMap((result) => (result.ok ? [] : [result.error.reason]));
    expect(new Set(reasons)).toEqual(new Set(["refund.already_recorded"]));
    expect(await db.refund.count()).toBe(1);
    const pending = await fixtures.pending(NOW);
    expect(failure(await refund(pending.orderId)).reason).toBe("refund.nothing_paid");
  });

  it("استرداد وتجديد متزامنان: إما نُقلت الأيام قبل التسجيل، أو لم تُنقل", async () => {
    for (let round = 0; round < 4; round += 1) {
      await truncateSalesState(db);
      await db.$executeRaw`TRUNCATE refunds CASCADE`;
      const first = await fixtures.buy(FIRST_PAID);
      const [recorded, renewal] = await Promise.all([
        refund(first.orderId, racers[0]),
        fixtures.buy(NOW),
      ]);
      unwrap(recorded);
      const [audit] = await auditOf(first.orderId);
      const { carriedDays } = await db.membership.findUniqueOrThrow({
        where: { id: renewal.membershipId },
      });
      const moved = (audit?.data as { refundEffect: string }).refundEffect === "days_moved";
      expect(carriedDays > 0).toBe(moved);
    }
  });
});

describe("استرداد باقة الخدمة", () => {
  async function booked(phone = 3) {
    const owner = await buyService(db, swim, testPhone(phone), FIRST_PAID);
    const startsAt = new Date(NOW.getTime() + (48 + (phone % 10) * 2) * HOUR_MS);
    const slotId = await createTestSlot(db, { clubId, coachId, startsAt, now: FIRST_PAID });
    unwrap(
      await bookServiceSlot(db, {
        clubId,
        entitlementId: owner.entitlementId,
        slotId,
        by: { kind: "staff", actor: staffActor(staffId) },
        facilityHours: TEST_OPEN_HOURS,
        now: NOW,
      }),
    );
    return { ...owner, slotId };
  }

  it("تُغلق الباقة بسبب الاسترداد، ويُلغى الموعد القادم ويخلو مقعده", async () => {
    const { orderId, entitlementId, slotId } = await booked();
    expect(unwrap(await refund(orderId))).toMatchObject({ cancelledBookings: 1 });
    expect(await db.serviceEntitlement.findUniqueOrThrow({ where: { orderId } })).toMatchObject({
      status: "closed",
      closedReason: "refunded",
    });
    expect((await db.serviceSlot.findUniqueOrThrow({ where: { id: slotId } })).bookedCount).toBe(0);
    expect((await auditOf(orderId)).map(({ data }) => data)).toEqual([
      { entitlementId, cancelledBookings: 1 },
    ]);
  });

  it("استرداد يزاحمه حجز وإلغاء: الباقة تُغلق، ولا حجز حيّ ولا مقعد محجوز", async () => {
    for (let round = 0; round < 5; round += 1) {
      const { orderId, entitlementId, slotId } = await booked(10 + round);
      const actor = staffActor(staffId);
      const startsAt = new Date(NOW.getTime() + 72 * HOUR_MS + round * 2 * HOUR_MS);
      const next = await createTestSlot(db, { clubId, coachId, startsAt, now: FIRST_PAID });
      const [recorded] = await Promise.all([
        refund(orderId, racers[0]),
        bookServiceSlot(racers[1] ?? db, {
          clubId,
          entitlementId,
          slotId: next,
          by: { kind: "staff", actor },
          facilityHours: TEST_OPEN_HOURS,
          now: NOW,
        }),
        cancelServiceSlot(racers[2] ?? db, { clubId, slotId, actor, now: NOW }),
      ]);
      unwrap(recorded);
      expect(await db.serviceBooking.count({ where: { entitlementId, status: "booked" } })).toBe(0);
      const slots = await db.serviceSlot.findMany({ where: { id: { in: [slotId, next] } } });
      expect(slots.map(({ bookedCount }) => bookedCount)).toEqual([0, 0]);
    }
  });

  it("باقة أغلقها الموظف من قبل: الاسترداد يُسجَّل ولا يتغير سبب إغلاقها", async () => {
    const { orderId } = await buyService(db, swim, testPhone(3), FIRST_PAID);
    const actor = staffActor(staffId);
    unwrap(
      await closeServiceEntitlement(db, {
        orderId,
        clubId,
        reason: "staff_closed",
        actor,
        now: NOW,
      }),
    );
    unwrap(await refund(orderId));
    const { closedReason } = await db.serviceEntitlement.findUniqueOrThrow({ where: { orderId } });
    expect(closedReason).toBe("staff_closed");
  });

  it("رقم استرداد مستعمل: يُرفض، والباقة والموعد والطلب كما كانت", async () => {
    const { orderId, slotId } = await booked();
    const { orderId: other } = await fixtures.buy(FIRST_PAID);
    const used = input(other);
    unwrap(await recordFullRefund(db, used));
    const again = await recordFullRefund(db, { ...input(orderId), refund: used.refund });
    expect(failure(again).reason).toBe("refund.reference_used");
    expect((await db.serviceEntitlement.findUniqueOrThrow({ where: { orderId } })).status).toBe(
      "active",
    );
    expect((await db.serviceSlot.findUniqueOrThrow({ where: { id: slotId } })).bookedCount).toBe(1);
    expect((await db.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("fulfilled");
  });
});
