import type { ServiceOfferTerms } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  bookServiceSlot,
  cancelServiceBooking,
  createDb,
  findServiceEntitlement,
  listBookableSlots,
  markServiceAttendance,
  type BookingActor,
  type Db,
} from "./index";
import { createTestClub, type TestProduct } from "./test-support/commerce-fixtures";
import { failure, testDatabaseUrl, testPhone, unwrap } from "./test-support/commerce-orders";
import { resetCommerceTables, truncateSalesState } from "./test-support/reset-database";
import {
  TEST_OPEN_HOURS,
  TEST_STAFF_ACTOR,
  buyService,
  createServiceProduct,
  createTestCoach,
  createTestSlot,
  placeServiceOrder,
  type PaidService,
} from "./test-support/service-fixtures";

/** القرار 173: الحجز على حق خدمة. كل الأرقام قيم اختبار. */
const PRICE = 65_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** الأحد 10 يناير 2027، 09:00 بتوقيت الرياض. */
const PAID_AT = new Date("2027-01-10T06:00:00Z");
const NOW = new Date("2027-01-10T07:00:00Z");
const STAFF: BookingActor = { kind: "staff", actor: TEST_STAFF_ACTOR };
const TWO_SESSIONS: ServiceOfferTerms = {
  category: "personal_training",
  package: { kind: "sessions", sessions: 2 },
  validityDays: 30,
  sessionMinutes: 60,
  private: false,
};
const PERIOD: ServiceOfferTerms = {
  category: "personal_training",
  package: { kind: "period", daysPerWeek: 2 },
  validityDays: 30,
  sessionMinutes: 60,
  private: false,
};

let db: Db;
let clubId: string;
let pack: TestProduct;
let period: TestProduct;
let coachId: string;
let buyer: PaidService;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  pack = await createServiceProduct(db, clubId, PRICE, TWO_SESSIONS);
  period = await createServiceProduct(db, clubId, PRICE, PERIOD);
  coachId = await createTestCoach(db, clubId, "personal_training", PAID_AT);
});

