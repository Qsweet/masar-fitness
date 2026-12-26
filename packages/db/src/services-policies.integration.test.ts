import type { ServiceCategory, ServiceOfferTerms } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  bookServiceSlot,
  cancelServiceSlot,
  createDb,
  createServiceSlot,
  listBookableSlots,
  replaceSlotCoach,
  saveServiceCoach,
  setCoachWeeklyHours,
  setServiceLessonWindow,
  type Db,
} from "./index";
import { createTestClub, type TestProduct } from "./test-support/commerce-fixtures";
import { failure, testDatabaseUrl, testPhone, unwrap } from "./test-support/commerce-orders";
import { resetCommerceTables, truncateSalesState } from "./test-support/reset-database";
import {
  TEST_OPEN_HOURS,
  TEST_PUBLISHED_HOURS,
  TEST_STAFF_ACTOR,
  buyService,
  createServiceProduct,
  createTestCoach,
  createTestSlot,
} from "./test-support/service-fixtures";

/**
 * القرار 174: ساعات الحصص والمرفق، ونافذة مدرب تعبر منتصف الليل، وسقف الطاقة، وتبديل المدرب، وإلغاء النادي
 * لموعد. الساعات المنشورة هنا هي المنشورة في الموقع، ونوافذ الحصص نوافذ المالك (بلا صف للنادي).
 */
const PRICE = 65_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** السبت 9 يناير 2027، 09:00 بتوقيت الرياض. */
const NOW = new Date("2027-01-09T06:00:00Z");
const staff = { actor: TEST_STAFF_ACTOR, now: NOW } as const;
const PACK: ServiceOfferTerms = {
  category: "personal_training",
  package: { kind: "sessions", sessions: 4 },
  validityDays: 14,
  sessionMinutes: 60,
  private: false,
};

let db: Db;
let clubId: string;
let pack: TestProduct;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  pack = await createServiceProduct(db, clubId, PRICE, PACK);
});

beforeEach(async () => {
  await truncateSalesState(db);
  await db.$executeRaw`TRUNCATE service_bookings, service_slots, service_coach_exceptions,
    service_coach_hours, service_coaches, service_lesson_windows CASCADE`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

/** مدرب بساعات المالك: كل يوم 08:00-01:00 عابرةً منتصف الليل. بلا نافذة حصص خاصة بالنادي. */
async function ownerHoursCoach(category: ServiceCategory): Promise<string> {
  const name = { ar: "مدرب", en: "Coach" };
  const { coachId } = unwrap(
    await saveServiceCoach(db, { clubId, crmUserId: null, name, category, active: true, ...staff }),
  );
  const windows = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    startMinute: 8 * 60,
    endMinute: 25 * 60,
  }));
  unwrap(await setCoachWeeklyHours(db, { clubId, coachId, windows, ...staff }));
  return coachId;
}

/** موعد ساعة بوقت الرياض في يوم من يناير 2027 (الأحد 10، الجمعة 15). */
function at(day: number, time: string): Date {
  return new Date(`2027-01-${String(day).padStart(2, "0")}T${time}:00+03:00`);
}

function create(
  coachId: string,
  startsAt: Date,
  capacity = 1,
  facilityHours = TEST_PUBLISHED_HOURS,
) {
  const endsAt = new Date(startsAt.getTime() + HOUR_MS);
  return createServiceSlot(db, {
    clubId,
    coachId,
    startsAt,
    endsAt,
    capacity,
    facilityHours,
    ...staff,
  });
}

