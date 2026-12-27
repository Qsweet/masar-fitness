import { createDb, createOrder, creditWalletLedger, type Db } from "@masar/db";
import {
  createPlan,
  createTestClub,
  orderInput,
  resetCommerceTables,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  TEST_MIN_PAYMENT_MINUTES,
  unwrap,
  type TestProduct,
} from "@masar/db/test-support";
import { createProvider, FakeProviderStore, parsePaymentsConfig } from "@masar/payments";
import { BnplSimulator } from "@masar/payments/test-support";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createLogSink } from "./bnpl-test-fixtures";

/**
 * تبديل طريقة الدفع والجلسة الأولى مفتوحة: أزرار النادي ويلا ستارت والمحفظة على قاعدة حقيقية. البطاقة
 * بمزوّد الاختبار، والتقسيط بمحاكٍ مكان `fetch` العام. لا شبكة.
 */
const PRICE = 149_950;
const TOKEN_LENGTH = 43;
const sink = createLogSink();
const dispatchReceipt = vi.fn();
const db: Db = createDb(testDatabaseUrl());
let store: FakeProviderStore;
let purchase: { orderId: string } | null = null;
let checksAllowed = true;

class Redirect extends Error {}

function fakePayments() {
  const parsed = parsePaymentsConfig({
    ...{ PAYMENTS_MODE: "test", PAYMENTS_PROVIDER: "fake" },
    PAYMENTS_MIN_PAYMENT_MINUTES: String(TEST_MIN_PAYMENT_MINUTES),
    PAYMENTS_FAKE_WEBHOOK_SECRET: "f".repeat(32),
  });
  if (!parsed.ok || parsed.value.mode === "off") throw new Error("fixture");
  const clock = () => new Date();
  const hostedPageUrl = (id: string) => `https://card.example/${id}`;
  const provider = createProvider(parsed.value, { fetch, clock, fake: { store, hostedPageUrl } });
  const { minPaymentMinutes } = parsed.value;
  return {
    deps: { db, provider, logger: sink.logger, clock, minPaymentMinutes },
    fakeStore: store,
  };
}

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Redirect(url);
  },
  notFound: () => {
    throw new Error("404");
  },
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ host: "site.example" })),
}));
vi.mock("../db", () => ({ getDb: () => db }));
vi.mock("../env", () => ({ getEnv: () => ({ SITE_URL: "https://site.example" }) }));
vi.mock("../logger", () => ({ logger: sink.logger }));
vi.mock("../messaging/order-receipt", () => ({ dispatchOrderReceiptIfNeeded: dispatchReceipt }));
vi.mock("../checkout/flag", () => ({ requireCheckout: () => undefined }));
vi.mock("../checkout/throttle", () => ({ requestIp: () => Promise.resolve("127.0.0.1") }));
vi.mock("./throttle", () => ({
  allowPaymentStart: () => true,
  allowPaymentStartGlobally: () => true,
  allowPaymentCheck: () => checksAllowed,
}));
vi.mock("./runtime", () => ({ getPayments: fakePayments, paymentLogger: sink.logger }));
vi.mock("./request-device", () => ({ requestIsMobile: () => Promise.resolve(true) }));
vi.mock("./demo-guard", () => ({ requireDemoPayments: vi.fn() }));
vi.mock("../tracking/stamp-order", () => ({ stampOrderTracking: vi.fn() }));
vi.mock("../online/auth", () => ({ readPurchase: () => Promise.resolve(purchase) }));
vi.mock("../online/checkout-profile", () => ({ seedCheckoutProfile: vi.fn() }));
vi.mock("../online/config", () => ({ onlineSalesOpen: () => true, onlinePreview: () => false }));
vi.mock("../online/offers", () => ({ onlineOffer: vi.fn() }));
vi.mock("../online/vault", () => ({ randomToken: vi.fn() }));

const { payOrder } = await import("./actions");
const { startOnlinePayment } = await import("../online/purchase-actions");
const { payOrderFromWalletRefreshing } = await import("../wallet/pay-order-refresh");

let sim: BnplSimulator;
let clubId = "";
let plan: TestProduct;
let orderIndex = 0;

beforeAll(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 12 });
});

beforeEach(async () => {
  await db.$executeRaw`
    TRUNCATE wallet_topups, wallet_ledger_entries, wallet_accounts, payment_incidents,
      payment_attempts, audit_logs, memberships, order_discounts, order_items, orders, customers CASCADE`;
  sim = new BnplSimulator();
  store = new FakeProviderStore();
  checksAllowed = true;
  vi.stubGlobal("fetch", sim.fetch);
  vi.stubEnv("TABBY_SECRET_KEY", "sk_test_fixture");
  vi.stubEnv("TABBY_MERCHANT_CODE", "SIM");
  vi.stubEnv("TABBY_API_BASE", "");
  vi.stubEnv("TABBY_WEBHOOK_HEADER_NAME", "");
  vi.stubEnv("TABBY_WEBHOOK_HEADER_VALUE", "");
  vi.stubEnv("PAYMENTS_MIN_PAYMENT_MINUTES", String(TEST_MIN_PAYMENT_MINUTES));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

afterAll(async () => {
  await db.$executeRaw`TRUNCATE wallet_topups, wallet_ledger_entries, wallet_accounts CASCADE`;
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function newOrder() {
  orderIndex += 1;
  const publicToken = String(orderIndex).padStart(TOKEN_LENGTH, "t");
  const input = orderInput(plan.slug, PRICE, { buyer: testBuyer(testPhone(orderIndex)) });
  const created = await createOrder(db, { ...input, publicToken, now: new Date() });
  const { orderId } = unwrap(created);
  purchase = { orderId };
  return db.order.findUniqueOrThrow({ where: { id: orderId } });
}

/** ضغطة زر: ترجع العنوان الذي وُجّه إليه العميل. */
async function press(surface: "club" | "online", token: string, method: string): Promise<string> {
  const form = new FormData();
  form.set("method", method);
  form.set("token", token);
  form.set("locale", "ar");
  try {
    await (surface === "club" ? payOrder(form) : startOnlinePayment(form));
  } catch (error) {
    if (error instanceof Redirect) return error.message;
    throw error;
  }
  throw new Error("لا توجيه");
}

const statusOf = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id } })).status;

