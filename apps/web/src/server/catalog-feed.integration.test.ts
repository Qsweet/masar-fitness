import { createDb, createOrder, quoteCart, type Db } from "@masar/db";
import {
  createApprovedDigitalProgram,
  createPass,
  createPlan,
  createPromotion,
  createTestClub,
  orderInput,
  resetCommerceTables,
  TEST_DIGITAL_ACCESS_DAYS,
  TEST_NOW,
  testDatabaseUrl,
  unwrap,
  type TestProduct,
} from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * قائمة الأسعار العامة (القرار 188) على قاعدة حقيقية: سعر كل عنصر هو ما يحسبه عرض السعر ويكتبه الطلب، بعرض
 * وبلا عرض، ولا يخرج فيها ما ليس معروضًا للزائر. أسعار اختبار.
 */
const env = { CHECKOUT_ENABLED: true, CHECKOUT_PREVIEW: false, online: true, onlineSales: true };
vi.mock("@/server/env", () => ({
  getEnv: () => ({
    DATABASE_URL: testDatabaseUrl(),
    SITE_URL: "https://club.example",
    YALLA_START_DOMAIN: "yalla.example",
    CHECKOUT_ENABLED: env.CHECKOUT_ENABLED,
    CHECKOUT_PREVIEW: env.CHECKOUT_PREVIEW,
  }),
}));
vi.mock("@/server/online/config", () => ({
  DEMO_SLUG: "be-strong-preview",
  onlinePreview: () => false,
  onlineLinkVisible: () => env.online,
  onlineSalesOpen: () => env.onlineSales,
}));

const { feedMaxAge, readCatalogFeed } = await import("./catalog-feed");
const { GET } = await import("../app/api/catalog/route");

const PLAN_PRICE = 154_900;
const MINUTE_MS = 60_000;
const later = (minutes: number) => new Date(TEST_NOW.getTime() + minutes * MINUTE_MS);

let db: Db;
let clubId = "";
let plan: TestProduct;
let pass: TestProduct;
let program: TestProduct;

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});
beforeEach(async () => {
  Object.assign(env, { CHECKOUT_ENABLED: true, CHECKOUT_PREVIEW: false });
  Object.assign(env, { online: true, onlineSales: true });
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  plan = await createPlan(db, clubId, {
    priceMinor: PLAN_PRICE,
    durationMonths: 6,
    bonusMonths: 1,
  });
  pass = await createPass(db, clubId, { priceMinor: 5_000, durationDays: 1 });
  program = (await createApprovedDigitalProgram(db, clubId, 29_900)).program;
});
afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function item(slug: string, now = later(1)) {
  return (await readCatalogFeed(now)).items.find((entry) => entry.slug === slug);
}

const quoted = async (slug: string, now = later(1)) =>
  unwrap(await quoteCart(db, { planSlug: slug, addonSlugs: [], couponCode: null }, now)).total
    .amountMinor;

describe("المحتوى", () => {
  it("العضوية والتذكرة ومدة يلا ستارت بحقولها المعلنة وحدها", async () => {
    const feed = await readCatalogFeed(later(1));
    expect(feed.items).toEqual([
      {
        slug: plan.slug,
        kind: "membership",
        name: { ar: "منتج اختبار", en: "Test product" },
        duration: { unit: "month", paid: 6, bonus: 1, total: 7 },
        basePriceMinor: PLAN_PRICE,
        priceMinor: PLAN_PRICE,
        promotion: null,
        pageUrl: `https://club.example/memberships/${plan.slug}`,
        checkoutUrl: `https://club.example/checkout/${plan.slug}`,
      },
      expect.objectContaining({
        slug: pass.slug,
        kind: "pass",
        duration: { unit: "day", paid: 1, bonus: 0, total: 1 },
        priceMinor: 5_000,
        pageUrl: "https://club.example/memberships",
      }),
      expect.objectContaining({
        slug: program.slug,
        kind: "online",
        duration: {
          unit: "day",
          paid: TEST_DIGITAL_ACCESS_DAYS,
          bonus: 0,
          total: TEST_DIGITAL_ACCESS_DAYS,
        },
        priceMinor: 29_900,
        checkoutUrl: `https://yalla.example/online/program/${program.slug}`,
      }),
    ]);
    expect(Object.keys(feed).sort()).toEqual([
      "currency",
      "generatedAt",
      "hash",
      "items",
      "schema",
    ]);
    expect(JSON.stringify(feed)).not.toContain(plan.productId);
  });

  it("المخفي والمؤرشف وما انتهت نسخته : لا تظهر", async () => {
    await db.product.update({ where: { id: plan.productId }, data: { status: "draft" } });
    await db.product.update({ where: { id: pass.productId }, data: { status: "archived" } });
    await db.product.update({ where: { id: program.productId }, data: { status: "archived" } });
    const ended = await createPlan(db, clubId, { priceMinor: 100, durationMonths: 1 });
    await db.productVersion.update({
      where: { id: ended.versionId },
      data: { validUntil: TEST_NOW },
    });
    expect((await readCatalogFeed(later(1))).items).toEqual([]);
  });

  it("الشراء مغلق أو معاينة: الأسعار باقية بلا رابط شراء، ويلا ستارت مغلقة لا تظهر", async () => {
    env.CHECKOUT_PREVIEW = true;
    env.onlineSales = false;
    expect(await item(plan.slug)).toMatchObject({ priceMinor: PLAN_PRICE, checkoutUrl: null });
    expect((await item(program.slug))?.checkoutUrl).toBeNull();
    env.CHECKOUT_PREVIEW = false;
    env.CHECKOUT_ENABLED = false;
    env.online = false;
    expect(await item(pass.slug)).toMatchObject({ checkoutUrl: null });
    expect(await item(program.slug)).toBeUndefined();
  });

  it("البصمة ثابتة مع الوقت وتتغير مع السعر", async () => {
    const [first, second] = [await readCatalogFeed(later(1)), await readCatalogFeed(later(2))];
    expect(second.hash).toBe(first.hash);
    expect(second.generatedAt).not.toBe(first.generatedAt);
    await createPromotion(db, clubId);
    expect((await readCatalogFeed(later(2))).hash).not.toBe(first.hash);
  });
});

