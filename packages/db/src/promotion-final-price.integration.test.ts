import { randomUUID } from "node:crypto";
import { money, validatePromotionDraft, type PromotionDraftInput } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  changeProductVersion,
  createDb,
  createOrder,
  createPromotion,
  getCatalogProduct,
  getPromotionDetail,
  listingPrices,
  quoteCart,
  setPromotionStatus,
  staffActor,
  updatePromotion,
  type Db,
} from "./index";
import { promotionDraft } from "./test-support/catalog-admin-fixtures";
import {
  createDigitalProgram,
  createPlan,
  createTestClub,
  TEST_NOW,
  type TestProduct,
} from "./test-support/commerce-fixtures";
import { couponCode, orderInput, testDatabaseUrl, unwrap } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff } from "./test-support/staff-fixtures";

/**
 * عرض بسعر نهائي لمنتج واحد (القرار 174): المالك يكتب السعر الذي يدفعه العميل، والخصم يُشتق من سعر الكتالوج.
 * السعر المشطوب من الكتالوج وحده (القرار 167). تغيّر سعر الكتالوج والعرض ساري: السعر النهائي يبقى كما كُتب،
 * ويتوقف العرض إن نزل سعر الكتالوج إليه أو دونه. أسعار اختبار.
 */
const BASE = 154_900;
const FINAL = 64_900;
const later = (minutes: number) => new Date(TEST_NOW.getTime() + minutes * 60_000);

let db: Db;
let clubId: string;
let actor: ReturnType<typeof staffActor>;
let plan: TestProduct;
let other: TestProduct;

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

