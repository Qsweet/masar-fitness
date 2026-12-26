import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  listMembershipPlans,
  PROMOTIONS_NOT_ACKNOWLEDGED,
  quoteCart,
  runPriceImport,
  type Db,
  type PriceImportRun,
} from "./index";
import {
  createPromotion,
  resetCommerceTables,
  seedPriceImportWorld,
  TEST_NOW,
  TEST_PRICES,
  testDatabaseUrl,
  unwrap,
  type PriceImportWorld,
} from "./test-support";

/**
 * عروض قائمة تحت استيراد الأسعار (القرار 174): 3 أشهر بـ1,549 وعرض تلقائي 500 ريال تصير 649 فتُباع بـ149.
 * الخطة تذكر كل عرض بسعره المحصَّل من المحرك، والتطبيق مرفوض حتى إقرار صريح.
 */
const later = (minutes: number) => new Date(TEST_NOW.getTime() + minutes * 60_000);
const FIXED_500 = {
  discountKind: "fixed_amount",
  amountMinor: 50_000,
  percentBps: null,
  currency: "SAR",
} as const;

let db: Db;
let world: PriceImportWorld;

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

beforeEach(async () => {
  await resetCommerceTables(db);
  world = await seedPriceImportWorld(db);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

function run(overrides: Partial<PriceImportRun> = {}) {
  return runPriceImport(db, {
    apply: false,
    clubSlug: world.clubSlug,
    staffEmail: world.staffEmail,
    data: TEST_PRICES,
    now: later(10),
    ...overrides,
  });
}

function forProduct(productId: string, overrides: Parameters<typeof createPromotion>[2] = {}) {
  return createPromotion(db, world.clubId, {
    scope: "listed_products",
    products: { create: { productId } },
    ...overrides,
  });
}

/** سطور الخطة: لكل سطر أزواج (سعر محصَّل، منطبق). */
async function charged(overrides: Partial<PriceImportRun> = {}) {
  const { plan, text } = unwrap(await run(overrides));
  const effects = Object.fromEntries(
    plan.promotions.map((line) => [
      line.lineId,
      line.promotions.map(({ effect }) => [effect.charged?.amountMinor ?? null, effect.applied]),
    ]),
  );
  return { effects, text: text.join("\n") };
}

async function writes() {
  const versions = await db.productVersion.count({
    where: { product: { clubId: world.clubId } },
  });
  return { versions, audits: await db.auditLog.count({ where: { clubId: world.clubId } }) };
}

async function sellingPrice(slug: string, now: Date) {
  return (await listMembershipPlans(db, now)).find((plan) => plan.slug === slug)?.price.amountMinor;
}

describe("باقة نادٍ: 1,549 بعرض تلقائي 500 ريال", () => {
  it("الخطة تذكر العرض وسعر 149، والتطبيق مرفوض بلا كتابة، ومع الإقرار يُباع بما ذُكر", async () => {
    await forProduct(world.quarter.productId, FIXED_500);
    expect(await sellingPrice(world.quarter.slug, later(9))).toBe(104_900);

    const { effects, text } = await charged();
    expect(effects).toEqual({ "club:months:3": [[14_900, true]] });
    expect(text).toContain("عرض تلقائي «عرض اختبار»، على هذا المنتج، ساري: يُحصَّل 149.00");

    const before = await writes();
    expect(await run({ apply: true })).toMatchObject({
      ok: false,
      error: { reason: PROMOTIONS_NOT_ACKNOWLEDGED },
    });
    expect(await writes()).toEqual(before);
    expect(await sellingPrice(world.quarter.slug, later(11))).toBe(104_900);

    unwrap(await run({ apply: true, acknowledgePromotions: true }));
    expect(await sellingPrice(world.quarter.slug, later(11))).toBe(14_900);
  });

  it("إيقاف العرض قبل التطبيق: لا رفض، والبيع بـ649", async () => {
    const id = await forProduct(world.quarter.productId, FIXED_500);
    await db.promotion.update({ where: { id }, data: { status: "paused" } });
    expect((await charged()).effects).toEqual({});
    unwrap(await run({ apply: true }));
    expect(await sellingPrice(world.quarter.slug, later(11))).toBe(64_900);
  });

  it("المجدول والكوبون والمقيَّد بجمهور تُذكر بسعرها، والمنتهي وما على سطر لا يتغير لا يُذكر", async () => {
    await forProduct(world.quarter.productId, { ...FIXED_500, startsAt: later(60) });
    await forProduct(world.quarter.productId, { ...FIXED_500, code: "SAVE500" });
    await forProduct(world.quarter.productId, {
      percentBps: 1_000,
      audience: "existing_customer",
      maxRedemptionsPerCustomer: 1,
    });
    await forProduct(world.year.productId, { ...FIXED_500, endsAt: later(5) });
    await forProduct(world.half.productId, FIXED_500);
    const { effects, text } = await charged();
    expect(Object.keys(effects)).toEqual(["club:months:3"]);
    expect(new Set(effects["club:months:3"]?.map(([price]) => price))).toEqual(
      new Set([14_900, 58_410]),
    );
    expect(effects["club:months:3"]).toHaveLength(3);
    expect(text).toMatch(/مجدول من \d{4}-\d{2}-\d{2}: يُحصَّل 149\.00/u);
    expect(text).toContain("كوبون SAVE500");
    expect((await run({ apply: true })).ok).toBe(false);
  });

  it("كوبون فوق عرض تلقائي متراكم: السعر المذكور هو ما يسعّره الشراء بعد التطبيق", async () => {
    await forProduct(world.quarter.productId, { ...FIXED_500, stackable: true });
    await forProduct(world.quarter.productId, {
      code: "EXTRA10",
      percentBps: 1_000,
      stackable: true,
    });
    const { effects } = await charged();
    expect(effects["club:months:3"]).toEqual(
      expect.arrayContaining([
        [14_900, true],
        [13_410, true],
      ]),
    );
    unwrap(await run({ apply: true, acknowledgePromotions: true }));
    const quote = unwrap(
      await quoteCart(
        db,
        { planSlug: world.quarter.slug, addonSlugs: [], couponCode: "EXTRA10" as never },
        later(11),
      ),
    );
    expect(quote.total.amountMinor).toBe(13_410);
  });

  it("عرض بسعر نهائي أعلى من السعر الجديد: يُذكر أنه لا ينطبق، ويلزم الإقرار", async () => {
    await forProduct(world.quarter.productId, { ...FIXED_500, finalPriceMinor: 104_900 });
    const { effects, text } = await charged();
    expect(effects).toEqual({ "club:months:3": [[64_900, false]] });
    expect(text).toContain("ولا ينطبق");
    expect((await run({ apply: true })).ok).toBe(false);
  });
});

describe("على كل المنتجات", () => {
  it("يُذكر تحت كل سطر يُكتب سعره، المنتج الجديد منها، ولا يُذكر تحت ما لا يتغير", async () => {
    await createPromotion(db, world.clubId, FIXED_500);
    const { effects, text } = await charged();
    expect(effects).toMatchObject({
      "club:months:3": [[14_900, true]],
      "club:months:12": [[349_900, true]],
      // خصم يبلغ السعر كله لا ينطبق في المحرك: التذكرة تُباع بسعرها
      "club:days:1": [[11_500, false]],
      "digital:days:90": [[79_900, true]],
    });
    expect(effects).not.toHaveProperty("club:months:6");
    expect(effects).not.toHaveProperty("digital:days:30");
    expect(text).toContain("على كل المنتجات");
  });
});

describe("يلا ستارت: برنامج يُسعَّر من جديد تحت عرض", () => {
  it("شهر بـ999 وعرض 400 ريال: الخطة تقول 99، والتطبيق مرفوض حتى الإقرار", async () => {
    const { versionId, productId } = world.program.program;
    await db.$executeRaw`ALTER TABLE product_versions DISABLE TRIGGER USER`;
    await db.$executeRaw`UPDATE product_versions SET price_minor = 99900 WHERE id = ${versionId}::uuid`;
    await db.$executeRaw`ALTER TABLE product_versions ENABLE TRIGGER USER`;
    await forProduct(productId, { ...FIXED_500, amountMinor: 40_000 });

    const { effects, text } = await charged();
    expect(effects).toEqual({ "digital:days:30": [[9_900, true]] });
    expect(text).toContain("السعر 999.00 ← 499.00");
    expect(text).toContain("يُحصَّل 99.00");
    const before = await writes();
    expect(await run({ apply: true })).toMatchObject({
      ok: false,
      error: { reason: PROMOTIONS_NOT_ACKNOWLEDGED },
    });
    expect(await writes()).toEqual(before);
    unwrap(await run({ apply: true, acknowledgePromotions: true }));
  });
});
