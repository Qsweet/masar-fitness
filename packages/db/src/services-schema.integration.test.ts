import type { ServiceOfferTerms } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  addCoachException,
  attachServiceOffer,
  createDb,
  createServiceSlot,
  saveServiceCoach,
  setCoachWeeklyHours,
  setServiceCancelWindow,
  type Db,
} from "./index";
import { createPlan, createTestClub, type TestProduct } from "./test-support/commerce-fixtures";
import { failure, testDatabaseUrl, testPhone, unwrap } from "./test-support/commerce-orders";
import { resetCommerceTables, truncateSalesState } from "./test-support/reset-database";
import {
  TEST_STAFF_ACTOR,
  buyService,
  createServiceProduct,
  createTestCoach,
  createTestSlot,
  placeServiceOrder,
} from "./test-support/service-fixtures";

/** القرار 173: سدود القاعدة نفسها (لو تخطّاها كود)، والمدرب وساعاته. قيم اختبار. */
const PRICE = 70_000;
const HOUR_MS = 3_600_000;
/** الأحد 10 يناير 2027، 09:00 بتوقيت الرياض. */
const PAID_AT = new Date("2027-01-10T06:00:00Z");
const NOW = new Date("2027-01-10T07:00:00Z");
const REHAB: ServiceOfferTerms = {
  category: "rehab",
  package: { kind: "sessions", sessions: 4 },
  validityDays: 30,
  sessionMinutes: 45,
  private: true,
};
const staff = { actor: TEST_STAFF_ACTOR, now: PAID_AT } as const;

let db: Db;
let clubId: string;
let rehab: TestProduct;
let plan: TestProduct;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  rehab = await createServiceProduct(db, clubId, PRICE, REHAB);
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1 });
});