describe.each(["club", "online"] as const)("تبديل الطريقة: %s", (surface) => {
  const openNotice =
    surface === "club" ? /\/orders\/\w+\?pay=session_open$/u : /notice=session_open$/u;

  it("جلسة تابي مفتوحة: زر تابي يعيد صفحتها، والبطاقة تُرفض بتنبيه لا بصمت", async () => {
    const { publicToken } = await newOrder();
    const url = await press(surface, publicToken, "tabby");
    expect(url).toContain("checkout.tabby.example");
    expect(await press(surface, publicToken, "moyasar")).toMatch(openNotice);
    expect(await press(surface, publicToken, "tabby")).toBe(url);
    expect(sim.payments.size).toBe(1);
  });

  it("جلسة بطاقة مفتوحة: تابي تُرفض بتنبيه، بلا جلسة عندها", async () => {
    const { publicToken } = await newOrder();
    expect(await press(surface, publicToken, "moyasar")).toContain("card.example");
    expect(await press(surface, publicToken, "tabby")).toMatch(openNotice);
    expect(sim.payments.size).toBe(0);
  });

  it("تابي انتهت عند المزوّد بلا إشعار: البطاقة تبدأ من أول ضغطة", async () => {
    const { publicToken } = await newOrder();
    await press(surface, publicToken, "tabby");
    sim.end(sim.only("tabby"), "expired");
    expect(await press(surface, publicToken, "moyasar")).toContain("card.example");
  });

  it("دُفعت عند تابي ثم ضغط البطاقة: تُسوّى ويُرسل إيصالها، ولا جلسة بطاقة", async () => {
    const { publicToken, id } = await newOrder();
    await press(surface, publicToken, "tabby");
    sim.approve(sim.only("tabby"));
    expect(await press(surface, publicToken, "moyasar")).not.toMatch(/card\.example|session_open/u);
    expect(await statusOf(id)).toBe("fulfilled");
    expect(dispatchReceipt).toHaveBeenCalledWith(id);
    expect(await db.paymentAttempt.count({ where: { orderId: id } })).toBe(1);
  });
});

describe("المحفظة تقرأ الجلسة المفتوحة قبل الرفض", () => {
  async function openedTabby() {
    const order = await newOrder();
    const { customerId, id, publicToken } = order;
    unwrap(
      await creditWalletLedger(db, {
        ...{ clubId, customerId, entryKind: "topup_settled", amountMinor: PRICE },
        ...{ bonusAmountMinor: 0, idempotencyKey: `t:${id}`, note: "اختبار" },
        ...{ referenceType: "wallet_topup", referenceId: id },
      }),
    );
    await press("club", publicToken, "tabby");
    const pay = async (payer = customerId) => {
      const input = { publicToken, customerId: payer, now: new Date() };
      const paid = await payOrderFromWalletRefreshing(db, input);
      return paid.ok ? "paid" : paid.error.reason;
    };
    return { id, pay };
  }
  const debits = () => db.walletLedgerEntry.count({ where: { entryKind: "order_debit" } });

  it("ما زالت مفتوحة: تُرفض بلا خصم. انتهت بلا إشعار: تُدفع من أول ضغطة", async () => {
    const { id, pay } = await openedTabby();
    expect(await pay()).toBe("payment.attempt_in_progress");
    expect(await debits()).toBe(0);
    sim.end(sim.only("tabby"), "expired");
    expect(await pay()).toBe("paid");
    expect(await statusOf(id)).toBe("fulfilled");
    expect(await debits()).toBe(1);
  });

  it("دُفعت عند تابي: تُسوّى بها ولا تُخصم المحفظة", async () => {
    const { id, pay } = await openedTabby();
    sim.approve(sim.only("tabby"));
    expect(await pay()).toBe("order.not_payable");
    expect(await debits()).toBe(0);
    expect(await db.order.findUniqueOrThrow({ where: { id } })).toMatchObject({
      paidProvider: "tabby",
    });
  });

  it("عميل آخر أو حد القراءات: لا قراءة من المزوّد", async () => {
    const { pay } = await openedTabby();
    const calls = sim.calls.length;
    expect(await pay("00000000-0000-4000-8000-000000000000")).toBe("order.not_payable");
    checksAllowed = false;
    expect(await pay()).toBe("payment.attempt_in_progress");
    expect(sim.calls).toHaveLength(calls);
  });
});