describe("السعر هو ما يُحصَّل", () => {
  it("بلا عرض وبعرض تلقائي: كل عنصر يساوي عرض السعر، والطلب يُكتب به", async () => {
    for (const withPromotion of [false, true]) {
      if (withPromotion) {
        await createPromotion(db, clubId);
      }
      const { items } = await readCatalogFeed(later(1));
      expect(items).toHaveLength(3);
      for (const entry of items) {
        expect(entry.priceMinor).toBe(await quoted(entry.slug));
        expect(entry.promotion !== null).toBe(withPromotion);
        expect(entry.priceMinor < entry.basePriceMinor).toBe(withPromotion);
      }
    }
    const price = (await item(plan.slug))?.priceMinor ?? 0;
    unwrap(await createOrder(db, orderInput(plan.slug, price, { now: later(1) })));
  });

  it("قبل نافذة العرض وفيها وبعدها، بنهايته الحقيقية", async () => {
    const [startsAt, endsAt] = [later(10), later(20)];
    await createPromotion(db, clubId, { startsAt, endsAt });
    for (const [minute, active] of [
      [9, false],
      [10, true],
      [19, true],
      [20, false],
    ] as const) {
      const entry = await item(plan.slug, later(minute));
      expect(entry?.priceMinor).toBe(await quoted(plan.slug, later(minute)));
      expect(entry?.basePriceMinor).toBe(PLAN_PRICE);
      expect(entry?.promotion?.endsAt ?? null).toBe(active ? endsAt.toISOString() : null);
    }
  });

  it("كوبون وعرض بحد لكل عميل: لا أثر لهما ولا ذكر (سعر الأعضاء للخدمات وحدها، وليست هنا)", async () => {
    const before = await readCatalogFeed(later(1));
    await createPromotion(db, clubId, { code: "SECRET10", nameAr: "كوبون سري" });
    await createPromotion(db, clubId, { maxRedemptionsPerCustomer: 1, nameAr: "مرة لكل عميل" });
    expect((await readCatalogFeed(later(1))).hash).toBe(before.hash);
  });
});

describe("التخزين المؤقت", () => {
  it("دقيقة على الأكثر، ولا يتجاوز نهاية العرض", async () => {
    expect(feedMaxAge(await readCatalogFeed(later(1)))).toBe(60);
    await createPromotion(db, clubId, { endsAt: new Date(later(1).getTime() + 15_500) });
    expect(feedMaxAge(await readCatalogFeed(later(1)))).toBe(15);
  });

  it("الواجهة: JSON عام بترويسة التخزين، وعطل القاعدة خطأ لا قائمة فارغة", async () => {
    const request = new Request("https://club.example/api/catalog");
    const response = await GET(request, undefined);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=60");
    expect(await response.json()).toMatchObject({ schema: 1, currency: "SAR" });
    const failing = vi.spyOn(JSON, "stringify").mockImplementationOnce(() => {
      throw new Error("boom");
    });
    const failed = await GET(request, undefined);
    failing.mockRestore();
    expect(failed.status).toBe(500);
    expect(failed.headers.get("Cache-Control")).toBe("no-store");
  });
});
