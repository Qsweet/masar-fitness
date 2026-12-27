import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, runPlansLaunch, type Db, type PlansLaunchRun } from "./index";
import {
  createPlan,
  createPromotion,
  resetCommerceTables,
  seedPlansLaunchWorld,
  TEST_NOW,
  testDatabaseUrl,
  unwrap,
  type PlansLaunchWorld,
} from "./test-support";

/** الإطلاق (القرار 186) بعد أن أكمل المالك بعض الباقات من اللوحة أو وضع عليها عروضه. */
const LATER = new Date(TEST_NOW.getTime() + 600_000);

let db: Db;
let world: PlansLaunchWorld;

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

beforeEach(async () => {
  await resetCommerceTables(db);
  world = await seedPlansLaunchWorld(db);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

const run = (overrides: Partial<PlansLaunchRun> = {}) =>
  runPlansLaunch(db, {
    apply: true,
    clubSlug: world.clubSlug,
    staffEmail: world.staffEmail,
    data: world.data,
    clock: () => LATER,
    ...overrides,
  });

const bySlug = (slug: string) =>
  db.product.findUniqueOrThrow({
    where: { slug },
    include: { versions: { include: { benefits: { orderBy: { sortOrder: "asc" } } } } },
  });
const setProduct = (slug: string, data: Parameters<Db["product"]["update"]>[0]["data"]) =>
  db.product.update({ where: { slug }, data });

describe("ما فعله المالك من اللوحة قبل الأمر", () => {
  const finalPrice = (productId: string, base: number, finalPriceMinor: number) =>
    createPromotion(db, world.clubId, {
      discountKind: "fixed_amount",
      finalPriceMinor,
      amountMinor: base - finalPriceMinor,
      percentBps: null,
      currency: "SAR",
      scope: "listed_products",
      products: { create: { productId } },
    });

  it("عروض السعر النهائي على باقات منشورة: للعلم وحده، والتنفيذ بلا إقرار، والعروض كما هي", async () => {
    await finalPrice(world.quarter.productId, 64_900, 39_900);
    await finalPrice(world.half.productId, 224_900, 79_000);
    await finalPrice(world.year.productId, 399_900, 149_900);
    const before = await db.promotion.findMany({ orderBy: { id: "asc" } });
    const { plan, text } = unwrap(await run({ apply: false }));
    expect(plan.promotions).toEqual([]);
    expect(plan.otherPromotions).toHaveLength(3);
    expect(text.join("\n")).toContain(`عروض المالك على ${world.quarter.slug}، للعلم`);
    expect(text.join("\n")).toContain("ساري: يُحصَّل 399.00");
    expect(unwrap(await run()).applied).toBe(true);
    expect(await db.promotion.findMany({ orderBy: { id: "asc" } })).toEqual(before);
  });

  it("المالك غيّر أسعار المنشور وعليها عروضه والشهر معها: لا رفض، ولا سعر ولا عرض يتغير", async () => {
    await setProduct("pi-one-month", { status: "active", summaryAr: "نص", summaryEn: "Mine" });
    const month = await bySlug("pi-one-month");
    const products = [world.half.productId, world.year.productId, month.id];
    await db.$transaction([
      db.$executeRaw`SET LOCAL session_replication_role = replica`,
      db.$executeRaw`UPDATE product_versions SET price_minor = 111000
        WHERE product_id = ANY(${products}::uuid[])`,
    ]);
    await finalPrice(month.id, 111_000, 29_900);
    await finalPrice(world.half.productId, 111_000, 74_900);
    const promotions = () => db.promotion.findMany({ orderBy: { id: "asc" } });
    const prices = () =>
      db.productVersion.findMany({
        where: { productId: { in: products } },
        orderBy: { id: "asc" },
        select: { id: true, priceMinor: true, validUntil: true },
      });
    const [before, pricesBefore] = [await promotions(), await prices()];
    const { plan } = unwrap(await run());
    expect(plan.promotions).toEqual([]);
    expect(await promotions()).toEqual(before);
    expect(await prices()).toEqual(pricesBefore);
    expect((await bySlug("pi-week-pass")).status).toBe("active");
  });

  it("الشهر منشور بنصوصه وعرضه و42 يومًا مخفي: سطر «منشورة من قبل»، ولا حرف يتغير", async () => {
    await setProduct("pi-one-month", {
      status: "active",
      summaryAr: "نص المالك",
      summaryEn: "Owner text",
      sortOrder: 9,
    });
    const month = await bySlug("pi-one-month");
    await db.productBenefit.create({
      data: {
        versionId: month.versions[0]?.id ?? "",
        labelAr: "ميزة المالك",
        labelEn: "Owner",
        sortOrder: 0,
      },
    });
    await finalPrice(month.id, 43_000, 25_000);
    await setProduct("pi-yalla-start-week", { status: "active", summaryAr: "أسبوع المالك" });
    await setProduct(world.hidden.program.slug, { status: "draft" });
    const owned = async () => [
      await bySlug("pi-one-month"),
      await bySlug("pi-yalla-start-week"),
      await bySlug(world.hidden.program.slug),
    ];
    const before = await owned();
    const { text } = unwrap(await run());
    expect(text).toContain("publish:pi-one-month: منشورة من قبل: لا تغيير");
    expect(text).toContain("publish:pi-yalla-start-week: منشورة من قبل: لا تغيير");
    expect(text).toContain(`hide:${world.hidden.program.slug}: غير معروض: لا تغيير`);
    expect(await owned()).toEqual(before);
    expect((await bySlug("pi-day-pass")).status).toBe("active");
  });

  it("الشهر منشور بلا مزايا: تُملأ مزاياه ويُضبط الترتيب، ونصه وسعره كما هما", async () => {
    await setProduct("pi-one-month", {
      status: "active",
      summaryAr: "نص المالك",
      summaryEn: "Mine",
    });
    const before = await bySlug("pi-one-month");
    const { text } = unwrap(await run());
    expect(text).toContain("pi-one-month: منشورة من قبل، وتُملأ مزاياها الفارغة وحدها");
    const after = await bySlug("pi-one-month");
    expect(after).toMatchObject({
      nameAr: before.nameAr,
      summaryAr: "نص المالك",
      summaryEn: "Mine",
      status: "active",
      sortOrder: 2,
    });
    expect(after.versions.map((version) => version.priceMinor)).toEqual([43_000]);
    expect(after.versions[0]?.benefits).toHaveLength(7);
    const orders = [world.quarter, world.half, world.year].map(
      async (plan) => (await bySlug(plan.slug)).sortOrder,
    );
    expect(await Promise.all(orders)).toEqual([3, 4, 5]);

    // حذفها المالك بعد الإطلاق: لا تعود
    await db.productBenefit.deleteMany({ where: { versionId: after.versions[0]?.id ?? "" } });
    unwrap(await run());
    expect((await bySlug("pi-one-month")).versions[0]?.benefits).toHaveLength(0);
  });

  it("شهر نشره المالك بمعرّف آخر: لا يُنشر شهر ثانٍ بجانبه", async () => {
    const own = await createPlan(db, world.clubId, { durationMonths: 1, priceMinor: 43_000 });
    const { text } = unwrap(await run());
    expect(text).toContain(`publish:pi-one-month: المدة نفسها منشورة في ${own.slug}: لم تُنشر`);
    expect((await bySlug("pi-one-month")).status).toBe("draft");
  });
});
