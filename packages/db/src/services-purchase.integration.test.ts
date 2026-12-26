import { randomUUID } from "node:crypto";
import type { ServiceOfferTerms } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cancelPendingOrder } from "./orders-admin/cancel-order";
import {
  createDb,
  createOrder,
  expireDueOrders,
  findServiceEntitlement,
  markOrderPaid,
  quoteCart,
  type Db,
} from "./index";
import {
  createPlan,
  createPromotion,
  createTestClub,
  type TestProduct,
} from "./test-support/commerce-fixtures";
import {
  couponCode,
  createDbClients,
  disconnectAll,
  failure,
  orderInput,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "./test-support/commerce-orders";
import { resetCommerceTables, truncateSalesState } from "./test-support/reset-database";
import {
  TEST_STAFF_ACTOR,
  buyService,
  createServiceProduct,
  placeServiceOrder,
  servicePayment,
} from "./test-support/service-fixtures";

/** القرار 173: شراء الخدمة وحقها. كل الأرقام قيم اختبار. */
const PRICE = 69_900;
const PLAN_PRICE = 43_000;
const VALIDITY_DAYS = 14;
const DAY_MS = 86_400_000;
/** عرض الاختبار 10% (`TEST_PERCENT_BPS`). */
const PERCENT_DIVISOR = 10;
const PAID_AT = new Date("2026-06-15T21:30:00Z");
const SWIM: ServiceOfferTerms = {
  category: "swimming",
  package: { kind: "sessions", sessions: 6 },
  validityDays: VALIDITY_DAYS,
  sessionMinutes: 45,
  private: false,
};

let db: Db;
let clubId: string;
let swim: TestProduct;
let plan: TestProduct;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  swim = await createServiceProduct(db, clubId, PRICE, SWIM);
  plan = await createPlan(db, clubId, { priceMinor: PLAN_PRICE, durationMonths: 1 });
});

beforeEach(async () => {
  await truncateSalesState(db);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

function entitlementOf(orderId: string) {
  return db.serviceEntitlement.findUniqueOrThrow({ where: { orderId } });
}

function auditCount(orderId: string, action: string): Promise<number> {
  return db.auditLog.count({ where: { entityId: orderId, action } });
}

describe("الخدمة لا تُباع إلا من مسارها", () => {
  it("بلا إذن مسار الخدمات: السعر والطلب غير متاحين، ولا يُكتب شيء", async () => {
    const quoted = await quoteCart(
      db,
      { planSlug: swim.slug, addonSlugs: [], couponCode: null },
      PAID_AT,
    );
    expect(failure(quoted).reason).toBe("cart.product_unavailable");
    for (const overrides of [
      {},
      { membershipOnly: true },
      { membershipOnly: true, allowService: true },
    ]) {
      const result = await createOrder(db, orderInput(swim.slug, PRICE, overrides));
      expect(failure(result).reason).toBe("cart.product_unavailable");
    }
    expect(await db.order.count()).toBe(0);
    expect(await db.serviceEntitlement.count()).toBe(0);
  });

  it("منتج خدمة بلا باقة لا يُباع حتى بالإذن", async () => {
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
        versions: { create: { priceMinor: PRICE, validFrom: new Date("2026-01-01T00:00:00Z") } },
      },
    });
    const result = await createOrder(db, orderInput(bare.slug, PRICE, { allowService: true }));
    expect(failure(result).reason).toBe("cart.product_unavailable");
  });

  it("بالإذن: السعر المعلن وحده، وطلب معلّق بحق معلّق يحمل لقطة الباقة", async () => {
    const quoted = unwrap(
      await quoteCart(
        db,
        { planSlug: swim.slug, addonSlugs: [], couponCode: null, allowService: true },
        PAID_AT,
      ),
    );
    expect(quoted.total.amountMinor).toBe(PRICE);
    const orderId = await placeServiceOrder(db, swim, testPhone(1), PAID_AT);
    const entitlement = await entitlementOf(orderId);
    expect(entitlement).toMatchObject({
      status: "pending",
      category: "swimming",
      sessionsTotal: 6,
      daysPerWeek: null,
      validityDays: VALIDITY_DAYS,
      sessionMinutes: 45,
      private: false,
      orderPaidAt: null,
      validUntil: null,
      sessionsBooked: 0,
    });
    const view = await findServiceEntitlement(db, orderId, PAID_AT);
    expect(view).toMatchObject({ state: "pending", sessionsTotal: 6, sessionsRemaining: 6 });
  });
});

