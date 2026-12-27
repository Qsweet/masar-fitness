import { randomUUID } from "node:crypto";
import type { ServiceOfferTerms } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  bookServiceSlot,
  confirmRehabLicence,
  createDb,
  getRehabLicence,
  loadServiceSaleReadiness,
  type Db,
} from "./index";
import { createPlan, createTestClub, type TestProduct } from "./test-support/commerce-fixtures";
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
import { createTestStaff } from "./test-support/staff-fixtures";

/** القرار 178: بوابة بيع الخدمة وتأكيد ترخيص التأهيل. قيم اختبار. */
const PRICE = 80_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** السبت 9 يناير 2027، 09:00 بتوقيت الرياض. */
const NOW = new Date("2027-01-09T06:00:00Z");
const TERMS = {
  package: { kind: "sessions", sessions: 4 },
  validityDays: 14,
  sessionMinutes: 60,
} as const;
const REHAB: ServiceOfferTerms = { ...TERMS, category: "rehab", private: true };
const SWIM: ServiceOfferTerms = { ...TERMS, category: "swimming", private: false };

let db: Db;
let clubId: string;
let ownerId: string;
let salesId: string;
let rehab: TestProduct;
let swim: TestProduct;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  ownerId = (await createTestStaff(db, clubId, { role: "owner" })).id;
  salesId = (await createTestStaff(db, clubId, { role: "sales" })).id;
  rehab = await createServiceProduct(db, clubId, PRICE, REHAB);
  swim = await createServiceProduct(db, clubId, PRICE, SWIM);
});

beforeEach(async () => {
  await truncateSalesState(db);
  await db.$executeRaw`TRUNCATE service_bookings, service_slots, service_coach_exceptions,
    service_coach_hours, service_coaches, service_lesson_windows, service_settings CASCADE`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function gaps(slug: string, overrides: { termsPublished?: boolean; now?: Date } = {}) {
  const query = { slug, facilityHours: TEST_OPEN_HOURS, termsPublished: true, now: NOW };
  return (await loadServiceSaleReadiness(db, { ...query, ...overrides }))?.gaps;
}

function slot(coachId: string, daysAhead: number, capacity = 1): Promise<string> {
  const startsAt = new Date(NOW.getTime() + daysAhead * DAY_MS);
  return createTestSlot(db, { clubId, coachId, startsAt, capacity, now: NOW });
}

describe("بوابة بيع الخدمة", () => {
  it("خدمة بلا مدرب ولا مواعيد ولا شروط: القائمة كلها، والتأهيل يزيد تأكيد الترخيص", async () => {
    expect(await gaps(swim.slug, { termsPublished: false })).toEqual([
      "terms",
      "active_coach",
      "bookable_capacity",
    ]);
    expect(await gaps(rehab.slug)).toEqual(["active_coach", "bookable_capacity", "rehab_licence"]);
  });

  it("منتج غير موجود أو ليس خدمة: لا جواب؛ وخدمة بلا باقة أو بسعر صفر: نواقصها", async () => {
    const plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1 });
    expect(await gaps(plan.slug)).toBeUndefined();
    expect(await gaps("no-such-service")).toBeUndefined();
    const bare = await db.product.create({
      data: {
        clubId,
        kind: "service",
        slug: `ct-service-bare-${randomUUID().slice(0, 8)}`,
        status: "active",
        nameAr: "خدمة بلا باقة",
        nameEn: "Bare service",
        summaryAr: "وصف",
        summaryEn: "Summary",
        versions: { create: { priceMinor: 0, validFrom: new Date("2026-01-01T00:00:00Z") } },
      },
    });
    expect(await gaps(bare.slug)).toEqual([
      "price",
      "package",
      "session_length",
      "validity",
      "active_coach",
      "bookable_capacity",
    ]);
  });

  it("تجهز بمدرب مفعّل ومقعد شاغر قبل نهاية صلاحية شراء اليوم، وتُغلق حين يمتلئ آخر مقعد", async () => {
    const coachId = await createTestCoach(db, clubId, "swimming", NOW);
    expect(await gaps(swim.slug)).toEqual(["bookable_capacity"]);
    // موعد بعد نهاية صلاحية من يشتري اليوم (14 يومًا) لا يُحسب
    await slot(coachId, 15);
    expect(await gaps(swim.slug)).toEqual(["bookable_capacity"]);
    const slotId = await slot(coachId, 2);
    expect(await gaps(swim.slug)).toEqual([]);
    const owner = await buyService(db, swim, testPhone(1), NOW);
    const by = { kind: "staff", actor: TEST_STAFF_ACTOR } as const;
    const input = { clubId, entitlementId: owner.entitlementId, slotId, by, now: NOW };
    unwrap(await bookServiceSlot(db, { ...input, facilityHours: TEST_OPEN_HOURS }));
    expect(await gaps(swim.slug)).toEqual(["bookable_capacity"]);
    // وموعد بدأ لا يُحسب
    await slot(coachId, 3);
    expect(await gaps(swim.slug)).toEqual([]);
    const afterAll = new Date(NOW.getTime() + 16 * DAY_MS);
    expect(await gaps(swim.slug, { now: afterAll })).toEqual(["bookable_capacity"]);
  });

  it("خمسمئة موعد ممتلئ قبل موعد شاغر لا تخفيه", async () => {
    const coachId = await createTestCoach(db, clubId, "swimming", NOW);
    const FULL = 510;
    await db.$executeRaw`
      INSERT INTO service_slots (id, club_id, coach_id, category, starts_at, ends_at, capacity,
        created_at, updated_at)
      SELECT gen_random_uuid(), ${clubId}::uuid, ${coachId}::uuid, 'swimming',
        ${NOW}::timestamptz + n * interval '10 minutes',
        ${NOW}::timestamptz + (n + 1) * interval '10 minutes', 1, ${NOW}, ${NOW}
      FROM generate_series(1, ${FULL}::int) n`;
    await db.$executeRaw`UPDATE service_slots SET booked_count = 1`;
    expect(await gaps(swim.slug)).toEqual(["bookable_capacity"]);
    await slot(coachId, 10);
    expect(await gaps(swim.slug)).toEqual([]);
  });

  it("موعد خارج ساعات الفئة والمرفق المنشورة ليس مقعدًا متاحًا، ومدرب معطَّل لا يُحسب", async () => {
    const coachId = await createTestCoach(db, clubId, "swimming", NOW);
    // الأحد 10:00 بتوقيت الرياض، أُنشئ والنافذة مفتوحة ثم عادت نافذة المالك 13:00-22:00: لم يعد مقعدًا متاحًا
    await slot(coachId, 1 + 1 / 24);
    await db.$executeRaw`TRUNCATE service_lesson_windows`;
    const published = { slug: swim.slug, termsPublished: true, now: NOW };
    const readiness = await loadServiceSaleReadiness(db, {
      ...published,
      facilityHours: TEST_PUBLISHED_HOURS,
    });
    expect(readiness?.gaps).toEqual(["bookable_capacity"]);
    const afternoon = new Date("2027-01-10T13:00:00+03:00");
    await createTestSlot(db, { clubId, coachId, startsAt: afternoon, now: NOW });
    const open = { ...published, facilityHours: TEST_PUBLISHED_HOURS };
    expect((await loadServiceSaleReadiness(db, open))?.gaps).toEqual([]);
    await db.$executeRaw`UPDATE service_coaches SET active = false WHERE id = ${coachId}::uuid`;
    expect((await loadServiceSaleReadiness(db, open))?.gaps).toEqual([
      "active_coach",
      "bookable_capacity",
    ]);
  });
});