describe("ساعات الحصص والمرفق", () => {
  it("السباحة: 13:00-22:00، والجمعة داخل ساعات المسبح 15:00-21:00", async () => {
    const coachId = await ownerHoursCoach("swimming");
    unwrap(await create(coachId, at(10, "13:00")));
    unwrap(await create(coachId, at(10, "21:00")));
    for (const start of [at(10, "12:00"), at(10, "21:30"), at(15, "14:00"), at(15, "20:30")]) {
      expect(failure(await create(coachId, start)).reason).toBe("slot.outside_venue_hours");
    }
    unwrap(await create(coachId, at(15, "15:00")));
    unwrap(await create(coachId, at(15, "20:00")));
  });

  it("بقية المدربين 08:00-01:00: موعد بعد منتصف الليل من نافذة اليوم السابق", async () => {
    const coachId = await ownerHoursCoach("personal_training");
    unwrap(await create(coachId, at(10, "08:00")));
    unwrap(await create(coachId, at(10, "23:30")));
    unwrap(await create(coachId, at(12, "00:00")));
    expect(failure(await create(coachId, at(13, "00:30"))).reason).toBe("slot.outside_venue_hours");
    expect(failure(await create(coachId, at(10, "07:00"))).reason).toBe("slot.outside_venue_hours");
    // بعد منتصف ليل الجمعة النادي مغلق (يغلق 00:00)
    expect(failure(await create(coachId, at(16, "00:00"))).reason).toBe("slot.outside_venue_hours");
  });

  it("نافذة حصص الفئة تُضبط للنادي فتغلب نافذة المالك، وتعود بحذفها", async () => {
    const coachId = await ownerHoursCoach("swimming");
    const window = { startMinute: 16 * 60, endMinute: 20 * 60 };
    const set = { clubId, category: "swimming", ...staff } as const;
    unwrap(await setServiceLessonWindow(db, { ...set, window }));
    expect(failure(await create(coachId, at(10, "13:00"))).reason).toBe("slot.outside_venue_hours");
    unwrap(await create(coachId, at(10, "16:00")));
    const bad = { startMinute: 600, endMinute: 600 };
    expect(failure(await setServiceLessonWindow(db, { ...set, window: bad })).reason).toBe(
      "service_settings.lesson_window_invalid",
    );
    unwrap(await setServiceLessonWindow(db, { ...set, window: null }));
    unwrap(await create(coachId, at(10, "13:00")));
  });

  it("موعد صار خارج الساعات المنشورة (فترة مغلق) لا يُعرض ولا يُحجز", async () => {
    const coachId = await ownerHoursCoach("personal_training");
    const slotId = unwrap(await create(coachId, at(10, "10:00"))).slotId;
    const owner = await buyService(db, pack, testPhone(1), NOW);
    const range = { clubId, category: "personal_training", from: NOW } as const;
    const query = { ...range, until: new Date(NOW.getTime() + 7 * DAY_MS) };
    const published = { ...query, facilityHours: TEST_PUBLISHED_HOURS };
    expect((await listBookableSlots(db, published)).map((slot) => slot.id)).toEqual([slotId]);
    const empty = { opens: "", closes: "" };
    const area = { satThu: empty, fri: empty };
    const holiday = { name: { ar: "عيد", en: "Eid" }, from: "2027-01-10", to: "2027-01-10" };
    const closed = {
      ...TEST_PUBLISHED_HOURS,
      specials: [{ ...holiday, closed: true, gym: area, pool: area }],
    };
    expect(await listBookableSlots(db, { ...query, facilityHours: closed })).toEqual([]);
    const booking = { clubId, entitlementId: owner.entitlementId, slotId, now: NOW };
    const by = { kind: "customer", customerId: owner.customerId } as const;
    const refused = await bookServiceSlot(db, { ...booking, by, facilityHours: closed });
    expect(failure(refused).reason).toBe("booking.outside_venue_hours");
    unwrap(await bookServiceSlot(db, { ...booking, by, facilityHours: TEST_PUBLISHED_HOURS }));
  });
});

describe("الطاقة", () => {
  it("يحددها المشغّل لكل موعد حتى 35، وما فوقها مرفوض، والحجز يُغلق عند الاكتمال", async () => {
    const coachId = await ownerHoursCoach("personal_training");
    expect(failure(await create(coachId, at(10, "10:00"), 36)).reason).toBe(
      "slot.capacity_invalid",
    );
    expect(failure(await create(coachId, at(10, "10:00"), 0)).reason).toBe("slot.capacity_invalid");
    const slotId = unwrap(await create(coachId, at(10, "10:00"), 35)).slotId;
    const full = unwrap(await create(coachId, at(10, "12:00"), 1)).slotId;
    const [first, second] = [
      await buyService(db, pack, testPhone(1), NOW),
      await buyService(db, pack, testPhone(2), NOW),
    ];
    const book = (entitlementId: string, id: string) =>
      bookServiceSlot(db, {
        ...{ clubId, entitlementId, slotId: id, now: NOW },
        by: { kind: "staff", actor: TEST_STAFF_ACTOR },
        facilityHours: TEST_PUBLISHED_HOURS,
      });
    unwrap(await book(first.entitlementId, full));
    expect(failure(await book(second.entitlementId, full)).reason).toBe("booking.slot_full");
    const range = { clubId, category: "personal_training", from: NOW } as const;
    const until = new Date(NOW.getTime() + 7 * DAY_MS);
    const offered = await listBookableSlots(db, {
      ...range,
      until,
      facilityHours: TEST_PUBLISHED_HOURS,
    });
    expect(offered.map((slot) => [slot.id, slot.seatsLeft])).toEqual([[slotId, 35]]);
  });
});