describe("التفعيل عند الدفع المتحقق منه، مرة واحدة", () => {
  it("الصلاحية من وقت الدفع، والطلب مسلَّم، ولا اشتراك", async () => {
    const orderId = await placeServiceOrder(db, swim, testPhone(1), PAID_AT);
    const paid = unwrap(
      await markOrderPaid(db, {
        orderId,
        payment: servicePayment(PRICE),
        actor: "provider",
        now: PAID_AT,
      }),
    );
    expect(paid).toMatchObject({ status: "fulfilled", membershipId: null, replayed: false });
    const entitlement = await entitlementOf(orderId);
    expect(entitlement.status).toBe("active");
    expect(entitlement.orderPaidAt?.toISOString()).toBe(PAID_AT.toISOString());
    expect(entitlement.validUntil?.getTime()).toBe(PAID_AT.getTime() + VALIDITY_DAYS * DAY_MS);
    expect(await db.membership.count()).toBe(0);
    expect(await auditCount(orderId, "service_entitlement_activated")).toBe(1);
  });

  it("إشعار الدفع المكرر لا يفعّل ثانية ولا يمدّ الصلاحية", async () => {
    const orderId = await placeServiceOrder(db, swim, testPhone(1), PAID_AT);
    const payment = servicePayment(PRICE);
    unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: PAID_AT }));
    const later = new Date(PAID_AT.getTime() + DAY_MS);
    const again = unwrap(
      await markOrderPaid(db, { orderId, payment, actor: "provider", now: later }),
    );
    expect(again.replayed).toBe(true);
    const entitlement = await entitlementOf(orderId);
    expect(entitlement.validUntil?.getTime()).toBe(PAID_AT.getTime() + VALIDITY_DAYS * DAY_MS);
    expect(await auditCount(orderId, "service_entitlement_activated")).toBe(1);
  });

  it("إشعارات متزامنة للدفعة نفسها: تفعيل واحد", async () => {
    const orderId = await placeServiceOrder(db, swim, testPhone(1), PAID_AT);
    const payment = servicePayment(PRICE);
    const clients = createDbClients(6);
    try {
      const results = await Promise.all(
        clients.map((client, index) =>
          markOrderPaid(client, {
            orderId,
            payment,
            actor: "provider",
            now: new Date(PAID_AT.getTime() + index),
          }),
        ),
      );
      expect(results.every((result) => result.ok)).toBe(true);
      expect(results.filter((result) => result.ok && !result.value.replayed)).toHaveLength(1);
    } finally {
      await disconnectAll(clients);
    }
    expect(await auditCount(orderId, "service_entitlement_activated")).toBe(1);
    const entitlement = await entitlementOf(orderId);
    expect(entitlement.validUntil?.getTime()).toBe(
      (entitlement.orderPaidAt?.getTime() ?? 0) + VALIDITY_DAYS * DAY_MS,
    );
  });

  it("دفعة بمبلغ خاطئ لا تفعّل الحق", async () => {
    const orderId = await placeServiceOrder(db, swim, testPhone(1), PAID_AT);
    const wrong = servicePayment(PRICE - 1);
    const result = await markOrderPaid(db, {
      orderId,
      payment: wrong,
      actor: "provider",
      now: PAID_AT,
    });
    expect(result.ok).toBe(false);
    expect((await entitlementOf(orderId)).status).toBe("pending");
  });
});

