import { basisPoints, money, vatIncludedIn, type MembershipPlan } from "@masar/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDb,
  createOrder,
  listClubMembershipPlans,
  listingPrices,
  quoteCart,
  type Db,
} from "./index";
import {
  createAddon,
  createDigitalProgram,
  createPlan,
  createPromotion,
  createTestClub,
  TEST_NOW,
  TEST_VAT_RATE_BPS,
  type TestProduct,
} from "./test-support/commerce-fixtures";
import { orderInput, testDatabaseUrl, unwrap } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";

/**
 * القرار 167: السعر المعروض في القوائم («بعد الخصم») يساوي إجمالي عرض السعر الحقيقي `quoteCart` وإجمالي
 * الطلب المكتوب `createOrder` للباقة نفسها بلا إضافات ولا كوبون، في كل حالة. أسعار اختبار لا أسعار النادي.
 */
const PRICE = 90_000;
const MINUTE_MS = 60_000;
const SOON = new Date(TEST_NOW.getTime() + MINUTE_MS);
const EARLIER = new Date(TEST_NOW.getTime() - MINUTE_MS);

type PromotionSeed = NonNullable<Parameters<typeof createPromotion>[2]>;

interface Case {
  readonly name: string;
  readonly priceMinor?: number;
  readonly promotions: readonly PromotionSeed[];
  /** الإجمالي المتوقع بالهللة؛ يساوي السعر حين لا يُشطب شيء. */
  readonly expected: number;
  /**
   * ما يحصّله `createOrder` حين يختلف عن المعروض: العرض المقيَّد بجمهور أو بحد لكل عميل لا يُعرف استحقاقه
   * إلا بجوال المشتري، فالزائر المجهول يرى سعر القائمة والطلب يُكتب بأقل منه بعد إشعار تغيّر السعر
   * (سلوك معروف ومقصود، القرار 167). غائب: الطلب يُكتب بالمعروض نفسه.
   */
  readonly orderTotal?: number;
}

const fixed = (amountMinor: number): PromotionSeed => ({
  discountKind: "fixed_amount",
  percentBps: null,
  amountMinor,
  currency: "SAR",
});

const CASES: readonly Case[] = [
  { name: "نسبة 10%", promotions: [{}], expected: 81_000 },
  { name: "مبلغ ثابت", promotions: [fixed(2_000)], expected: 88_000 },
  {
    name: "تقريب إلى الهللة (12.5% من 999.99)",
    priceMinor: 99_999,
    promotions: [{ percentBps: 1250 }],
    expected: 87_499,
  },
  { name: "مبلغ ثابت أكبر من السعر", promotions: [fixed(100_000)], expected: PRICE },
  { name: "نسبة 100%", promotions: [{ percentBps: 10_000 }], expected: PRICE },
  { name: "انتهى", promotions: [{ endsAt: EARLIER }], expected: PRICE },
  {
    name: "ينتهي لحظة الآن (النهاية غير مشمولة)",
    promotions: [{ endsAt: TEST_NOW }],
    expected: PRICE,
  },
  { name: "لم يبدأ", promotions: [{ startsAt: SOON }], expected: PRICE },
  {
    name: "نطاق قائمة لا يشمل الباقة",
    promotions: [{ scope: "listed_products" }],
    expected: PRICE,
  },
  {
    name: "للعملاء الجدد",
    promotions: [{ audience: "new_customer" }],
    expected: PRICE,
    orderTotal: 81_000,
  },
  { name: "للعملاء القائمين", promotions: [{ audience: "existing_customer" }], expected: PRICE },
  {
    name: "بحد لكل عميل",
    promotions: [{ maxRedemptionsPerCustomer: 1 }],
    expected: PRICE,
    orderTotal: 81_000,
  },
  { name: "كوبون برمز", promotions: [{ code: "SAVE10" }], expected: PRICE },
  { name: "موقوف", promotions: [{ status: "paused" }], expected: PRICE },
  { name: "مسودة", promotions: [{ status: "draft" }], expected: PRICE },
  {
    name: "عرضان تلقائيان: الأعلى خصمًا وحده",
    promotions: [{}, fixed(20_000), { percentBps: 500 }],
    expected: 70_000,
  },
];

let db: Db;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function listed(clubId: string, slug: string): Promise<MembershipPlan> {
  const plan = (await listClubMembershipPlans(db, clubId, TEST_NOW)).find(
    (candidate) => candidate.slug === slug,
  );
  if (plan === undefined) {
    throw new Error("الباقة غير معروضة");
  }
  return plan;
}

async function quotedTotal(plan: TestProduct): Promise<number> {
  const request = { planSlug: plan.slug, addonSlugs: [], couponCode: null };
  return unwrap(await quoteCart(db, request, TEST_NOW)).total.amountMinor;
}

/** إجمالي الطلب المكتوب فعلًا في القاعدة. */
async function orderedTotal(plan: TestProduct, quotedTotalMinor: number): Promise<number> {
  const created = unwrap(await createOrder(db, orderInput(plan.slug, quotedTotalMinor)));
  const order = await db.order.findUniqueOrThrow({ where: { id: created.orderId } });
  return order.totalMinor;
}