describe("تأكيد ترخيص التأهيل", () => {
  it("غائب افتراضًا؛ يؤكده المالك وحده باسمه ووقته، ويُسحب، وبسطر تدقيق", async () => {
    const coachId = await createTestCoach(db, clubId, "rehab", NOW);
    await slot(coachId, 2);
    expect(await getRehabLicence(db, clubId)).toBeNull();
    expect(await gaps(rehab.slug)).toEqual(["rehab_licence"]);
    const confirm = (staffId: string, confirmed = true) =>
      confirmRehabLicence(db, { clubId, staffId, confirmed, now: NOW });
    expect(failure(await confirm(salesId)).reason).toBe("service_settings.owner_only");
    expect(await gaps(rehab.slug)).toEqual(["rehab_licence"]);
    expect(unwrap(await confirm(ownerId))).toEqual({ changed: true });
    expect(unwrap(await confirm(ownerId))).toEqual({ changed: false });
    expect(await getRehabLicence(db, clubId)).toEqual({ confirmedBy: ownerId, confirmedAt: NOW });
    expect(await gaps(rehab.slug)).toEqual([]);
    unwrap(await confirm(ownerId, false));
    expect(await gaps(rehab.slug)).toEqual(["rehab_licence"]);
    const audit = await db.auditLog.findMany({
      where: { action: { startsWith: "service_rehab_licence" } },
      orderBy: { createdAt: "asc" },
    });
    expect(audit.map((row) => [row.action, row.actor])).toEqual([
      ["service_rehab_licence_confirmed", `staff:${ownerId}`],
      ["service_rehab_licence_withdrawn", `staff:${ownerId}`],
    ]);
  });

  it("القاعدة ترفض تأكيدًا بلا اسم أو بلا وقت", async () => {
    await expect(
      db.$executeRaw`INSERT INTO service_settings (club_id, rehab_licence_confirmed_at, updated_at)
        VALUES (${clubId}::uuid, ${NOW}, ${NOW})`,
    ).rejects.toThrow(/service_settings_rehab_licence_complete/);
  });
});