describe("الطلب المعلّق الذي لم يُدفع", () => {
  it("انتهاء المهلة يغلق حقه، ولا يمسّ حق طلب آخر", async () => {
    const stale = await placeServiceOrder(db, swim, testPhone(1), PAID_AT);
    const afterWindow = new Date(PAID_AT.getTime() + DAY_MS);
    const fresh = await placeServiceOrder(db, swim, testPhone(2), afterWindow);
    expect(await expireDueOrders(db, { now: afterWindow, limit: 10 })).toBe(1);
    expect(await entitlementOf(stale)).toMatchObject({
      status: "closed",
      closedReason: "order_expired",
    });
    expect((await entitlementOf(fresh)).status).toBe("pending");
    // دفعة تصل بعد الانتهاء تُرفض ولا تعيد فتح الحق
    const late = await markOrderPaid(db, {
      orderId: stale,
      payment: servicePayment(PRICE),
      actor: "provider",
      now: afterWindow,
    });
    expect(failure(late).reason).toBe("order.not_payable");
    expect((await entitlementOf(stale)).status).toBe("closed");
  });

  it("إلغاء الموظف يغلق حقه", async () => {
    const orderId = await placeServiceOrder(db, swim, testPhone(1), PAID_AT);
    unwrap(
      await cancelPendingOrder(db, {
        orderId,
        clubId,
        reasonCode: "customer_request",
        actor: TEST_STAFF_ACTOR,
        now: PAID_AT,
      }),
    );
    expect(await entitlementOf(orderId)).toMatchObject({
      status: "closed",
      closedReason: "order_cancelled",
    });
  });
});

describe("حواجز العروض والمكانة", () => {
  const serviceQuote = (code: string | null) =>
    quoteCart(
      db,
      {
        planSlug: swim.slug,
        addonSlugs: [],
        couponCode: code === null ? null : couponCode(code),
        allowService: true,
      },
      PAID_AT,
    );

  it("عرض تلقائي وكوبون على «كل المنتجات» لا يخصمان الخدمة", async () => {
    await createPromotion(db, clubId, { scope: "all_products" });
    await createPromotion(db, clubId, { scope: "all_products", code: couponCode("SAVE10") });
    expect(unwrap(await serviceQuote(null)).total.amountMinor).toBe(PRICE);
    const withCoupon = unwrap(await serviceQuote("SAVE10"));
    expect(withCoupon.total.amountMinor).toBe(PRICE);
    expect(withCoupon.couponError?.reason).toBe("promotion.not_applicable");
    const orderId = await placeServiceOrder(db, swim, testPhone(1), PAID_AT);
    expect(await db.orderDiscount.count({ where: { orderId } })).toBe(0);
  });

  it("عرض يسمّي الخدمة في قائمته يخصمها", async () => {
    const promotionId = await createPromotion(db, clubId, { scope: "listed_products" });
    await db.promotionProduct.create({ data: { promotionId, productId: swim.productId } });
    expect(unwrap(await serviceQuote(null)).total.amountMinor).toBe(
      PRICE - PRICE / PERCENT_DIVISOR,
    );
  });

  it("شراء خدمة لا يجعل صاحبها «عميلًا قائمًا» في عروض الاشتراك", async () => {
    const mobile = testPhone(7);
    await buyService(db, swim, mobile, PAID_AT);
    await createPromotion(db, clubId, { scope: "all_products", audience: "new_customer" });
    const later = new Date(PAID_AT.getTime() + DAY_MS);
    const discounted = PLAN_PRICE - PLAN_PRICE / PERCENT_DIVISOR;
    const input = orderInput(plan.slug, discounted, { buyer: testBuyer(mobile), now: later });
    const { orderId } = unwrap(await createOrder(db, input));
    expect(await db.orderDiscount.count({ where: { orderId } })).toBe(1);
  });
});
