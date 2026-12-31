import { plainDate } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  createOrder,
  findInstallmentPlan,
  findOrderByPublicToken,
  loadPurchaseContext,
  markOrderPaid,
  type CreateOrderInput,
  type Db,
} from "./index";
import { createPaymentAttempt } from "./payments";
import {
  createAddon,
  createPlan,
  createTestClub,
  createTestStaff,
  failure,
  installmentOrderInput,
  orderInput,
  resetCommerceTables,
  setInstallmentsEnabled,
  TEST_INSTALLMENT_TERMS,
  TEST_SIGNER,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  yearInstallments,
  type TestProduct,
} from "./test-support";
import { recordFullRefund } from "./orders-admin/record-refund";
import { recordManualPayment } from "./orders-admin/manual-payment";

/** خطة التقسيط والدفعة الأولى (القرار 220). النص اختبار لا شروط فعلية. */
const YEAR_PRICE = 149_900;
const FIRST = 29_900;
const NOW = new Date("2027-01-10T09:00:00.000Z");
/** 21:30Z = اليوم التالي في الرياض. */
const PAID_AT = new Date("2027-01-10T21:30:00.000Z");
let db: Db;
let clubId: string;
let year: TestProduct;
let quarter: TestProduct;
let index = 0;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  year = await createPlan(db, clubId, { priceMinor: YEAR_PRICE, durationMonths: 12 });
  quarter = await createPlan(db, clubId, { priceMinor: YEAR_PRICE, durationMonths: 3 });
});

