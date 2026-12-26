import type { ServicePackageDraft } from "@masar/domain";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  assetUsage,
  bookServiceSlot,
  cancelServiceSlot,
  createDb,
  createRepeatedSlots,
  createServicePackage,
  getCatalogProduct,
  getServiceCoach,
  getServicePackage,
  getServiceSlot,
  isUnused,
  listBookableCustomers,
  listCatalogProducts,
  listServicePackages,
  listServiceSlots,
  saveServiceCoach,
  setProductStatus,
  updateServicePackage,
  type Db,
} from "./index";
import { createTestClub } from "./test-support/commerce-fixtures";
import { failure, testDatabaseUrl, testPhone, unwrap } from "./test-support/commerce-orders";
import { createTestAsset } from "./test-support/media-fixtures";
import { resetCommerceTables, truncateSalesState } from "./test-support/reset-database";
import {
  TEST_OPEN_HOURS,
  TEST_STAFF_ACTOR,
  buyService,
  createServiceProduct,
  createTestCoach,
  createTestSlot,
} from "./test-support/service-fixtures";
import { createTestStaff } from "./test-support/staff-fixtures";

/** القرار 179: طبقة القاعدة لشاشات الخدمات. كل الأرقام قيم اختبار. */
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const NOW = new Date("2027-01-10T07:00:00Z");
const LATER = new Date(NOW.getTime() + HOUR_MS);
const actor = TEST_STAFF_ACTOR;
const DRAFT: ServicePackageDraft = {
  identity: {
    name: { ar: "باقة", en: "Package" },
    summary: { ar: "وصف", en: "Summary" },
    tier: null,
    sortOrder: 0,
  },
  priceMinor: 10_000,
  terms: {
    category: "swimming",
    package: { kind: "sessions", sessions: 2 },
    validityDays: 30,
    sessionMinutes: 60,
    private: false,
  },
};

let db: Db;
let clubId: string;
let otherClubId: string;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  otherClubId = await createTestClub(db);
});