beforeEach(async () => {
  await truncateSalesState(db);
  await db.$executeRaw`TRUNCATE service_slots CASCADE`;
  buyer = await buyService(db, pack, testPhone(1), PAID_AT);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

/** موعد بعد `hours` ساعة من الآن. */
function slotIn(hours: number, capacity = 1): Promise<string> {
  const startsAt = new Date(NOW.getTime() + hours * HOUR_MS);
  return createTestSlot(db, { clubId, coachId, startsAt, capacity, now: PAID_AT });
}

function book(owner: PaidService, slotId: string, now = NOW, by: BookingActor = STAFF) {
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

function customer(owner: PaidService): BookingActor {
  return { kind: "customer", customerId: owner.customerId };
}

async function counters(owner: PaidService, slotId: string) {
  const entitlement = await db.serviceEntitlement.findUniqueOrThrow({
    where: { id: owner.entitlementId },
  });
  const slot = await db.serviceSlot.findUniqueOrThrow({ where: { id: slotId } });
  return { sessionsBooked: entitlement.sessionsBooked, bookedCount: slot.bookedCount };
}

describe("الحجز", () => {
  it("يحجز موعدًا: تنقص الجلسات الباقية ويمتلئ المقعد ويختفي من المعروض", async () => {
    const slotId = await slotIn(24);
    const window = {
      clubId,
      category: "personal_training",
      from: NOW,
      until: new Date(NOW.getTime() + 7 * DAY_MS),
      facilityHours: TEST_OPEN_HOURS,
    } as const;
    expect((await listBookableSlots(db, window)).map((slot) => slot.id)).toEqual([slotId]);
    unwrap(await book(buyer, slotId, NOW, customer(buyer)));
    expect(await counters(buyer, slotId)).toEqual({ sessionsBooked: 1, bookedCount: 1 });
    expect(await findServiceEntitlement(db, buyer.orderId, NOW)).toMatchObject({
      state: "active",
      sessionsUsed: 0,
      sessionsReserved: 1,
      sessionsRemaining: 1,
    });
    expect(await listBookableSlots(db, window)).toEqual([]);
  });

  it("لا حجز فوق الجلسات الباقية", async () => {
    unwrap(await book(buyer, await slotIn(24)));
    unwrap(await book(buyer, await slotIn(48)));
    expect(failure(await book(buyer, await slotIn(72))).reason).toBe("booking.no_sessions_left");
  });

  it("لا حجز فوق طاقة الموعد", async () => {
    const other = await buyService(db, pack, testPhone(2), PAID_AT);
    const slotId = await slotIn(24);
    unwrap(await book(buyer, slotId));
    expect(failure(await book(other, slotId)).reason).toBe("booking.slot_full");
    expect(await counters(other, slotId)).toEqual({ sessionsBooked: 0, bookedCount: 1 });
  });

  it("لا حجز لموعد يبدأ عند نهاية الصلاحية أو بعدها، ولا على حق انتهى", async () => {
    const validUntil = new Date(PAID_AT.getTime() + 30 * DAY_MS);
    const atEnd = await createTestSlot(db, { clubId, coachId, startsAt: validUntil, now: PAID_AT });
    expect(failure(await book(buyer, atEnd)).reason).toBe("booking.after_validity");
    const afterEnd = new Date(validUntil.getTime() + HOUR_MS);
    const late = await createTestSlot(db, {
      clubId,
      coachId,
      startsAt: new Date(afterEnd.getTime() + DAY_MS),
      now: PAID_AT,
    });
    expect(failure(await book(buyer, late, afterEnd)).reason).toBe("booking.entitlement_expired");
  });

  it("لا حجز على حق لم يُدفع طلبه، ولا لموعد بدأ", async () => {
    const orderId = await placeServiceOrder(db, pack, testPhone(3), NOW);
    const pending = await db.serviceEntitlement.findUniqueOrThrow({ where: { orderId } });
    const unpaid = { orderId, entitlementId: pending.id, customerId: pending.customerId };
    const slotId = await slotIn(24);
    expect(failure(await book(unpaid, slotId)).reason).toBe("booking.entitlement_not_active");
    const started = new Date(NOW.getTime() + 24 * HOUR_MS);
    expect(failure(await book(buyer, slotId, started)).reason).toBe("booking.slot_started");
  });

  it("العميل لا يحجز موعدين متداخلين ولا الموعد نفسه مرتين", async () => {
    const second = await createTestCoach(db, clubId, "personal_training", PAID_AT);
    const first = await slotIn(24, 2);
    const startsAt = new Date(NOW.getTime() + 24 * HOUR_MS + HOUR_MS / 2);
    const overlapping = await createTestSlot(db, {
      clubId,
      coachId: second,
      startsAt,
      now: PAID_AT,
    });
    unwrap(await book(buyer, first));
    expect(failure(await book(buyer, overlapping)).reason).toBe("booking.customer_overlap");
    expect(failure(await book(buyer, first)).reason).toBe("booking.customer_overlap");
  });

  it("عميل لا يحجز على حق غيره", async () => {
    const other = await buyService(db, pack, testPhone(2), PAID_AT);
    const stolen = await book(buyer, await slotIn(24), NOW, customer(other));
    expect(failure(stolen).reason).toBe("booking.entitlement_not_found");
  });

  it("حادثة دفع معكوسة مفتوحة تمنع الحجز الجديد", async () => {
    await db.paymentIncident.create({
      data: { clubId, orderId: buyer.orderId, kind: "provider_reversed", data: {}, openedAt: NOW },
    });
    expect(failure(await book(buyer, await slotIn(24))).reason).toBe(
      "booking.payment_under_review",
    );
  });

  it("باقة المدة: موعد في اليوم، ويومان في الأسبوع، والأسبوع التالي مفتوح", async () => {
    const owner = await buyService(db, period, testPhone(4), PAID_AT);
    // الأحد 10 والاثنين 11 والثلاثاء 12 يناير، ثم الأحد 17
    unwrap(await book(owner, await slotIn(2)));
    expect(failure(await book(owner, await slotIn(4))).reason).toBe("booking.daily_limit");
    unwrap(await book(owner, await slotIn(26)));
    expect(failure(await book(owner, await slotIn(50))).reason).toBe("booking.weekly_limit");
    unwrap(await book(owner, await slotIn(7 * 24 + 2)));
  });
});

describe("الإلغاء والحضور (القرار 174)", () => {
  const cancel = (bookingId: string, reason: "staff" | "club", now = NOW) =>
    cancelServiceBooking(db, { clubId, bookingId, reason, actor: TEST_STAFF_ACTOR, now });
  const validUntil = async (owner: PaidService) =>
    (await db.serviceEntitlement.findUniqueOrThrow({ where: { id: owner.entitlementId } }))
      .validUntil;

  it("استثناء الموظف يعيد الجلسة والمقعد بسطر تدقيق، ولا يمدّ الصلاحية، والإعادة بلا كتابة ثانية", async () => {
    const slotId = await slotIn(24);
    const { bookingId } = unwrap(await book(buyer, slotId));
    const before = await validUntil(buyer);
    expect(unwrap(await cancel(bookingId, "staff"))).toEqual({
      replayed: false,
      validityExtended: false,
    });
    expect(unwrap(await cancel(bookingId, "staff")).replayed).toBe(true);
    expect(await counters(buyer, slotId)).toEqual({ sessionsBooked: 0, bookedCount: 0 });
    expect(await validUntil(buyer)).toEqual(before);
    const audit = await db.auditLog.findMany({ where: { action: "service_booking_cancelled" } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actor: TEST_STAFF_ACTOR, entityId: buyer.orderId });
    expect(audit[0]?.data).toMatchObject({ bookingId, reason: "staff" });
    // المقعد عاد: عميل آخر يحجزه
    const other = await buyService(db, pack, testPhone(2), PAID_AT);
    unwrap(await book(other, slotId));
  });

  it("لا مسار لإلغاء العميل: لا دالة ولا سبب «عميل» في القاعدة", async () => {
    const { bookingId } = unwrap(await book(buyer, await slotIn(24), NOW, customer(buyer)));
    await expect(
      db.$executeRaw`UPDATE service_bookings SET status = 'cancelled', cancelled_at = ${NOW},
        cancel_reason = 'customer' WHERE id = ${bookingId}::uuid`,
    ).rejects.toThrow(/service_bookings_cancel_reason_listed/);
  });

  it("إلغاء النادي قرب نهاية الصلاحية: الجلسة تعود والصلاحية تُمدّ أسبوعًا بعد الحصة ليُحجز البديل", async () => {
    const end = new Date(PAID_AT.getTime() + 30 * DAY_MS);
    const startsAt = new Date(end.getTime() - 2 * HOUR_MS);
    const slotId = await createTestSlot(db, { clubId, coachId, startsAt, now: PAID_AT });
    const { bookingId } = unwrap(await book(buyer, slotId));
    const later = new Date(startsAt.getTime() - HOUR_MS);
    expect(unwrap(await cancel(bookingId, "club", later)).validityExtended).toBe(true);
    const extended = new Date(startsAt.getTime() + 7 * DAY_MS);
    expect(await validUntil(buyer)).toEqual(extended);
    expect(await counters(buyer, slotId)).toEqual({ sessionsBooked: 0, bookedCount: 0 });
    // موعد بديل بعد النهاية الأصلية وقبل الجديدة يُحجز
    const replacement = new Date(end.getTime() + DAY_MS);
    const substitute = await createTestSlot(db, {
      clubId,
      coachId,
      startsAt: replacement,
      now: later,
    });
    unwrap(await book(buyer, substitute, new Date(end.getTime() + HOUR_MS)));
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "service_entitlement_validity_extended" },
    });
    expect(audit.data).toMatchObject({ from: end.toISOString(), to: extended.toISOString() });
  });

  it("إلغاء النادي والصلاحية بعيدة: الجلسة تعود بلا تمديد", async () => {
    const { bookingId } = unwrap(await book(buyer, await slotIn(24)));
    const before = await validUntil(buyer);
    expect(unwrap(await cancel(bookingId, "club")).validityExtended).toBe(false);
    expect(await validUntil(buyer)).toEqual(before);
  });

  it("الحضور والغياب يستهلكان الجلسة، ويُصحَّحان، ولا يُلغيان بعدها", async () => {
    const slotId = await slotIn(24);
    const { bookingId } = unwrap(await book(buyer, slotId));
    const mark = { clubId, bookingId, actor: TEST_STAFF_ACTOR };
    const early = await markServiceAttendance(db, { ...mark, mark: "attended", now: NOW });
    expect(failure(early).reason).toBe("booking.not_started");
    const after = new Date(NOW.getTime() + 25 * HOUR_MS);
    unwrap(await markServiceAttendance(db, { ...mark, mark: "attended", now: after }));
    unwrap(await markServiceAttendance(db, { ...mark, mark: "no_show", now: after }));
    expect(await findServiceEntitlement(db, buyer.orderId, after)).toMatchObject({
      sessionsUsed: 1,
      sessionsReserved: 0,
      sessionsRemaining: 1,
    });
    expect(failure(await cancel(bookingId, "staff", after)).reason).toBe("booking.not_cancellable");
    expect(failure(await cancel(bookingId, "club", after)).reason).toBe("booking.not_cancellable");
  });
});
