import { randomUUID } from "node:crypto";
import type { ServiceOfferTerms } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  createOrder,
  ensureVerifiedCustomer,
  markOrderPaid,
  quoteCart,
  recordClubMember,
  type Db,
} from "./index";
import {
  createPass,
  createPlan,
  createPromotion,
  createTestClub,
  type TestProduct,
} from "./test-support/commerce-fixtures";
import {
  failure,
  orderInput,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "./test-support/commerce-orders";
import { resetCommerceTables, truncateSalesState } from "./test-support/reset-database";
import { createServiceProduct, servicePayment } from "./test-support/service-fixtures";

/** القرار 181: سعر الأعضاء لا يُعطى إلا لصاحب جلسة موثقة اشتراكه ساري. الأرقام قيم اختبار. */
const LIST = 69_900;
const MEMBER = 39_900;
const PLAN_PRICE = 43_000;
const NOW = new Date("2026-06-15T09:00:00Z");
const AFTER_MEMBERSHIP = new Date("2026-09-15T09:00:00Z");
const SWIM: ServiceOfferTerms = {
  category: "swimming",
  package: { kind: "sessions", sessions: 6 },
  validityDays: 14,
  sessionMinutes: 45,
  private: false,
};

let db: Db;
let clubId: string;
let swim: TestProduct;
let plan: TestProduct;
let pass: TestProduct;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  swim = await createServiceProduct(db, clubId, LIST, SWIM);
  plan = await createPlan(db, clubId, { priceMinor: PLAN_PRICE, durationMonths: 1 });
  pass = await createPass(db, clubId, { priceMinor: PLAN_PRICE, durationDays: 7 });
});

beforeEach(async () => {
  await truncateSalesState(db);
  await createPromotion(db, clubId, memberPromotion());
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

function memberPromotion() {
  return {
    audience: "active_member" as const,
    scope: "listed_products" as const,
    discountKind: "fixed_amount" as const,
    percentBps: null,
    amountMinor: LIST - MEMBER,
    finalPriceMinor: MEMBER,
    currency: "SAR",
    products: { create: [{ productId: swim.productId }] },
  };
}

async function paidCustomer(product: TestProduct, phone: number): Promise<string> {
  const buyer = testBuyer(testPhone(phone));
  const input = orderInput(product.slug, product.priceMinor, { buyer, now: NOW });
  const { orderId } = unwrap(await createOrder(db, input));
  const payment = servicePayment(product.priceMinor);
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: NOW }));
  return (await db.order.findUniqueOrThrow({ where: { id: orderId } })).customerId;
}

async function quotedFor(verifiedCustomerId?: string, now = NOW): Promise<number> {
  const request = { planSlug: swim.slug, addonSlugs: [], couponCode: null, allowService: true };
  const session = verifiedCustomerId === undefined ? {} : { verifiedCustomerId };
  return unwrap(await quoteCart(db, { ...request, ...session }, now)).total.amountMinor;
}

function buy(phone: number, total: number, verifiedCustomerId?: string, now = NOW) {
  return createOrder(
    db,
    orderInput(swim.slug, total, {
      allowService: true,
      buyer: testBuyer(testPhone(phone)),
      now,
      ...(verifiedCustomerId === undefined ? {} : { verifiedCustomerId }),
    }),
  );
}

describe("سعر الأعضاء على الخدمة", () => {
  it("زائر مجهول يرى سعر غير الأعضاء ويدفعه، وطلب 399 بلا جلسة مرفوض", async () => {
    await paidCustomer(plan, 1);
    expect(await quotedFor()).toBe(LIST);
    // الجوال لعضو حقيقي، لكنه مكتوب لا مثبت
    expect(failure(await buy(1, MEMBER)).reason).toBe("cart.price_changed");
    unwrap(await buy(1, LIST));
  });

  it("عضو بجلسته: 399 في العرض وفي الطلب، والسعر المشطوب سعر الكتالوج", async () => {
    const member = await paidCustomer(plan, 1);
    expect(await quotedFor(member)).toBe(MEMBER);
    const { orderId } = unwrap(await buy(1, MEMBER, member));
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order).toMatchObject({ subtotalMinor: LIST, totalMinor: MEMBER });
  });

  it("جلسة عضو وجوال شخص آخر: لا سعر أعضاء", async () => {
    const member = await paidCustomer(plan, 1);
    expect(failure(await buy(2, MEMBER, member)).reason).toBe("cart.price_changed");
  });

  it("تذكرة أسبوعية لا تكفي، ولا اشتراك انتهى", async () => {
    const visitor = await paidCustomer(pass, 3);
    expect(await quotedFor(visitor)).toBe(LIST);
    expect(failure(await buy(3, MEMBER, visitor)).reason).toBe("cart.price_changed");
    const member = await paidCustomer(plan, 1);
    expect(await quotedFor(member, AFTER_MEMBERSHIP)).toBe(LIST);
    const late = await buy(1, MEMBER, member, AFTER_MEMBERSHIP);
    expect(failure(late).reason).toBe("cart.price_changed");
  });

  it("القاعدة ترفض سعر أعضاء بكوبون أو لكل المنتجات", async () => {
    const code = `M${randomUUID().slice(0, 6).toUpperCase()}`;
    await expect(createPromotion(db, clubId, { ...memberPromotion(), code })).rejects.toThrow();
    const everything = { audience: "active_member" as const, scope: "all_products" as const };
    await expect(createPromotion(db, clubId, everything)).rejects.toThrow();
  });
});

describe("مشترك المقر كما يؤكده نادارو (القرار 219)", () => {
  const LAST_DAY = { year: 2026, month: 6, day: 15 };
  const HOUR_MS = 3_600_000;
  const later = (hours: number) => new Date(NOW.getTime() + hours * HOUR_MS);

  it("بلا أي اشتراك في الموقع: 399 بجلسته في العرض والطلب، ولا شيء لغير صاحب الجلسة", async () => {
    const id = await ensureVerifiedCustomer(db, clubId, testPhone(7));
    expect(await ensureVerifiedCustomer(db, clubId, testPhone(7))).toBe(id);
    expect(await quotedFor(id)).toBe(LIST);
    await recordClubMember(db, id, LAST_DAY, NOW);
    expect(await quotedFor(id)).toBe(MEMBER);
    expect(await quotedFor()).toBe(LIST);
    expect(failure(await buy(8, MEMBER, id)).reason).toBe("cart.price_changed");
    expect(failure(await buy(7, MEMBER)).reason).toBe("cart.price_changed");
    unwrap(await buy(7, MEMBER, id));
  });

  it("آخر يوم مشمول، وبعده لا، وجواب أقدم من يوم لا يُعتمد، والنفي يلغي ما قبله", async () => {
    const id = await ensureVerifiedCustomer(db, clubId, testPhone(9));
    await recordClubMember(db, id, LAST_DAY, NOW);
    expect(await quotedFor(id, later(11))).toBe(MEMBER);
    expect(await quotedFor(id, later(13))).toBe(LIST);
    await recordClubMember(db, id, { year: 2026, month: 9, day: 1 }, NOW);
    expect(await quotedFor(id, later(23))).toBe(MEMBER);
    expect(await quotedFor(id, later(25))).toBe(LIST);
    await recordClubMember(db, id, null, NOW);
    expect(await quotedFor(id)).toBe(LIST);
  });
});