describe("تبديل المدرب وإلغاء النادي", () => {
  async function bookedSlot() {
    const coachId = await createTestCoach(db, clubId, "personal_training", NOW);
    const startsAt = new Date(NOW.getTime() + DAY_MS);
    const slotId = await createTestSlot(db, { clubId, coachId, startsAt, capacity: 2, now: NOW });
    const owner = await buyService(db, pack, testPhone(1), NOW);
    const by = { kind: "staff", actor: TEST_STAFF_ACTOR } as const;
    const input = { clubId, entitlementId: owner.entitlementId, slotId, by, now: NOW };
    const booking = unwrap(await bookServiceSlot(db, { ...input, facilityHours: TEST_OPEN_HOURS }));
    return { coachId, slotId, startsAt, owner, bookingId: booking.bookingId };
  }

  it("المدرب يُبدَّل والحجز باقٍ بجلسته ومقعده، بسطر تدقيق", async () => {
    const { coachId, slotId, bookingId } = await bookedSlot();
    const substitute = await createTestCoach(db, clubId, "personal_training", NOW);
    const replace = (to: string) => replaceSlotCoach(db, { clubId, slotId, coachId: to, ...staff });
    expect(unwrap(await replace(substitute))).toEqual({ keptBookings: 1, replayed: false });
    expect(unwrap(await replace(substitute)).replayed).toBe(true);
    const slot = await db.serviceSlot.findUniqueOrThrow({ where: { id: slotId } });
    expect(slot).toMatchObject({ coachId: substitute, bookedCount: 1, status: "open" });
    const booking = await db.serviceBooking.findUniqueOrThrow({ where: { id: bookingId } });
    expect(booking.status).toBe("booked");
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "service_slot_coach_replaced" },
    });
    expect(audit.data).toMatchObject({ slotId, fromCoachId: coachId, toCoachId: substitute });
    // الأول صار بلا مواعيد قادمة فيُعطَّل
    const name = { ar: "مدرب اختبار", en: "Test coach" };
    const off = { clubId, coachId, crmUserId: null, name, active: false, ...staff };
    unwrap(await saveServiceCoach(db, { ...off, category: "personal_training" }));
  });

  it("البديل: مفعّل، من الفئة نفسها، متاح في الوقت، وبلا موعد متداخل", async () => {
    const { slotId, startsAt } = await bookedSlot();
    const replace = (to: string) => replaceSlotCoach(db, { clubId, slotId, coachId: to, ...staff });
    const swimmer = await createTestCoach(db, clubId, "swimming", NOW);
    expect(failure(await replace(swimmer)).reason).toBe("slot.coach_category_mismatch");
    const name = { ar: "مدرب", en: "Coach" };
    const base = {
      clubId,
      crmUserId: null,
      name,
      category: "personal_training",
      ...staff,
    } as const;
    const idle = unwrap(await saveServiceCoach(db, { ...base, active: false })).coachId;
    expect(failure(await replace(idle)).reason).toBe("slot.coach_inactive");
    const noHours = unwrap(await saveServiceCoach(db, { ...base, active: true })).coachId;
    expect(failure(await replace(noHours)).reason).toBe("slot.outside_availability");
    const busy = await createTestCoach(db, clubId, "personal_training", NOW);
    const overlap = new Date(startsAt.getTime() + HOUR_MS / 2);
    await createTestSlot(db, { clubId, coachId: busy, startsAt: overlap, now: NOW });
    expect(failure(await replace(busy)).reason).toBe("slot.coach_overlap");
    const slot = await db.serviceSlot.findUniqueOrThrow({ where: { id: slotId } });
    expect(slot.bookedCount).toBe(1);
  });

  it("إلغاء النادي لموعد قرب نهاية الصلاحية يعيد الجلسة ويمدّ الصلاحية أسبوعًا بعده", async () => {
    const coachId = await createTestCoach(db, clubId, "personal_training", NOW);
    const owner = await buyService(db, pack, testPhone(1), NOW);
    const far = await buyService(db, pack, testPhone(2), new Date(NOW.getTime() + 10 * DAY_MS));
    const startsAt = new Date(NOW.getTime() + 13 * DAY_MS);
    const slotId = await createTestSlot(db, { clubId, coachId, startsAt, capacity: 2, now: NOW });
    const by = { kind: "staff", actor: TEST_STAFF_ACTOR } as const;
    const now = new Date(NOW.getTime() + 11 * DAY_MS);
    for (const { entitlementId } of [owner, far]) {
      const input = { clubId, entitlementId, slotId, by, now };
      unwrap(await bookServiceSlot(db, { ...input, facilityHours: TEST_OPEN_HOURS }));
    }
    const cancelled = unwrap(await cancelServiceSlot(db, { clubId, slotId, ...staff, now }));
    expect(cancelled).toEqual({ cancelledBookings: 2, extendedEntitlements: 1, replayed: false });
    const rows = await db.serviceEntitlement.findMany({ orderBy: { createdAt: "asc" } });
    expect(rows.map((row) => row.sessionsBooked)).toEqual([0, 0]);
    expect(rows[0]?.validUntil).toEqual(new Date(startsAt.getTime() + 7 * DAY_MS));
    expect(rows[1]?.validUntil).toEqual(new Date(NOW.getTime() + 24 * DAY_MS));
  });
});
