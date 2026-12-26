import type { ServiceOfferTerms } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  bookServiceSlot,
  cancelServiceBooking,
  cancelServiceSlot,
  createDb,
  replaceSlotCoach,
  type Db,
} from "./index";
import { createTestClub, type TestProduct } from "./test-support/commerce-fixtures";
import {
  createDbClients,
  disconnectAll,
  failure,
  refusalReasons,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "./test-support/commerce-orders";
import { resetCommerceTables, truncateSalesState } from "./test-support/reset-database";
import {
  TEST_OPEN_HOURS,
  TEST_STAFF_ACTOR,
  buyService,
  createServiceProduct,
  createTestCoach,
  createTestSlot,
  type PaidService,
} from "./test-support/service-fixtures";

/**
 * قاعدة المالك: حصة تعذّرت على النادي يُعوَّض صاحبها بموعد آخر. لباقة الأيام: حجز واحد فوق حد أسبوع لاحق
 * لكل حصة ألغاها النادي، لا يُستعمل مرتين. وتبديل مدرب يسابق إلغاء الموعد.
 */
const HOUR_MS = 3_600_000;
const DAY_HOURS = 24;
const RACERS = 4;
const ROUNDS = 8;
/** الأحد 10 يناير 2027، 09:00 بتوقيت الرياض. */
const NOW = new Date("2027-01-10T06:00:00Z");
const staff = { actor: TEST_STAFF_ACTOR, now: NOW } as const;
const TWO_DAYS: ServiceOfferTerms = {
  category: "personal_training",
  package: { kind: "period", daysPerWeek: 2 },
  validityDays: 28,
  sessionMinutes: 60,
  private: false,
};

let db: Db;
let clients: Db[];
let clubId: string;
let period: TestProduct;
let coachId: string;
let otherCoachId: string;
let owner: PaidService;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  clients = createDbClients(RACERS);
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  period = await createServiceProduct(db, clubId, 65_000, TWO_DAYS);
  coachId = await createTestCoach(db, clubId, "personal_training", NOW);
  otherCoachId = await createTestCoach(db, clubId, "personal_training", NOW);
});

beforeEach(async () => {
  await truncateSalesState(db);
  await db.$executeRaw`TRUNCATE service_slots CASCADE`;
  owner = await buyService(db, period, testPhone(1), NOW);
});

afterAll(async () => {
  await disconnectAll(clients);
  await resetCommerceTables(db);
  await db.$disconnect();
});

/** موعد في يوم بعد `days` من الأحد، 12:00 بتوقيت الرياض. */
function slotOn(days: number): Promise<string> {
  const startsAt = new Date(NOW.getTime() + (days * DAY_HOURS + 3) * HOUR_MS);
  return createTestSlot(db, { clubId, coachId, startsAt, now: NOW });
}

function book(slotId: string, client = db) {
  return bookServiceSlot(client, {
    clubId,
    entitlementId: owner.entitlementId,
    slotId,
    by: { kind: "staff", actor: TEST_STAFF_ACTOR },
    facilityHours: TEST_OPEN_HOURS,
    now: NOW,
  });
}

async function bookDays(days: readonly number[]): Promise<string[]> {
  const ids: string[] = [];
  for (const day of days) {
    ids.push(unwrap(await book(await slotOn(day))).bookingId);
  }
  return ids;
}

const cancel = (bookingId: string, reason: "staff" | "club") =>
  cancelServiceBooking(db, { clubId, bookingId, reason, ...staff });

/** يكتب الحجز مباشرةً متجاوزًا قرار الكود: المحفّز وحده يرفض. */
function rawBook(slotId: string) {
  return db.serviceBooking.create({
    data: {
      clubId,
      entitlementId: owner.entitlementId,
      slotId,
      customerId: owner.customerId,
      category: "personal_training",
      createdAt: NOW,
      updatedAt: NOW,
    },
  });
}

