import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  changeDigitalOffer,
  createDb,
  createOrder,
  markOrderPaid,
  staffActor,
  type ChangeDigitalOfferInput,
  type Db,
} from "./index";
import {
  createApprovedDigitalProgram,
  createTestClub,
  createTestStaff,
  orderInput,
  resetCommerceTables,
  TEST_DIGITAL_ACCESS_DAYS,
  TEST_NOW,
  testDatabaseUrl,
  unwrap,
  type ApprovedDigitalProgram,
} from "./test-support";

/** تعديل مدة الوصول من اللوحة (EA-049). */
const PRICE = 49_900;
const NEW_DAYS = 90;
const MS_PER_DAY = 86_400_000;
const later = (minutes: number) => new Date(TEST_NOW.getTime() + minutes * 60_000);

let db: Db;
let clubId: string;
let staffId: string;
let approved: ApprovedDigitalProgram;

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

beforeEach(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db, { membershipStartRule: null });
  staffId = (await createTestStaff(db, clubId, { role: "owner" })).id;
  approved = await createApprovedDigitalProgram(db, clubId, PRICE);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

function change(overrides: Partial<ChangeDigitalOfferInput> = {}) {
  return changeDigitalOffer(db, {
    versionId: approved.program.versionId,
    clubId,
    accessDays: NEW_DAYS,
    content: { sessions: [], edited: true },
    auditData: () => ({ waterCups: 8, proteinGrams: 140 }),
    canChangePublished: true,
    staffId,
    actor: staffActor(staffId),
    now: later(1),
    ...overrides,
  });
}

function purchase(versionId: string, now: Date) {
  return orderInput(approved.program.slug, PRICE, {
    now,
    digital: { ...approved.checkout, versionId },
  });
}

async function pay(orderId: string, now: Date) {
  unwrap(
    await markOrderPaid(db, {
      orderId,
      now,
      actor: "provider",
      payment: {
        provider: "test",
        providerPaymentId: orderId,
        amountMinor: PRICE,
        currency: "SAR",
      },
    }),
  );
  const row = await db.digitalEnrollment.findUniqueOrThrow({ where: { orderId } });
  return ((row.expiresAt?.getTime() ?? 0) - (row.grantedAt?.getTime() ?? 0)) / MS_PER_DAY;
}

describe("تغيير مدة الوصول", () => {
  it("نسخة جديدة بالسعر نفسه، ومن اشترى قبلها يُفعَّل على مدته، والمشتري الجديد على الجديدة", async () => {
    const before = unwrap(
      await createOrder(db, purchase(approved.program.versionId, TEST_NOW)),
    ).orderId;
    const changed = unwrap(await change());
    expect(changed.written).toBe("version");

    const [old, next] = await Promise.all(
      [approved.program.versionId, changed.versionId].map((versionId) =>
        db.digitalOffer.findUniqueOrThrow({ where: { versionId }, include: { version: true } }),
      ),
    );
    expect(old).toMatchObject({
      accessDays: TEST_DIGITAL_ACCESS_DAYS,
      content: { sessions: [] },
      version: { validUntil: later(1) },
    });
    expect(next).toMatchObject({
      accessDays: NEW_DAYS,
      content: { sessions: [], edited: true },
      approvedById: staffId,
      version: { priceMinor: PRICE, validFrom: later(1), validUntil: null },
    });

    // الطلب المعلّق على النسخة القديمة يُفعَّل بمدته التي اشتراها
    expect(await pay(before, later(2))).toBe(TEST_DIGITAL_ACCESS_DAYS);
    // شاشة شراء رُسمت قبل التغيير: يُطلب من العميل تجديدها ولا يُباع له شرط آخر
    expect(await createOrder(db, purchase(approved.program.versionId, later(3)))).toMatchObject({
      ok: false,
      error: { reason: "cart.digital_offer_changed" },
    });
    const after = unwrap(await createOrder(db, purchase(changed.versionId, later(3)))).orderId;
    expect(await pay(after, later(4))).toBe(NEW_DAYS);

    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "product_version_created" },
    });
    expect(audit.data).toMatchObject({
      changed: "access_days",
      accessDays: NEW_DAYS,
      previousAccessDays: TEST_DIGITAL_ACCESS_DAYS,
      previousVersionId: approved.program.versionId,
    });
  });

  it("المدة نفسها: المحتوى يُحفظ في مكانه بلا نسخة", async () => {
    const changed = unwrap(await change({ accessDays: TEST_DIGITAL_ACCESS_DAYS }));
    expect(changed).toEqual({
      written: "content",
      versionId: approved.program.versionId,
      sharedWith: 0,
    });
    expect(
      await db.productVersion.count({ where: { productId: approved.program.productId } }),
    ).toBe(1);
    expect(await db.auditLog.count({ where: { action: "online.offer.updated" } })).toBe(1);
  });

  it("سطر التدقيق يحمل بيانات المستدعي مبنية على المحتوى السابق، ولا تستبدل حقول الخدمة", async () => {
    const auditData = (previous: unknown) => ({
      before: JSON.stringify(previous),
      staffId: "spoofed",
      accessDays: 1,
    });
    const before = JSON.stringify({ sessions: [] });
    unwrap(await change({ accessDays: TEST_DIGITAL_ACCESS_DAYS, auditData }));
    unwrap(await change({ auditData, now: later(2) }));
    const rows = await db.auditLog.findMany({
      where: { action: { in: ["online.offer.updated", "product_version_created"] } },
      orderBy: { createdAt: "asc" },
    });
    expect(rows.map(({ data }) => data)).toMatchObject([
      { before, staffId, accessDays: TEST_DIGITAL_ACCESS_DAYS },
      {
        before: expect.stringContaining("edited") as unknown,
        accessDays: NEW_DAYS,
        changed: "access_days",
      },
    ]);
  });

  it("محرران متزامنان: نسخة واحدة تُفتح والثاني يُرفض", async () => {
    const results = await Promise.all([change(), change({ accessDays: 180, now: later(2) })]);
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    expect(results.find(({ ok }) => !ok)).toMatchObject({
      error: { reason: "catalog.stale_edit" },
    });
    expect(
      await db.productVersion.count({ where: { productId: approved.program.productId } }),
    ).toBe(2);
  });

  it("نسخة سابقة، وبلا صلاحية نشر، ونادٍ آخر: مرفوضة بلا كتابة", async () => {
    expect(await change({ canChangePublished: false })).toMatchObject({
      error: { reason: "catalog.publish_required" },
    });
    expect(await change({ clubId: await createTestClub(db) })).toMatchObject({
      error: { reason: "catalog.product_not_found" },
    });
    unwrap(await change());
    expect(await change({ accessDays: 180, now: later(5) })).toMatchObject({
      error: { reason: "catalog.stale_edit" },
    });
    // محتوى النسخة السابقة يبقى قابلًا للتحرير لمن اشترى بها
    unwrap(await change({ accessDays: TEST_DIGITAL_ACCESS_DAYS, now: later(5) }));
    expect(
      await db.productVersion.count({ where: { productId: approved.program.productId } }),
    ).toBe(2);
  });
});