beforeEach(async () => {
  await truncateSalesState(db);
  await db.$executeRaw`TRUNCATE service_coaches CASCADE`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function newPackage(draft = DRAFT) {
  const productId = randomUUID();
  const slug = `swimming-${productId.slice(0, 8)}`;
  const input = { productId, clubId, slug, draft, actor, now: NOW };
  unwrap(await createServicePackage(db, input));
  return { productId, input };
}

async function load(productId: string, now = LATER) {
  const row = await getServicePackage(db, clubId, productId, now);
  if (row === null) {
    throw new Error("package missing");
  }
  return row;
}

describe("الباقات", () => {
  it("تُنشأ مخفية مرة واحدة ولو أُرسل النموذج مرتين", async () => {
    const { productId, input } = await newPackage();
    expect(unwrap(await createServicePackage(db, input)).productId).toBe(productId);
    const row = await load(productId);
    expect(row).toMatchObject({ status: "draft", soldItems: 0 });
    expect(row.current).toMatchObject({ price: { amountMinor: 10_000 }, terms: DRAFT.terms });
  });

  it("إعادة الإرسال بسعر أو شروط أو اسم آخر تعارض، والمحفوظ كما هو", async () => {
    const { productId, input } = await newPackage();
    const { identity, terms } = DRAFT;
    const corrected: readonly ServicePackageDraft[] = [
      { ...DRAFT, priceMinor: 12_000 },
      { ...DRAFT, terms: { ...terms, validityDays: 45 } },
      { ...DRAFT, terms: { ...terms, private: true } },
      { ...DRAFT, identity: { ...identity, name: { ar: "اسم آخر", en: "Package" } } },
    ];
    for (const draft of corrected) {
      const error = failure(await createServicePackage(db, { ...input, draft }));
      expect([error.code, error.reason]).toEqual(["conflict", "service_offer.already_created"]);
    }
    expect((await load(productId)).current).toMatchObject({
      price: { amountMinor: 10_000 },
      terms,
    });
  });

  it("تغيير السعر نسخة جديدة بباقتها، والاسم وحده في مكانه", async () => {
    const { productId } = await newPackage();
    const base = { productId, clubId, canChangePublished: true, actor };
    const renamed: ServicePackageDraft = {
      ...DRAFT,
      identity: { ...DRAFT.identity, name: { ar: "باقة ثانية", en: "Second" } },
    };
    const first = await load(productId);
    const edit = { ...base, lockToken: first.lockToken, now: LATER };
    expect(unwrap(await updateServicePackage(db, { ...edit, draft: renamed })).newVersion).toBe(
      false,
    );
    expect(failure(await updateServicePackage(db, { ...edit, draft: renamed })).reason).toBe(
      "catalog.stale_edit",
    );
    const { lockToken } = await load(productId);
    const priced = { ...renamed, priceMinor: 12_000 };
    expect(
      unwrap(await updateServicePackage(db, { ...edit, lockToken, draft: priced })).newVersion,
    ).toBe(true);
    expect(await db.serviceOffer.count({ where: { version: { productId } } })).toBe(2);
    expect((await load(productId)).current?.price.amountMinor).toBe(12_000);
  });

  it("الفئة ثابتة، وتغيير المنشور يحتاج صلاحية النشر، والنادي الآخر لا يرى", async () => {
    const { productId } = await newPackage();
    const { lockToken } = await load(productId);
    const base = { productId, clubId, lockToken, canChangePublished: false, actor, now: LATER };
    const rehab = {
      ...DRAFT,
      terms: { ...DRAFT.terms, category: "rehab", private: true },
    } as const;
    expect(failure(await updateServicePackage(db, { ...base, draft: rehab })).reason).toBe(
      "service_offer.category_fixed",
    );
    const foreign = { ...base, clubId: otherClubId, draft: DRAFT };
    expect(failure(await updateServicePackage(db, foreign)).code).toBe("not_found");
    const status = { ...base, action: "publish", confirmLast: false } as const;
    expect(failure(await setProductStatus(db, status)).reason).toBe("catalog.kind_read_only");
    expect(unwrap(await setProductStatus(db, { ...status, kind: "service" })).status).toBe(
      "active",
    );
    const published = await load(productId);
    const edit = { ...base, lockToken: published.lockToken, draft: { ...DRAFT, priceMinor: 1 } };
    expect(failure(await updateServicePackage(db, edit)).reason).toBe("catalog.publish_required");
    expect(await listServicePackages(db, otherClubId, LATER)).toEqual([]);
    // الكتالوج العام يعدّها قابلة للبيع ببقائها على باقتها (`hasServiceOffer`)
    expect(await listCatalogProducts(db, clubId, "service", LATER)).toContainEqual(
      expect.objectContaining({ id: productId, sellable: true }),
    );
    expect((await getCatalogProduct(db, clubId, productId, LATER))?.sellable).toBe(true);
  });
});

describe("ملف المدرب", () => {
  it("صورة من مكتبة النادي وحده، وتُحسب مستعملة، والتعديل القديم يُرفض", async () => {
    const staff = await createTestStaff(db, clubId);
    const asset = await createTestAsset(db, clubId, staff.id);
    const coachId = await createTestCoach(db, clubId, "swimming", NOW);
    await db.serviceCoach.update({ where: { id: coachId }, data: { crmUserId: 7 } });
    const before = await getServiceCoach(db, clubId, coachId);
    const profile = { photoAssetId: asset.id, bio: { ar: "نبذة", en: "" }, certificates: ["أ"] };
    const input = {
      clubId,
      coachId,
      name: { ar: "مدرب", en: "Coach" },
      category: "swimming",
      active: true,
      profile,
      expectedUpdatedAt: before?.updatedAt ?? NOW,
      actor,
      now: LATER,
    } as const;
    unwrap(await saveServiceCoach(db, input));
    const coach = await getServiceCoach(db, clubId, coachId);
    expect(coach).toMatchObject({
      photo: { id: asset.id },
      bio: { ar: "نبذة" },
      certificates: ["أ"],
    });
    const saved = await db.serviceCoach.findUniqueOrThrow({ where: { id: coachId } });
    expect(saved.crmUserId).toBe(7);
    expect(isUnused(await assetUsage(db, asset.id))).toBe(false);
    expect(failure(await saveServiceCoach(db, input)).reason).toBe("coach.stale_edit");
    const foreign = await saveServiceCoach(db, { ...input, clubId: otherClubId });
    expect(failure(foreign).reason).toBe("coach.photo_unknown");
    expect(await getServiceCoach(db, otherClubId, coachId)).toBeNull();
  });
});

describe("المواعيد", () => {
  const startsAt = new Date(NOW.getTime() + DAY_MS);
  const slot = (coachId: string, weeks: number) => ({
    clubId,
    coachId,
    startsAt,
    endsAt: new Date(startsAt.getTime() + HOUR_MS),
    capacity: 2,
    facilityHours: TEST_OPEN_HOURS,
    weeks,
    actor,
    now: NOW,
  });

  it("تتكرر كل أسبوع، ويُتخطى الأسبوع المشغول ويُبلَّغ عنه", async () => {
    const coachId = await createTestCoach(db, clubId, "swimming", NOW);
    const taken = new Date(startsAt.getTime() + 7 * DAY_MS);
    await createTestSlot(db, { clubId, coachId, startsAt: taken, now: NOW });
    expect(unwrap(await createRepeatedSlots(db, slot(coachId, 3)))).toEqual({
      created: 2,
      skipped: [taken],
    });
    expect(failure(await createRepeatedSlots(db, slot(coachId, 1))).reason).toBe(
      "slot.coach_overlap",
    );
    expect(failure(await createRepeatedSlots(db, slot(coachId, 27))).reason).toBe(
      "slot.weeks_invalid",
    );
    const range = { from: NOW, until: new Date(NOW.getTime() + 30 * DAY_MS) };
    expect(await listServiceSlots(db, { clubId, ...range })).toHaveLength(3);
    expect(await listServiceSlots(db, { clubId: otherClubId, ...range })).toEqual([]);
  });

  it("الإلغاء بسببه في التدقيق، وعدد متأثرين تغيّر يعيد السؤال", async () => {
    const coachId = await createTestCoach(db, clubId, "swimming", NOW);
    const service = await createServiceProduct(db, clubId, 10_000, DRAFT.terms);
    const buyer = await buyService(db, service, testPhone(1), NOW);
    const slotId = await createTestSlot(db, { clubId, coachId, startsAt, now: NOW });
    const query = { clubId, slotId, now: LATER };
    expect(await listBookableCustomers(db, query)).toMatchObject([
      { entitlementId: buyer.entitlementId, sessionsRemaining: 2 },
    ]);
    unwrap(
      await bookServiceSlot(db, {
        clubId,
        entitlementId: buyer.entitlementId,
        slotId,
        by: { kind: "staff", actor },
        facilityHours: TEST_OPEN_HOURS,
        now: LATER,
      }),
    );
    expect(await listBookableCustomers(db, query)).toEqual([]);
    const detail = await getServiceSlot(db, clubId, slotId);
    expect(detail?.bookings).toMatchObject([{ status: "booked", customerPhoneE164: testPhone(1) }]);
    const cancel = { clubId, slotId, reason: "coach_unavailable", actor, now: LATER } as const;
    const stale = await cancelServiceSlot(db, { ...cancel, expectedBookings: 0 });
    expect(failure(stale).reason).toBe("slot.bookings_changed");
    unwrap(await cancelServiceSlot(db, { ...cancel, expectedBookings: 1 }));
    const audit = await db.auditLog.findFirst({ where: { action: "service_slot_cancelled" } });
    expect(audit?.data).toMatchObject({ reason: "coach_unavailable", cancelledBookings: 1 });
  });
});