beforeEach(async () => {
  await truncateSalesState(db);
  await db.$executeRaw`TRUNCATE service_bookings, service_slots, service_coach_exceptions,
    service_coach_hours, service_coaches, service_settings CASCADE`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("باقة الخدمة", () => {
  it("تُكتب مرة واحدة ولا تُعدَّل ولا تُحذف، ولا تُعلَّق على منتج غير خدمة", async () => {
    const version = rehab.versionId;
    await expect(
      db.$executeRaw`UPDATE service_offers SET sessions = 99 WHERE version_id = ${version}::uuid`,
    ).rejects.toThrow(/service_offer_immutable/);
    await expect(
      db.$executeRaw`DELETE FROM service_offers WHERE version_id = ${version}::uuid`,
    ).rejects.toThrow(/service_offer_immutable/);
    const again = await db.$transaction((tx) => attachServiceOffer(tx, version, REHAB));
    expect(failure(again).reason).toBe("service_offer.already_set");
    const onPlan = await db.$transaction((tx) => attachServiceOffer(tx, plan.versionId, REHAB));
    expect(failure(onPlan).reason).toBe("service_offer.product_not_service");
    await expect(
      db.$executeRaw`INSERT INTO service_offers (version_id, category, sessions, validity_days, session_minutes)
        VALUES (${plan.versionId}::uuid, 'swimming', 4, 30, 45)`,
    ).rejects.toThrow(/service_offer_product_kind/);
  });

  it("باقة تأهيل غير خاصة، أو بجلسات ومدة معًا، أو بفئة مجهولة، ترفضها القاعدة", async () => {
    const product = await createServiceProduct(db, clubId, PRICE, {
      ...REHAB,
      category: "swimming",
    });
    const fresh = await db.productVersion.create({
      data: {
        productId: product.productId,
        priceMinor: PRICE,
        validFrom: new Date("2025-01-01T00:00:00Z"),
        validUntil: new Date("2025-01-02T00:00:00Z"),
      },
    });
    const insert = (category: string, sessions: number | null, days: number | null) =>
      db.$executeRaw`INSERT INTO service_offers
        (version_id, category, sessions, days_per_week, validity_days, session_minutes, private)
        VALUES (${fresh.id}::uuid, ${category}, ${sessions}, ${days}, 30, 45, false)`;
    await expect(insert("rehab", 4, null)).rejects.toThrow(/service_offers_rehab_private/);
    await expect(insert("swimming", 4, 2)).rejects.toThrow(/service_offers_package_shape/);
    await expect(insert("swimming", null, null)).rejects.toThrow(/service_offers_package_shape/);
    await expect(insert("massage", 4, null)).rejects.toThrow(/service_offers_category_known/);
  });
});

describe("حق الخدمة في القاعدة", () => {
  it("لا يُفعَّل بلا دفع الطلب، ولا تُمدّ صلاحيته، ولا يُعاد فتحه، ولا يُحذف", async () => {
    const orderId = await placeServiceOrder(db, rehab, testPhone(1), PAID_AT);
    await expect(
      db.$executeRaw`UPDATE service_entitlements SET status = 'active', order_paid_at = ${PAID_AT},
        valid_until = ${PAID_AT}::timestamptz + interval '30 days' WHERE order_id = ${orderId}::uuid`,
    ).rejects.toThrow(/service_entitlements_paid_order_fkey/);
    const paid = await buyService(db, rehab, testPhone(2), PAID_AT);
    const id = paid.entitlementId;
    await expect(
      db.$executeRaw`UPDATE service_entitlements SET valid_until = valid_until + interval '1 day'
        WHERE id = ${id}::uuid`,
    ).rejects.toThrow(/service_entitlement_activation_immutable/);
    await expect(
      db.$executeRaw`UPDATE service_entitlements SET sessions_total = 99 WHERE id = ${id}::uuid`,
    ).rejects.toThrow(/service_entitlement_snapshot_immutable/);
    await expect(
      db.$executeRaw`UPDATE service_entitlements SET sessions_booked = 5 WHERE id = ${id}::uuid`,
    ).rejects.toThrow(/service_entitlements_sessions_within_total/);
    await db.$executeRaw`UPDATE service_entitlements SET status = 'closed', closed_at = ${NOW},
      closed_reason = 'refunded' WHERE id = ${id}::uuid`;
    await expect(
      db.$executeRaw`UPDATE service_entitlements SET status = 'active', closed_at = NULL,
        closed_reason = NULL WHERE id = ${id}::uuid`,
    ).rejects.toThrow(/service_entitlement_closed_final/);
    await expect(
      db.$executeRaw`DELETE FROM service_entitlements WHERE id = ${id}::uuid`,
    ).rejects.toThrow(/service_entitlement_history_immutable/);
  });

  it("سطر خدمة لا يحمل اشتراكًا، وسطر اشتراك لا يحمل حق خدمة", async () => {
    const paid = await buyService(db, rehab, testPhone(1), PAID_AT);
    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: paid.orderId } });
    expect(item.kind).toBe("service");
    await expect(
      db.$executeRaw`INSERT INTO memberships
        (id, club_id, customer_id, order_id, order_item_id, item_kind, version_id, status,
         paid_months, bonus_months, start_rule, order_paid_at, starts_on, ends_on, created_at, updated_at)
        VALUES (gen_random_uuid(), ${clubId}::uuid, ${paid.customerId}::uuid, ${paid.orderId}::uuid,
          ${item.id}::uuid, 'service', ${rehab.versionId}::uuid, 'active', 1, 0, 'immediate',
          ${PAID_AT}, '2027-01-10', '2027-02-09', ${PAID_AT}, ${PAID_AT})`,
    ).rejects.toThrow();
    expect(await db.membership.count()).toBe(0);
    await expect(
      db.$executeRaw`UPDATE service_entitlements SET item_kind = 'membership'
        WHERE id = ${paid.entitlementId}::uuid`,
    ).rejects.toThrow();
  });
});

