import type { ServiceOfferTerms } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  bookServiceSlotOnce,
  createDb,
  listCustomerServices,
  listEntitlementSlots,
  listPublicCoaches,
  nextSlotByCoach,
  listServiceOfferings,
  type Db,
  type ServiceAccess,
} from "./index";
import {
  createPromotion,
  createTestClub,
  type TestProduct,
} from "./test-support/commerce-fixtures";
import {
  createDbClients,
  disconnectAll,
  failure,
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
  type PaidService,
} from "./test-support/service-fixtures";

/** القرار 181: صفحة الخدمة وحجز العميل بجلسته أو برمز طلبه. كل الأرقام قيم اختبار. */
const PRICE = 69_900;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const PAID_AT = new Date("2027-01-10T06:00:00Z");
const NOW = new Date("2027-01-10T07:00:00Z");
const SWIM: ServiceOfferTerms = {
  category: "swimming",
  package: { kind: "sessions", sessions: 2 },
  validityDays: 14,
  sessionMinutes: 60,
  private: false,
};

let db: Db;
let clubId: string;
let swim: TestProduct;
let coachId: string;
let buyer: PaidService;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  swim = await createServiceProduct(db, clubId, PRICE, SWIM);
  coachId = await createTestCoach(db, clubId, "swimming", PAID_AT);
});