beforeEach(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  actor = staffActor((await createTestStaff(db, clubId, { role: "owner" })).id);
  plan = await createPlan(db, clubId, { priceMinor: BASE, durationMonths: 3 });
  other = await createPlan(db, clubId, { priceMinor: 300_000, durationMonths: 6 });
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

function draft(change: Partial<PromotionDraftInput> = {}) {
  return promotionDraft({
    type: "automatic",
    code: "",
    discountKind: "final_price",
    finalPrice: "649",
    scope: "listed_products",
    productIds: [plan.productId],
    ...change,
  });
}

function create(change: Partial<PromotionDraftInput> = {}, promotionId: string = randomUUID()) {
  return createPromotion(db, { promotionId, clubId, draft: draft(change), actor, now: TEST_NOW });
}

async function activate(promotionId: string, now = later(1)) {
  const detail = await getPromotionDetail(db, clubId, promotionId, now);
  unwrap(
    await setPromotionStatus(db, {
      promotionId,
      clubId,
      lockToken: detail?.lockToken ?? "",
      action: "activate",
      actor,
      now,
    }),
  );
}

async function live(change: Partial<PromotionDraftInput> = {}): Promise<string> {
  const { promotionId } = unwrap(await create(change));
  await activate(promotionId);
  return promotionId;
}

async function reprice(product: TestProduct, priceMinor: number, now: Date) {
  const detail = await getCatalogProduct(db, clubId, product.productId, now);
  unwrap(
    await changeProductVersion(db, {
      productId: product.productId,
      clubId,
      lockToken: detail?.lockToken ?? "",
      terms: {
        priceMinor,
        durationMonths: 3,
        durationDays: null,
        bonusMonths: 0,
        benefits: detail?.currentVersion?.benefits ?? [],
      },
      canChangePublished: true,
      actor,
      now,
    }),
  );
}

/** المعروض في القائمة، وعرض السعر، والطلب المكتوب: الثلاثة بسعر واحد. */
async function prices(now: Date, basePrice: number) {
  const listed = {
    productId: plan.productId,
    kind: "membership" as const,
    listPrice: money(basePrice),
    paidMonths: 3,
    paidDays: null,
  };
  const listing = (await listingPrices(db, clubId, [listed], now)).get(plan.productId);
  const request = { planSlug: plan.slug, addonSlugs: [], couponCode: null };
  const quote = unwrap(await quoteCart(db, request, now));
  const total = quote.total.amountMinor;
  const order = unwrap(await createOrder(db, orderInput(plan.slug, total, { now })));
  const discounts = await db.orderDiscount.findMany({ where: { orderId: order.orderId } });
  return {
    pay: listing?.price.amountMinor,
    struck: listing?.discount?.listPrice.amountMinor ?? null,
    quote: total,
    discount: discounts.map((row) => row.amountMinor),
  };
}

describe("الحفظ", () => {
  it("يُخزَّن السعر النهائي وخصمه المشتق من سعر الكتالوج، والمعروض والمحصَّل هو السعر المكتوب", async () => {
    const promotionId = await live();
    const row = await db.promotion.findUniqueOrThrow({ where: { id: promotionId } });
    expect(row).toMatchObject({
      discountKind: "fixed_amount",
      finalPriceMinor: FINAL,
      amountMinor: BASE - FINAL,
      currency: "SAR",
      scope: "listed_products",
    });
    expect(await prices(later(2), BASE)).toEqual({
      pay: FINAL,
      struck: BASE,
      quote: FINAL,
      discount: [BASE - FINAL],
    });
    const audit = await db.auditLog.findFirstOrThrow({ where: { action: "promotion_created" } });
    expect(audit.data).toMatchObject({ finalPriceMinor: FINAL, amountMinor: BASE - FINAL });
  });

  it.each([
    ["يساوي سعر الكتالوج", "1549"],
    ["أعلى من سعر الكتالوج", "1600"],
  ])("سعر %s مرفوض ولا يُكتب شيء", async (_label, finalPrice) => {
    expect(await create({ finalPrice })).toMatchObject({
      ok: false,
      error: { reason: "promotion.final_price_not_below_base", field: "finalPrice" },
    });
    expect(await db.promotion.count()).toBe(0);
  });

  it("منتج واحد محدَّد فقط، وسعر موجب", () => {
    const check = (change: Partial<PromotionDraftInput>) =>
      validatePromotionDraft(
        {
          type: "automatic",
          code: "",
          nameAr: "عرض",
          nameEn: "Offer",
          discountKind: "final_price",
          percent: "",
          amount: "",
          finalPrice: "649",
          scope: "listed_products",
          productIds: [plan.productId],
          startsAt: "2026-01-01T00:00",
          endsAt: "",
          maxRedemptions: "",
          maxPerCustomer: "",
          stackable: false,
          audience: "anyone",
          ...change,
        },
        { currency: "SAR", timeZone: "Asia/Riyadh" },
      );
    expect(check({}).ok).toBe(true);
    expect(check({ productIds: [plan.productId, other.productId] })).toMatchObject({
      ok: false,
      error: [{ field: "scope", reason: "promotion.final_price_one_product" }],
    });
    expect(check({ scope: "all_products", productIds: [] })).toMatchObject({ ok: false });
    expect(check({ finalPrice: "0" })).toMatchObject({
      ok: false,
      error: [{ field: "finalPrice", reason: "promotion.amount_not_positive" }],
    });
    expect(check({ finalPrice: "" }).ok).toBe(false);
  });

  it("القاعدة: سعر نهائي غير موجب، أو مع نسبة، أو لكل المنتجات مرفوض", async () => {
    const promotionId = await live();
    const set = (sql: string) =>
      db.$executeRawUnsafe(`UPDATE promotions SET ${sql} WHERE id = '${promotionId}'::uuid`);
    await expect(set("final_price_minor = 0")).rejects.toThrow("promotions_final_price_shape");
    await expect(set("scope = 'all_products'")).rejects.toThrow("promotions_final_price_shape");
    await expect(
      set("discount_kind = 'percentage', percent_bps = 1000, amount_minor = NULL, currency = NULL"),
    ).rejects.toThrow("promotions_final_price_shape");
  });

  it("كوبون بسعر نهائي، وبرنامج رقمي بسعر نهائي", async () => {
    await live({ type: "coupon", code: "FINAL649" });
    const request = { planSlug: plan.slug, addonSlugs: [], couponCode: couponCode("FINAL649") };
    expect(unwrap(await quoteCart(db, request, later(2))).total.amountMinor).toBe(FINAL);
    // بلا رمز: سعر الكتالوج، ولا سعر مشطوب لعرض بكوبون (القرار 167)
    expect((await prices(later(2), BASE)).struck).toBeNull();

    const program = await createDigitalProgram(db, clubId, { priceMinor: 129_900 });
    await live({ finalPrice: "999", productIds: [program.productId] });
    const listed = {
      productId: program.productId,
      kind: "digital_program" as const,
      listPrice: money(129_900),
      paidMonths: null,
      paidDays: null,
    };
    const listing = (await listingPrices(db, clubId, [listed], later(2))).get(program.productId);
    expect(listing).toMatchObject({
      price: { amountMinor: 99_900 },
      discount: { listPrice: { amountMinor: 129_900 } },
    });
  });
});

describe("سعر الكتالوج يتغير والعرض ساري", () => {
  it("ارتفع أو نزل وبقي أعلى: السعر النهائي كما كُتب، والمشطوب سعر الكتالوج الجديد", async () => {
    await live();
    await reprice(plan, 200_000, later(3));
    expect(await prices(later(4), 200_000)).toEqual({
      pay: FINAL,
      struck: 200_000,
      quote: FINAL,
      discount: [200_000 - FINAL],
    });
    await reprice(plan, 70_000, later(5));
    expect(await prices(later(6), 70_000)).toEqual({
      pay: FINAL,
      struck: 70_000,
      quote: FINAL,
      discount: [70_000 - FINAL],
    });
  });

  it.each([
    ["إلى السعر النهائي نفسه", FINAL],
    ["دون السعر النهائي", 60_000],
  ])("نزل %s: العرض يتوقف وحده، ويُباع بسعر الكتالوج بلا شطب", async (_label, base) => {
    const promotionId = await live();
    await reprice(plan, base, later(3));
    expect(await prices(later(4), base)).toEqual({
      pay: base,
      struck: null,
      quote: base,
      discount: [],
    });
    // العرض نفسه لم يُمس: يعود وحده حين يرتفع سعر الكتالوج
    const row = await db.promotion.findUniqueOrThrow({ where: { id: promotionId } });
    expect(row).toMatchObject({ status: "active", finalPriceMinor: FINAL });
    await reprice(plan, 100_000, later(5));
    expect(await prices(later(6), 100_000)).toMatchObject({ pay: FINAL, struck: 100_000 });
  });
});

describe("التعديل", () => {
  async function update(promotionId: string, change: Partial<PromotionDraftInput>, now: Date) {
    const detail = await getPromotionDetail(db, clubId, promotionId, now);
    return updatePromotion(db, {
      promotionId,
      clubId,
      lockToken: detail?.lockToken ?? "",
      draft: draft(change),
      actor,
      now,
    });
  }

  it("سعر نهائي جديد يُشتق من سعر الكتالوج الآن، ولا يُقبل إن لم ينزل عنه", async () => {
    const { promotionId } = unwrap(await create());
    await reprice(plan, 100_000, later(2));
    unwrap(await update(promotionId, { finalPrice: "799" }, later(3)));
    const row = await db.promotion.findUniqueOrThrow({ where: { id: promotionId } });
    expect(row).toMatchObject({ finalPriceMinor: 79_900, amountMinor: 20_100 });
    expect(await update(promotionId, { finalPrice: "1000" }, later(4))).toMatchObject({
      ok: false,
      error: { reason: "promotion.final_price_not_below_base" },
    });
  });

  it("سعر نهائي لم يتغير يُحفظ معه الاسم ولو نزل سعر الكتالوج دونه", async () => {
    const promotionId = await live();
    await reprice(plan, 60_000, later(3));
    unwrap(await update(promotionId, { nameAr: "اسم جديد" }, later(4)));
    const row = await db.promotion.findUniqueOrThrow({ where: { id: promotionId } });
    expect(row).toMatchObject({
      nameAr: "اسم جديد",
      finalPriceMinor: FINAL,
      amountMinor: BASE - FINAL,
    });
  });

  it("بعد أول استخدام: السعر النهائي شرط مجمَّد، والاسم يتغير", async () => {
    const promotionId = await live();
    unwrap(await createOrder(db, orderInput(plan.slug, FINAL, { now: later(2) })));
    expect(await update(promotionId, { finalPrice: "599" }, later(3))).toMatchObject({
      ok: false,
      error: { reason: "promotion.terms_frozen" },
    });
    unwrap(await update(promotionId, { nameAr: "اسم آخر" }, later(4)));
  });
});