beforeEach(async () => {
  await db.$executeRaw`
    TRUNCATE installment_settings, audit_logs, memberships, order_items, orders, customers CASCADE`;
  await setEnabled(true);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

const setEnabled = (enabled: boolean) => setInstallmentsEnabled(db, clubId, enabled);

function planInput(phone = testPhone((index += 1)), overrides: Partial<CreateOrderInput> = {}) {
  const plan = { clubId, slug: year.slug, priceMinor: YEAR_PRICE };
  return installmentOrderInput(db, plan, phone, { now: NOW, ...overrides });
}

function pay(orderId: string, amountMinor = FIRST) {
  const payment = {
    provider: "test_pay",
    providerPaymentId: `pay-${orderId}`,
    amountMinor,
    currency: "SAR",
  };
  return markOrderPaid(db, { orderId, payment, actor: "provider", now: PAID_AT });
}

const attempt = (orderId: string) =>
  createPaymentAttempt(db, {
    orderId,
    provider: "test_pay",
    providerMode: "test",
    minPaymentMinutes: 1,
    now: NOW,
  });

const reason = async (input: Promise<CreateOrderInput>) =>
  failure(await createOrder(db, await input)).reason;

describe("إنشاء خطة التقسيط", () => {
  it("تُختم الشروط والجدول قبل الدفع، والمطلوب الآن الدفعة الأولى وحدها", async () => {
    const { orderId, publicToken } = unwrap(await createOrder(db, await planInput()));
    expect(await findInstallmentPlan(db, orderId)).toMatchObject({
      status: "pending",
      frequency: "monthly",
      firstPayment: { amountMinor: FIRST },
      installments: [30, 60, 90].map((dueAfterDays, position) => ({
        sequence: position + 1,
        amount: { amountMinor: 40_000 },
        dueAfterDays,
        dueOn: null,
      })),
      graceDays: 3,
      freezeDays: 14,
      termsVersion: TEST_INSTALLMENT_TERMS.version,
      signerName: TEST_SIGNER,
      agreedAt: NOW,
    });
    const view = await findOrderByPublicToken(db, publicToken, NOW);
    expect(view).toMatchObject({
      total: { amountMinor: YEAR_PRICE },
      dueNow: { amountMinor: FIRST },
    });
    expect(unwrap(await attempt(orderId)).attempt.amountMinor).toBe(FIRST);
  });

  it("ما لا يُقسَّط يُرفض بسببه ولا يكتب طلبًا", async () => {
    const phone = testPhone(500);
    expect(await reason(planInput(phone, { planSlug: quarter.slug }))).toBe(
      "installments.not_available",
    );
    const { verifiedCustomerId: verified, ...typed } = await planInput(phone);
    expect(verified).toBeDefined();
    expect(failure(await createOrder(db, typed)).reason).toBe("installments.sign_in_required");
    await db.installmentSettings.update({ where: { clubId }, data: { graceDays: 5 } });
    expect(await reason(planInput(phone))).toBe("installments.terms_changed");
    await setEnabled(false);
    expect(await reason(planInput(phone))).toBe("installments.closed");
    await db.installmentSettings.deleteMany();
    expect(await reason(planInput(phone))).toBe("installments.closed");
    expect(await db.order.count()).toBe(0);
  });

  it("إعادة الإرسال بالمفتاح نفسه خطة واحدة، وبتكرار آخر تعارض", async () => {
    const input = await planInput();
    const first = unwrap(await createOrder(db, input));
    expect(unwrap(await createOrder(db, input))).toMatchObject({
      orderId: first.orderId,
      replayed: true,
    });
    const weekly = { ...input, installments: yearInstallments(YEAR_PRICE, "weekly") };
    expect(failure(await createOrder(db, weekly)).reason).toBe("order.idempotency_key_reused");
    const installments = yearInstallments(YEAR_PRICE);
    const terms = { ...installments.terms, version: "other-version" };
    const changed = { ...input, installments: { ...installments, terms } };
    expect(failure(await createOrder(db, changed)).reason).toBe("order.idempotency_key_reused");
    expect(await db.installmentPlan.count()).toBe(1);
  });
});

describe("الدفعة الأولى", () => {
  it("تفعّل الاشتراك والخطة، والمواعيد من يوم الدفع في الرياض، والمحصَّل 299", async () => {
    const { orderId } = unwrap(await createOrder(db, await planInput()));
    expect(failure(await pay(orderId, YEAR_PRICE)).reason).toBe("payment.amount_mismatch");
    const paid = unwrap(await pay(orderId));
    expect(paid.membershipId).not.toBeNull();
    expect(unwrap(await pay(orderId)).replayed).toBe(true);
    const plan = await findInstallmentPlan(db, orderId);
    expect(plan?.status).toBe("active");
    expect(plan?.installments.map((item) => item.dueOn)).toEqual([
      plainDate(2027, 2, 10),
      plainDate(2027, 3, 12),
      plainDate(2027, 4, 11),
    ]);
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order).toMatchObject({ totalMinor: YEAR_PRICE, paidAmountMinor: FIRST });
  });

  it("تحويل الشراء للإعلانات بالمحصَّل لا بالإجمالي", async () => {
    const { orderId } = unwrap(await createOrder(db, await planInput()));
    await db.orderTracking.create({
      data: { orderId, clubId, consentAnalytics: true, consentAds: true, createdAt: NOW },
    });
    unwrap(await pay(orderId));
    expect(await loadPurchaseContext(db, orderId)).toMatchObject({
      totalMinor: FIRST,
      items: [{ totalMinor: FIRST }],
    });
  });

  it("خطة واحدة: لا طلب ثانٍ لصاحب خطة، ولا دفع لطلب معلّق سبق خطته", async () => {
    const phone = testPhone(600);
    const first = unwrap(await createOrder(db, await planInput(phone)));
    const second = unwrap(await createOrder(db, await planInput(phone)));
    unwrap(await attempt(first.orderId));
    // دفعة الأول جارية عند المزوّد
    expect(failure(await attempt(second.orderId)).reason).toBe("installments.open_plan");
    unwrap(await pay(first.orderId));
    expect(failure(await attempt(second.orderId)).reason).toBe("installments.open_plan");
    expect(await reason(planInput(phone))).toBe("installments.open_plan");
    // الدفع الكامل لا يتأثر
    const full = orderInput(quarter.slug, YEAR_PRICE, { buyer: testBuyer(phone), now: NOW });
    const order = unwrap(await createOrder(db, full));
    expect(unwrap(await attempt(order.orderId)).attempt.amountMinor).toBe(YEAR_PRICE);
  });

  it("دفع عند الموظف: الدفعة الأولى وحدها، والاسترداد بقدرها يلغي الخطة", async () => {
    const staff = await createTestStaff(db, clubId, { role: "owner" });
    const { orderId } = unwrap(await createOrder(db, await planInput()));
    const manual = (amountMinor: number) =>
      recordManualPayment(db, {
        paymentId: "018f0000-0000-7000-8000-000000000220",
        orderId,
        clubId,
        details: {
          method: "paid_at_club",
          externalReference: "PLAN-1",
          receivedOn: plainDate(2027, 1, 10),
          note: null,
        },
        amountMinor,
        currency: "SAR",
        staffId: staff.id,
        now: NOW,
      });
    expect((await manual(YEAR_PRICE)).ok).toBe(false);
    unwrap(await manual(FIRST));
    unwrap(
      await recordFullRefund(db, {
        orderId,
        clubId,
        refund: { reference: "RF-1", reason: "اختبار" },
        actor: `staff:${staff.id}`,
        now: PAID_AT,
      }),
    );
    const refund = await db.refund.findFirstOrThrow({ where: { orderId } });
    expect(refund.amountMinor).toBe(FIRST);
    expect((await findInstallmentPlan(db, orderId))?.status).toBe("cancelled");
  });
});

describe("ما كشفته المراجعة", () => {
  it("انتهى الطلب أو أُلغي قبل الدفع: خطته تُغلق معه", async () => {
    for (const [status, column] of [
      ["expired", "expired_at"],
      ["cancelled", "cancelled_at"],
    ] as const) {
      const { orderId } = unwrap(await createOrder(db, await planInput()));
      await db.$executeRawUnsafe(
        `UPDATE orders SET status = '${status}', ${column} = expires_at WHERE id = $1::uuid`,
        orderId,
      );
      const plan = await db.installmentPlan.findUniqueOrThrow({ where: { orderId } });
      expect(plan).toMatchObject({ status: "cancelled", activatedAt: null });
      expect(plan.endedAt).not.toBeNull();
    }
  });

  it("دفعة متأخرة لخطة ثانية: تُسجَّل ويبقى أثر للمراجعة", async () => {
    const phone = testPhone(700);
    const first = unwrap(await createOrder(db, await planInput(phone)));
    const second = unwrap(await createOrder(db, await planInput(phone)));
    unwrap(await pay(first.orderId));
    unwrap(await pay(second.orderId));
    const flags = await db.auditLog.findMany({ where: { action: "installment_second_plan" } });
    expect(flags).toMatchObject([
      { entityId: second.orderId, data: { otherOrderId: first.orderId } },
    ]);
  });

  it("إضافة أو كوبون مع التقسيط: يُرفض بلا طلب", async () => {
    const addon = await createAddon(db, clubId, year.productId, { priceMinor: 10_000 });
    const input = await planInput(undefined, {
      addonSlugs: [addon.slug],
      quotedTotalMinor: YEAR_PRICE + 10_000,
    });
    expect(failure(await createOrder(db, input)).reason).toBe("installments.not_available");
    expect(await db.order.count()).toBe(0);
  });
});

describe("حراس القاعدة", () => {
  it("الشروط ثابتة، والمجموع يساوي السعر، ولا استرداد فوق المحصَّل", async () => {
    const { orderId } = unwrap(await createOrder(db, await planInput()));
    unwrap(await pay(orderId));
    const refused: [() => Promise<unknown>, RegExp][] = [
      [
        () =>
          db.$executeRaw`UPDATE installments SET amount_minor = 1 WHERE order_id = ${orderId}::uuid`,
        /installment_terms_immutable/u,
      ],
      [
        () =>
          db.$executeRaw`UPDATE installment_plans SET grace_days = 9 WHERE order_id = ${orderId}::uuid`,
        /installment_plan_terms_immutable/u,
      ],
      [
        () =>
          db.$executeRaw`UPDATE orders SET first_payment_minor = NULL WHERE id = ${orderId}::uuid`,
        /order_snapshot_immutable/u,
      ],
      [
        () => db.$executeRaw`
          INSERT INTO installments (order_id, sequence, amount_minor, due_after_days)
          VALUES (${orderId}::uuid, 9, 100, 120)`,
        /installment_plan_unbalanced/u,
      ],
      [
        () =>
          db.refund.create({
            data: { clubId, orderId, amountMinor: FIRST + 1, reason: "اختبار", requestedAt: NOW },
          }),
        /refund_exceeds_order_total/u,
      ],
    ];
    for (const [write, message] of refused) {
      await expect(write()).rejects.toThrow(message);
    }
  });
});