beforeEach(async () => {
  await truncateSalesState(db);
  await db.$executeRaw`TRUNCATE service_slots CASCADE`;
  buyer = await buyService(db, swim, testPhone(1), PAID_AT);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

function slotIn(hours: number, capacity = 2): Promise<string> {
  const startsAt = new Date(NOW.getTime() + hours * HOUR_MS);
  return createTestSlot(db, { clubId, coachId, startsAt, capacity, now: PAID_AT });
}

const session = (owner: PaidService): ServiceAccess => ({
  kind: "customer",
  customerId: owner.customerId,
});

async function link(owner: PaidService): Promise<ServiceAccess> {
  const order = await db.order.findUniqueOrThrow({ where: { id: owner.orderId } });
  return { kind: "order", publicToken: order.publicToken };
}

function book(owner: PaidService, slotId: string, access = session(owner), client = db, now = NOW) {
  const { entitlementId } = owner;
  const facilityHours = TEST_OPEN_HOURS;
  return bookServiceSlotOnce(client, { access, entitlementId, slotId, facilityHours, now });
}

function slots(owner: PaidService, access = session(owner), now = NOW) {
  const { entitlementId } = owner;
  return listEntitlementSlots(db, { access, entitlementId, facilityHours: TEST_OPEN_HOURS, now });
}

describe("صفحة الخدمة", () => {
  const query = {
    category: "swimming",
    facilityHours: TEST_OPEN_HOURS,
    termsPublished: true,
    now: NOW,
  } as const;

  it("لا تظهر باقة بلا مقعد شاغر أو بلا شروط منشورة، وتظهر حين تكتمل بلا سعر مشطوب", async () => {
    expect(await listServiceOfferings(db, query)).toEqual([]);
    await slotIn(5);
    expect(await listServiceOfferings(db, { ...query, termsPublished: false })).toEqual([]);
    expect(await listServiceOfferings(db, { ...query, category: "rehab" })).toEqual([]);
    const [offering] = await listServiceOfferings(db, query);
    expect(offering).toMatchObject({ slug: swim.slug, terms: SWIM, discount: null });
    expect(offering?.price.amountMinor).toBe(PRICE);
    expect(offering?.memberPrice).toBeNull();
  });

  it("عرض يسمّي الباقة يشطب سعرها، وسعر الأعضاء لا يغيّر السعر المعلن", async () => {
    await slotIn(5);
    const named = {
      scope: "listed_products" as const,
      discountKind: "fixed_amount" as const,
      percentBps: null,
      currency: "SAR",
      products: { create: [{ productId: swim.productId }] },
    };
    await createPromotion(db, clubId, { ...named, amountMinor: 30_000, audience: "active_member" });
    const [members] = await listServiceOfferings(db, query);
    expect(members).toMatchObject({ discount: null, price: { amountMinor: PRICE } });
    expect(members?.memberPrice?.amountMinor).toBe(PRICE - 30_000);
    await createPromotion(db, clubId, { ...named, amountMinor: 10_000 });
    const [offered] = await listServiceOfferings(db, query);
    expect(offered?.price.amountMinor).toBe(PRICE - 10_000);
    expect(offered?.discount?.listPrice.amountMinor).toBe(PRICE);
  });

  it("أقرب موعد لكل مدرب بقواعد الحجز: المبكر وحده، ولا شيء لفئة أخرى", async () => {
    expect((await nextSlotByCoach(db, query)).size).toBe(0);
    await slotIn(5);
    await slotIn(3);
    await slotIn(1);
    const next = await nextSlotByCoach(db, query);
    const first = await db.serviceSlot.findFirstOrThrow({
      where: { coachId, startsAt: { gte: new Date(NOW.getTime() + 3 * HOUR_MS) } },
      orderBy: { startsAt: "asc" },
    });
    expect([...next]).toEqual([[coachId, first.startsAt]]);
    expect((await nextSlotByCoach(db, { ...query, category: "rehab" })).size).toBe(0);
  });

  it("المدربون المفعّلون وحدهم", async () => {
    expect(await listPublicCoaches(db, "swimming")).toMatchObject([
      { id: coachId, name: { en: "Test coach" }, photo: null },
    ]);
    expect(await listPublicCoaches(db, "rehab")).toEqual([]);
  });
});

describe("مهلة الحجز (القرار 194)", () => {
  it("أقل من ثلاث ساعات لا يُعرض ولا يُحجز؛ وثلاث بالضبط تُحجز", async () => {
    const soon = await slotIn(2);
    expect(await slots(buyer)).toEqual([]);
    expect(failure(await book(buyer, soon)).reason).toBe("booking.too_soon");
    const exact = await slotIn(3);
    expect((await slots(buyer)).map(({ id }) => id)).toEqual([exact]);
    unwrap(await book(buyer, exact));
  });

  it("إعادة إرسال حجز قائم داخل المهلة ترجع الحجز نفسه", async () => {
    const slotId = await slotIn(5);
    const first = unwrap(await book(buyer, slotId));
    const later = new Date(NOW.getTime() + 3 * HOUR_MS);
    const again = await book(buyer, slotId, session(buyer), db, later);
    expect(unwrap(again)).toEqual(first);
  });
});

describe("الوصول إلى الحق", () => {
  it("صاحب الجلسة ورمز الطلب يريان الحق نفسه؛ غيرهما لا يرى ولا يحجز", async () => {
    const other = await buyService(db, swim, testPhone(2), PAID_AT);
    const slotId = await slotIn(5);
    for (const access of [session(buyer), await link(buyer)]) {
      const [service] = await listCustomerServices(db, access, NOW);
      expect(service).toMatchObject({ id: buyer.entitlementId, sessionsRemaining: 2 });
      expect(await slots(buyer, access)).toHaveLength(1);
    }
    for (const access of [
      session(other),
      await link(other),
      { kind: "order", publicToken: "x".repeat(43) } as const,
    ]) {
      expect(await slots(buyer, access)).toEqual([]);
      const refused = await book(buyer, slotId, access);
      expect(failure(refused).reason).toBe("booking.entitlement_not_found");
    }
    expect(await db.serviceBooking.count()).toBe(0);
  });

  it("طلب لم يُدفع لا يفتح شيئًا برمزه", async () => {
    const orderId = await placeServiceOrder(db, swim, testPhone(3), PAID_AT);
    const { id: entitlementId } = await db.serviceEntitlement.findUniqueOrThrow({
      where: { orderId },
    });
    const pending: PaidService = { orderId, entitlementId, customerId: "" };
    const access = await link(pending);
    expect(await listCustomerServices(db, access, NOW)).toEqual([]);
    const refused = await book(pending, await slotIn(5), access);
    expect(failure(refused).reason).toBe("booking.entitlement_not_found");
  });

  it("تعارض مع شراء آخر لا يُذكر لحامل الرابط، ويُذكر لصاحب الجلسة", async () => {
    const second = await buyService(db, swim, testPhone(1), PAID_AT);
    unwrap(await book(second, await slotIn(5)));
    const clash = await slotIn(5.5).catch(() => null);
    expect(clash).toBeNull();
    const [mine] = await slots(buyer);
    const [linked] = await slots(buyer, await link(buyer));
    expect(mine?.refusal).toBe("booking.customer_overlap");
    expect(linked?.refusal).toBe("booking.not_bookable");
  });
});

describe("الحجز مرة واحدة", () => {
  it("ضغطتان متزامنتان على الموعد نفسه: حجز واحد وجلسة واحدة، والاثنتان نجاح", async () => {
    const slotId = await slotIn(5);
    const clients = createDbClients(2);
    const results = await Promise.all(
      clients.map((client) => book(buyer, slotId, session(buyer), client)),
    );
    const ids = results.map((result) => unwrap(result).bookingId);
    expect(new Set(ids).size).toBe(1);
    const [service] = await listCustomerServices(db, session(buyer), NOW);
    expect(service).toMatchObject({ sessionsRemaining: 1, sessionsReserved: 1 });
    expect(service?.upcoming).toHaveLength(1);
    await disconnectAll(clients);
  });

  it("آخر مقعد لمشتريين معًا: واحد يحجز، والآخر يرى «اكتمل»", async () => {
    const other = await buyService(db, swim, testPhone(2), PAID_AT);
    const slotId = await slotIn(5, 1);
    const clients = createDbClients(2);
    const [first = db, second = db] = clients;
    const results = await Promise.all([
      book(buyer, slotId, session(buyer), first),
      book(other, slotId, await link(other), second),
    ]);
    const refused = results.filter((result) => !result.ok);
    expect(refused).toHaveLength(1);
    expect(refused.map((result) => failure(result).reason)).toEqual(["booking.slot_full"]);
    const loser = results[0].ok ? other : buyer;
    expect(await slots(loser)).toMatchObject([{ seatsLeft: 0, refusal: "booking.slot_full" }]);
    await disconnectAll(clients);
  });

  it("باقة انتهت صلاحيتها: لا مواعيد ولا حجز، والحالة منتهية", async () => {
    const late = new Date(PAID_AT.getTime() + 14 * DAY_MS);
    const slotId = await slotIn(15 * 24);
    expect(await slots(buyer, session(buyer), late)).toEqual([]);
    const refused = await book(buyer, slotId, session(buyer), db, late);
    expect(failure(refused).reason).toBe("booking.entitlement_expired");
    const [service] = await listCustomerServices(db, session(buyer), late);
    expect(service?.state).toBe("expired");
  });

  it("موعد مدربه أُوقف لا يُعرض ولا يُحجز", async () => {
    const slotId = await slotIn(5);
    await db.serviceCoach.update({ where: { id: coachId }, data: { active: false } });
    expect(await slots(buyer)).toEqual([]);
    expect(failure(await book(buyer, slotId)).reason).toBe("booking.slot_not_found");
    await db.serviceCoach.update({ where: { id: coachId }, data: { active: true } });
  });
});
