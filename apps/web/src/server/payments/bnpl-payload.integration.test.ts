import { createDb, createOrder, markOrderPaid, type Db } from "@masar/db";
import {
  createPlan,
  createServiceProduct,
  createTestClub,
  installmentOrderInput,
  orderInput,
  resetCommerceTables,
  setInstallmentsEnabled,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type TestProduct,
} from "@masar/db/test-support";
import { BnplSimulator, SIM_TAMARA } from "@masar/payments/test-support";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Installments from "@/config/installments";
import { allowsInstallments } from "@/config/installments";
import { createLogSink } from "./bnpl-test-fixtures";

/** ما يُرسل فعلًا إلى المزوّد من صف الطلب والعميل في قاعدة حقيقية. المزوّد محاكٍ في الذاكرة. */
const PRICE = 149_950;
const EMAIL = "buyer@example.com";

const sink = createLogSink();
const db: Db = createDb(testDatabaseUrl());

vi.mock("../db", () => ({ getDb: () => db }));
vi.mock("../env", () => ({
  getEnv: () => ({ SITE_URL: "https://site.example", PAYMENTS: { mode: "off" } }),
}));
vi.mock("../logger", () => ({ logger: sink.logger }));
vi.mock("@/config/installments", async (original) => {
  const actual = await original<typeof Installments>();
  return { ...actual, allowsInstallments: vi.fn(actual.allowsInstallments) };
});
vi.mock("../messaging/order-receipt", () => ({ dispatchOrderReceiptIfNeeded: vi.fn() }));

const { startBnplPayment } = await import("./bnpl-start");

let plan: TestProduct;
let clubId: string;
let bodies: unknown[];
let sim: BnplSimulator;
let phoneIndex = 0;

beforeAll(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 12 });
});