describe("المدرب وساعاته ومواعيده", () => {
  const coach = (
    overrides: { crmUserId?: number | null; active?: boolean; coachId?: string } = {},
  ) =>
    saveServiceCoach(db, {
      clubId,
      crmUserId: null,
      name: { ar: "مدرب تأهيل", en: "Rehab coach" },
      category: "rehab",
      active: true,
      ...staff,
      ...overrides,
    });

  it("معرّف نظام العملاء لا يتكرر في النادي، والسجل اسم وفئة وحالة فقط", async () => {
    unwrap(await coach({ crmUserId: 41 }));
    expect(failure(await coach({ crmUserId: 41 })).reason).toBe("coach.crm_user_taken");
    expect(failure(await coach({ crmUserId: 0 })).reason).toBe("coach.crm_user_invalid");
    const columns = await db.$queryRaw<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'service_coaches'`;
    expect(columns.map((row) => row.column_name).sort()).toEqual([
      "active",
      "category",
      "club_id",
      "created_at",
      "crm_user_id",
      "id",
      "name_ar",
      "name_en",
      "updated_at",
    ]);
  });

  it("الموعد داخل ساعات المدرب فقط، والاستثناء يغلق يومه", async () => {
    const { coachId } = unwrap(await coach());
    const slot = (startsAt: Date) =>
      createServiceSlot(db, {
        clubId,
        coachId,
        startsAt,
        endsAt: new Date(startsAt.getTime() + HOUR_MS),
        capacity: 1,
        actor: TEST_STAFF_ACTOR,
        now: NOW,
      });
    // الاثنين 11 يناير 16:00 بتوقيت الرياض
    const monday = new Date("2027-01-11T13:00:00Z");
    expect(failure(await slot(monday)).reason).toBe("slot.outside_availability");
    const windows = [{ weekday: 1, startMinute: 16 * 60, endMinute: 20 * 60 }];
    unwrap(await setCoachWeeklyHours(db, { clubId, coachId, windows, ...staff }));
    unwrap(await slot(monday));
    expect(failure(await slot(new Date(monday.getTime() + 4 * HOUR_MS))).reason).toBe(
      "slot.outside_availability",
    );
    expect(failure(await slot(new Date(monday.getTime() + HOUR_MS / 2))).reason).toBe(
      "slot.coach_overlap",
    );
    expect(failure(await slot(new Date(NOW.getTime() - HOUR_MS))).reason).toBe("slot.in_the_past");
    const exception = { date: "2027-01-18", kind: "unavailable", window: null } as const;
    unwrap(await addCoachException(db, { clubId, coachId, exception, ...staff }));
    expect(failure(await slot(new Date("2027-01-18T13:00:00Z"))).reason).toBe(
      "slot.outside_availability",
    );
  });

  it("لا يُعطَّل مدرب له مواعيد قادمة، ولا يُنشأ موعد لمعطَّل، ووقت الموعد لا يُعدَّل", async () => {
    const coachId = await createTestCoach(db, clubId, "rehab", PAID_AT);
    const startsAt = new Date(NOW.getTime() + 24 * HOUR_MS);
    const slotId = await createTestSlot(db, { clubId, coachId, startsAt, now: NOW });
    expect(failure(await coach({ coachId, active: false })).reason).toBe("coach.has_open_slots");
    await expect(
      db.$executeRaw`UPDATE service_slots SET starts_at = starts_at + interval '1 hour',
        ends_at = ends_at + interval '1 hour' WHERE id = ${slotId}::uuid`,
    ).rejects.toThrow(/service_slot_time_immutable/);
    await expect(
      db.$executeRaw`UPDATE service_slots SET capacity = 0 WHERE id = ${slotId}::uuid`,
    ).rejects.toThrow(/service_slots_capacity_range/);
    const idle = unwrap(await coach({ active: false })).coachId;
    const refused = await createServiceSlot(db, {
      clubId,
      coachId: idle,
      startsAt,
      endsAt: new Date(startsAt.getTime() + HOUR_MS),
      capacity: 1,
      actor: TEST_STAFF_ACTOR,
      now: NOW,
    });
    expect(failure(refused).reason).toBe("slot.coach_inactive");
  });

  it("مهلة الإلغاء غير محسومة افتراضًا، وتُحفظ في حدّها فقط", async () => {
    expect(await db.serviceSettings.count()).toBe(0);
    const set = (minutes: number | null) =>
      setServiceCancelWindow(db, { clubId, minutes, actor: TEST_STAFF_ACTOR, now: NOW });
    expect(failure(await set(-1)).reason).toBe("service_settings.cancel_window_invalid");
    unwrap(await set(180));
    unwrap(await set(null));
    const row = await db.serviceSettings.findUniqueOrThrow({ where: { clubId } });
    expect(row.cancelWindowMinutes).toBeNull();
  });
});