describe("السعر المعروض = إجمالي عرض السعر = إجمالي الطلب", () => {
  it.each(CASES)("$name", async ({ priceMinor = PRICE, promotions, expected, orderTotal }) => {
    const clubId = await createTestClub(db);
    const plan = await createPlan(db, clubId, { priceMinor, durationMonths: 3 });
    for (const promotion of promotions) {
      await createPromotion(db, clubId, promotion);
    }
    const shown = await listed(clubId, plan.slug);
    expect(shown.price.amountMinor).toBe(expected);
    expect(shown.price.amountMinor).toBe(await quotedTotal(plan));
    if (expected === priceMinor) {
      expect(shown.discount).toBeUndefined();
    } else {
      expect(shown.discount?.listPrice).toEqual(money(priceMinor));
    }
    if (orderTotal === undefined) {
      // createOrder يرفض أي إجمالي غير ما يحسبه: نجاحه بالمعروض إثبات التساوي، والمكتوب يؤكده
      expect(await orderedTotal(plan, shown.price.amountMinor)).toBe(shown.price.amountMinor);
      return;
    }
    // الاستثناء الموثَّق: الطلب بالمعروض يُرفض بتغيّر السعر، ثم يُكتب بالأقل. لا تحصيل فوق المعروض أبدًا
    const refused = await createOrder(db, orderInput(plan.slug, shown.price.amountMinor));
    expect(refused).toMatchObject({ ok: false, error: { reason: "cart.price_changed" } });
    expect(orderTotal).toBeLessThan(shown.price.amountMinor);
    expect(await orderedTotal(plan, orderTotal)).toBe(orderTotal);
  });

  it("نطاق قائمة يشمل الباقة: يُشطب لها وحدها، باسم العرض ونهايته", async () => {
    const clubId = await createTestClub(db);
    const inScope = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 3 });
    const outside = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1 });
    await createPromotion(db, clubId, {
      scope: "listed_products",
      endsAt: SOON,
      products: { create: [{ productId: inScope.productId }] },
    });
    const shown = await listed(clubId, inScope.slug);
    expect(shown.price.amountMinor).toBe(await quotedTotal(inScope));
    expect(shown.discount).toEqual({
      listPrice: money(PRICE),
      promotionName: { ar: "عرض اختبار", en: "Test promotion" },
      endsAt: SOON,
    });
    const other = await listed(clubId, outside.slug);
    expect(other.discount).toBeUndefined();
    expect(other.price.amountMinor).toBe(await quotedTotal(outside));
  });

  it("السعر شامل الضريبة: ضريبة عرض السعر مستخرجة من المعروض نفسه", async () => {
    const clubId = await createTestClub(db);
    const plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 3 });
    await createPromotion(db, clubId);
    const shown = await listed(clubId, plan.slug);
    const request = { planSlug: plan.slug, addonSlugs: [], couponCode: null };
    const quote = unwrap(await quoteCart(db, request, TEST_NOW));
    expect(quote.total).toEqual(shown.price);
    expect(quote.vat).toEqual(vatIncludedIn(shown.price, basisPoints(TEST_VAT_RATE_BPS)));
  });

  it("الطلب يُكتب بالمعروض، وبعد استنفاد العرض لا شطب والمعروض يساوي عرض السعر", async () => {
    const clubId = await createTestClub(db);
    const plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 3 });
    await createPromotion(db, clubId, { maxRedemptions: 1 });
    const before = await listed(clubId, plan.slug);
    expect(before.discount).toBeDefined();
    unwrap(await createOrder(db, orderInput(plan.slug, before.price.amountMinor)));
    const after = await listed(clubId, plan.slug);
    expect(after.discount).toBeUndefined();
    expect(after.price.amountMinor).toBe(PRICE);
    expect(after.price.amountMinor).toBe(await quotedTotal(plan));
  });
});

describe("listingPrices للوحة", () => {
  it("البرنامج الرقمي يُسعَّر كعرض سعره، والإضافة لا تُشطب (لا تُشترى وحدها)", async () => {
    const clubId = await createTestClub(db);
    const plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 3 });
    const addon = await createAddon(db, clubId, plan.productId, { priceMinor: 30_000 });
    const program = await createDigitalProgram(db, clubId, { priceMinor: 20_000 });
    await createPromotion(db, clubId);
    const products = [addon, program].map((product) => ({
      productId: product.productId,
      kind: product.kind === "addon" ? ("addon" as const) : ("digital_program" as const),
      listPrice: money(product.priceMinor),
      paidMonths: null,
      paidDays: null,
    }));
    const prices = await listingPrices(db, clubId, products, TEST_NOW);
    expect(prices.get(addon.productId)).toEqual({ price: money(30_000), discount: null });
    expect(prices.get(program.productId)?.price.amountMinor).toBe(await quotedTotal(program));
    expect(prices.get(program.productId)?.discount?.listPrice).toEqual(money(20_000));
  });

  it("بلا عرض تلقائي سارٍ: سعر القائمة كما هو", async () => {
    const clubId = await createTestClub(db);
    const plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 3 });
    const shown = await listed(clubId, plan.slug);
    expect(shown).toMatchObject({ price: money(PRICE) });
    expect("discount" in shown).toBe(false);
  });
});