beforeEach(() => {
  sim = new BnplSimulator();
  bodies = [];
  vi.stubGlobal("fetch", ((input, init) => {
    if (typeof init?.body === "string") bodies.push(JSON.parse(init.body));
    return sim.fetch(input, init);
  }) satisfies typeof fetch);
  vi.stubEnv("TABBY_SECRET_KEY", "sk_test_fixture");
  vi.stubEnv("TABBY_MERCHANT_CODE", "SIM");
  vi.stubEnv("TABBY_API_BASE", "");
  vi.stubEnv("TAMARA_API_TOKEN", SIM_TAMARA.apiToken);
  vi.stubEnv("TAMARA_NOTIFICATION_TOKEN", SIM_TAMARA.notificationToken);
  vi.stubEnv("TAMARA_SANDBOX", "true");
  vi.stubEnv("PAYMENTS_MIN_PAYMENT_MINUTES", "10");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  sink.lines.length = 0;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function begin(provider: "tabby" | "tamara", customerEmail?: string) {
  phoneIndex += 1;
  const buyer = testBuyer(testPhone(phoneIndex));
  const contact = customerEmail === undefined ? {} : { customerEmail };
  const input = orderInput(plan.slug, PRICE, { buyer, now: new Date(), ...contact });
  const { orderId } = unwrap(await createOrder(db, input));
  const started = await startBnplPayment({
    ...{ orderId, provider, locale: "ar", isMobile: true },
    returnUrl: "https://site.example/return",
    cancelUrl: "https://site.example/order",
  });
  expect(started.ok).toBe(true);
  const include = { customer: true };
  return db.order.findUniqueOrThrow({ where: { id: orderId }, include });
}

describe("حمولة التقسيط من الطلب", () => {
  it("تابي: البريد وتاريخ سجل العميل الفعلي", async () => {
    const order = await begin("tabby", EMAIL);
    expect(order.customerEmail).toBe(EMAIL);
    expect(bodies).toMatchObject([
      {
        payment: {
          buyer: { email: EMAIL },
          buyer_history: { registered_since: order.customer.createdAt.toISOString() },
          shipping_address: { city: "بريدة", zip: "52581" },
        },
      },
    ]);
  });

  it("تمارا: البريد وشحن وضريبة مضافة صفر والجهاز، وسجل عميل جديد (القرار 196)", async () => {
    const order = await begin("tamara", EMAIL);
    expect(bodies).toMatchObject([
      {
        consumer: { email: EMAIL },
        shipping_amount: { amount: 0, currency: "SAR" },
        tax_amount: { amount: 0, currency: "SAR" },
        risk_assessment: { total_order_count: 0, date_first_paid: null, date_last_paid: null },
        ...{ platform: "web", is_mobile: true },
      },
    ]);
    expect(order.vatMinor).toBeGreaterThan(0);
  });

  it("تمارا: من دفع عندنا من قبل يُرسل عدد طلباته المدفوعة وتاريخا أولها وآخرها بتوقيت النادي", async () => {
    phoneIndex += 1;
    const buyer = testBuyer(testPhone(phoneIndex));
    // 21:30 بتوقيت غرينتش هو اليوم التالي في الرياض
    const paidDays = [new Date("2026-11-04T21:30:00Z"), new Date("2026-12-01T09:00:00Z")];
    for (const paidAt of paidDays) {
      const created = unwrap(
        await createOrder(db, orderInput(plan.slug, PRICE, { buyer, now: paidAt })),
      );
      const payment = {
        ...{ provider: "test_pay", providerPaymentId: created.orderId },
        ...{ amountMinor: PRICE, currency: "SAR" },
      } as const;
      const { orderId } = created;
      unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: paidAt }));
    }
    const { orderId } = unwrap(
      await createOrder(db, orderInput(plan.slug, PRICE, { buyer, now: new Date() })),
    );
    await startBnplPayment({
      ...{ orderId, provider: "tamara", locale: "ar", isMobile: true },
      returnUrl: "https://site.example/return",
      cancelUrl: "https://site.example/order",
    });
    expect(bodies).toMatchObject([
      {
        risk_assessment: {
          is_premium_customer: false,
          total_order_count: 2,
          date_first_paid: "05-11-2026",
          date_last_paid: "01-12-2026",
        },
      },
    ]);
  });

  it.each(["tabby", "tamara"] as const)("طلب سابق بلا بريد يُدفع عبر %s بلا حقل", async (id) => {
    const order = await begin(id);
    expect(order.customerEmail).toBeNull();
    expect(JSON.stringify(bodies)).not.toContain('"email"');
  });

  it.each(["tabby", "tamara"] as const)(
    "باقات الخدمات عبر %s: لا تُقسَّط، ولا يصل المزوّد شيء عنها (القرار 198)",
    async (provider) => {
      const terms = {
        package: { kind: "sessions", sessions: 8 },
        validityDays: 45,
        sessionMinutes: 45,
      } as const;
      const rehab = { ...terms, category: "rehab", private: true } as const;
      const swim = { ...terms, category: "swimming", private: false } as const;
      for (const offer of [rehab, swim]) {
        const service = await createServiceProduct(db, clubId, PRICE, offer);
        phoneIndex += 1;
        const buyer = testBuyer(testPhone(phoneIndex));
        const input = orderInput(service.slug, PRICE, {
          buyer,
          now: new Date(),
          allowService: true,
        });
        const { orderId } = unwrap(await createOrder(db, input));
        bodies = [];
        const started = await startBnplPayment({
          ...{ orderId, provider, locale: "ar", isMobile: true },
          returnUrl: "https://site.example/return",
          cancelUrl: "https://site.example/order",
        });
        expect(started).toEqual({ ok: false });
        expect(bodies).toEqual([]);
        expect(await db.paymentAttempt.count({ where: { orderId } })).toBe(0);
      }
    },
  );

  it.each([1, 3])(
    "اشتراك %i أشهر: يُرفض على الخادم بلا نداء (القرار 198)",
    async (durationMonths) => {
      const short = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths });
      phoneIndex += 1;
      const buyer = testBuyer(testPhone(phoneIndex));
      const input = orderInput(short.slug, PRICE, { buyer, now: new Date() });
      const { orderId } = unwrap(await createOrder(db, input));
      const urls = { returnUrl: "https://site.example/r", cancelUrl: "https://site.example/c" };
      const start = { orderId, provider: "tamara", locale: "ar", isMobile: true, ...urls } as const;
      expect(await startBnplPayment(start)).toEqual({ ok: false });
      expect(bodies).toEqual([]);
    },
  );

  it.each(["tabby", "tamara"] as const)(
    "الدفعة الأولى من تقسيط النادي لا تُقسَّط عبر %s (القرار 220)",
    async (provider) => {
      const year = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 12 });
      await setInstallmentsEnabled(db, clubId, true);
      phoneIndex += 1;
      const plan = { clubId, slug: year.slug, priceMinor: PRICE };
      const input = await installmentOrderInput(db, plan, testPhone(phoneIndex), {
        now: new Date(),
      });
      const { orderId } = unwrap(await createOrder(db, input));
      const urls = { returnUrl: "https://site.example/r", cancelUrl: "https://site.example/c" };
      const start = { orderId, provider, locale: "ar", isMobile: true, ...urls } as const;
      expect(await startBnplPayment(start)).toEqual({ ok: false });
      expect(bodies).toEqual([]);
    },
  );

  it("جلسة فُتحت قبل القاعدة لمدة لا تُقسَّط: تُكمَل عند مزوّدها، ولا تُفتح عند غيره", async () => {
    const { id: orderId } = await begin("tamara", EMAIL);
    const urls = { returnUrl: "https://site.example/r", cancelUrl: "https://site.example/c" };
    const start = { orderId, locale: "ar", isMobile: true, ...urls } as const;
    vi.mocked(allowsInstallments)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false);
    expect(await startBnplPayment({ ...start, provider: "tamara" })).toMatchObject({ ok: true });
    expect(await startBnplPayment({ ...start, provider: "tabby" })).toEqual({ ok: false });
    expect(await db.paymentAttempt.count({ where: { orderId } })).toBe(1);
  });

  it("جلسة قديمة انتهت عند المزوّد لمدة لا تُقسَّط: لا تُفتح بدلها جديدة", async () => {
    const { id: orderId } = await begin("tamara", EMAIL);
    sim.end(sim.only("tamara"), "expired");
    const urls = { returnUrl: "https://site.example/r", cancelUrl: "https://site.example/c" };
    const start = { orderId, provider: "tamara", locale: "ar", isMobile: true, ...urls } as const;
    vi.mocked(allowsInstallments).mockReturnValueOnce(false).mockReturnValueOnce(false);
    expect(await startBnplPayment(start)).toEqual({ ok: false, blocked: "order_changed" });
    expect(await db.paymentAttempt.count({ where: { orderId } })).toBe(1);
  });

  it("البريد لا يدخل السجل", async () => {
    await begin("tabby", EMAIL);
    expect(JSON.stringify(sink.lines)).not.toContain(EMAIL);
  });
});