describe("الحجز التعويضي لباقة الأيام", () => {
  it("حصة ألغاها النادي تفتح حجزًا واحدًا فوق حد أسبوع لاحق، لا اثنين", async () => {
    const [first = ""] = await bookDays([1, 2, 7, 8]);
    const extra = await slotOn(9);
    const second = await slotOn(10);
    expect(failure(await book(extra)).reason).toBe("booking.weekly_limit");
    unwrap(await cancel(first, "club"));
    unwrap(await book(extra));
    expect(failure(await book(second)).reason).toBe("booking.weekly_limit");
    await expect(rawBook(second)).rejects.toThrow(/service_booking_weekly_limit/);
    // استُعمل التعويض، فأسبوع الإلغاء لا يُملأ من جديد
    expect(failure(await book(await slotOn(3))).reason).toBe("booking.weekly_limit");
  });

  it("إلغاء الموعد كله يعوَّض أيضًا، ومن حجز البديل في أسبوعه لا تعويض له بعده", async () => {
    const slotId = await slotOn(1);
    unwrap(await book(slotId));
    await bookDays([2, 7, 8]);
    unwrap(await cancelServiceSlot(db, { clubId, slotId, ...staff }));
    await bookDays([3]);
    expect(failure(await book(await slotOn(9))).reason).toBe("booking.weekly_limit");
  });

  it("إلغاء الموظف لا يعوَّض، ولا يُستعمل التعويض في أسبوع قبل الإلغاء", async () => {
    const ids = await bookDays([1, 2, 7, 8]);
    unwrap(await cancel(ids[0] ?? "", "staff"));
    expect(failure(await book(await slotOn(9))).reason).toBe("booking.weekly_limit");
    await bookDays([3]);
    unwrap(await cancel(ids[2] ?? "", "club"));
    const earlier = await slotOn(4);
    expect(failure(await book(earlier)).reason).toBe("booking.weekly_limit");
    await expect(rawBook(earlier)).rejects.toThrow(/service_booking_weekly_limit/);
  });

  it("إلغاء النادي للحجز التعويضي نفسه يعيد التعويض مرة واحدة", async () => {
    const [first = ""] = await bookDays([1, 2, 7, 8]);
    unwrap(await cancel(first, "club"));
    const [makeup = ""] = await bookDays([9]);
    unwrap(await cancel(makeup, "club"));
    await bookDays([14, 15, 16]);
    expect(failure(await book(await slotOn(17))).reason).toBe("booking.weekly_limit");
  });

  it("لا تعويض بعد نهاية الصلاحية ولا على موعد ممتلئ", async () => {
    const [first = ""] = await bookDays([1, 2, 7, 8]);
    unwrap(await cancel(first, "club"));
    const other = await buyService(db, period, testPhone(2), NOW);
    const full = await slotOn(9);
    unwrap(
      await bookServiceSlot(db, {
        clubId,
        entitlementId: other.entitlementId,
        slotId: full,
        by: { kind: "staff", actor: TEST_STAFF_ACTOR },
        facilityHours: TEST_OPEN_HOURS,
        now: NOW,
      }),
    );
    expect(failure(await book(full)).reason).toBe("booking.slot_full");
    expect(failure(await book(await slotOn(29))).reason).toBe("booking.after_validity");
  });

  it("أربعة طلبات متزامنة على تعويض واحد: حجز واحد", async () => {
    const [first = ""] = await bookDays([1, 2, 7, 8]);
    unwrap(await cancel(first, "club"));
    // أيام مختلفة من الأسبوع نفسه: حد اليوم لا يمنعها، والتعويض وحده يحكم
    const slots = [await slotOn(9), await slotOn(10), await slotOn(11), await slotOn(12)];
    const results = await Promise.all(slots.map((slotId, index) => book(slotId, clients[index])));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(new Set(refusalReasons(results))).toEqual(new Set(["booking.weekly_limit"]));
  });
});

describe("الأيام المضافة بإلغاء النادي للتعويض وحده", () => {
  /** المدة المشتراة 28 يومًا: تنتهي الأحد اليوم 28، 09:00. حصة اليوم 26 الملغاة تمدّها إلى اليوم 33. */
  it("باقة الأيام: بديل واحد في الأسبوع المضاف، والمحفّز يرفض الثاني أيضًا", async () => {
    await bookDays([22]);
    const slotId = await slotOn(26);
    unwrap(await book(slotId));
    unwrap(await cancelServiceSlot(db, { clubId, slotId, ...staff }));
    await bookDays([29]);
    const second = await slotOn(30);
    expect(failure(await book(second)).reason).toBe("booking.makeup_only");
    await expect(rawBook(second)).rejects.toThrow(/service_booking_makeup_only/);
    // البديل شغل مكان الملغاة: أسبوعها الأخير لا يُملأ فوقه
    const lastWeek = await slotOn(27);
    expect(failure(await book(lastWeek)).reason).toBe("booking.weekly_limit");
    await expect(rawBook(lastWeek)).rejects.toThrow(/service_booking_weekly_limit/);
  });

  it("إلغاء النادي للبديل يعيده مرة واحدة", async () => {
    const [last = ""] = await bookDays([26]);
    unwrap(await cancel(last, "club"));
    const [makeup = ""] = await bookDays([29]);
    unwrap(await cancel(makeup, "club"));
    await bookDays([31]);
    const again = await slotOn(32);
    expect(failure(await book(again)).reason).toBe("booking.makeup_only");
    await expect(rawBook(again)).rejects.toThrow(/service_booking_makeup_only/);
  });

  it("باقة الجلسات: بعدد الملغى ولو بقيت جلسات", async () => {
    const pack = await createServiceProduct(db, clubId, 65_000, {
      ...TWO_DAYS,
      package: { kind: "sessions", sessions: 10 },
    });
    owner = await buyService(db, pack, testPhone(3), NOW);
    const [last = ""] = await bookDays([26]);
    unwrap(await cancel(last, "club"));
    await bookDays([29]);
    const second = await slotOn(30);
    expect(failure(await book(second)).reason).toBe("booking.makeup_only");
    await expect(rawBook(second)).rejects.toThrow(/service_booking_makeup_only/);
    await bookDays([27]);
  });
});

describe("تبديل المدرب يسابق الإلغاء", () => {
  it("موعد أُلغي في اللحظة نفسها: `slot.not_open` لا عطل", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const slotId = await slotOn(round + 1);
      const [cancelled, replaced] = await Promise.all([
        cancelServiceSlot(clients[0] ?? db, { clubId, slotId, ...staff }),
        replaceSlotCoach(clients[1] ?? db, { clubId, slotId, coachId: otherCoachId, ...staff }),
      ]);
      expect(cancelled.ok).toBe(true);
      expect(refusalReasons([replaced]).filter((reason) => reason !== "slot.not_open")).toEqual([]);
    }
  });

  it("إلغاء اعتُمد والتبديل ينتظر قفله: `slot.not_open`", async () => {
    const slotId = await slotOn(1);
    let replacing: ReturnType<typeof replaceSlotCoach> | undefined;
    await db.$transaction(async (tx) => {
      await tx.serviceSlot.update({
        where: { id: slotId },
        data: { status: "cancelled", cancelledAt: NOW, updatedAt: NOW },
      });
      replacing = replaceSlotCoach(clients[1] ?? db, {
        clubId,
        slotId,
        coachId: otherCoachId,
        ...staff,
      });
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    const result = await replacing;
    expect(result === undefined ? [] : refusalReasons([result])).toEqual(["slot.not_open"]);
  });
});
