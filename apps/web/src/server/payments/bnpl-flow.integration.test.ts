import { createHmac } from "node:crypto";
import { createDb, createOrder, creditWalletLedger, markOrderPaid, type Db } from "@masar/db";
import {
  createPlan,
  createTestClub,
  forceExpireOrder,
  orderInput,
  resetCommerceTables,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type TestProduct,
} from "@masar/db/test-support";
import { BnplSimulator, SIM_TAMARA } from "@masar/payments/test-support";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createLogSink } from "./bnpl-test-fixtures";

/**
 * رحلة التقسيط كاملة على قاعدة حقيقية: البدء، والإشعار الفعلي، والعودة، والمحفظة. المزوّد محاكٍ في
 * الذاكرة مكان `fetch` العام، والإيصال مُراقَب. لا شبكة ولا مزوّد حقيقي.
 */
const PRICE = 149_950;
const PARALLEL = 6;
const HEADER_VALUE = "tabby-webhook-fixture-value-32-characters";
const PROVIDERS = ["tabby", "tamara"] as const;
type Provider = (typeof PROVIDERS)[number];

const sink = createLogSink();
const dispatchReceipt = vi.fn();
const db: Db = createDb(testDatabaseUrl());

vi.mock("../db", () => ({ getDb: () => db }));
vi.mock("../env", () => ({
  getEnv: () => ({ SITE_URL: "https://site.example", PAYMENTS: { mode: "off" } }),
}));
vi.mock("../logger", () => ({ logger: sink.logger }));
vi.mock("../content/site-content", () => ({
  getSiteContent: () =>
    Promise.resolve({
      settings: {
        "club.contact": { locality: { ar: "بريدة" }, street: { ar: "طريق" }, postalCode: "52581" },
      },
    }),
}));
vi.mock("../messaging/order-receipt", () => ({ dispatchOrderReceiptIfNeeded: dispatchReceipt }));
vi.mock("./throttle", () => ({ allowWebhookFromIp: () => true }));

const { handleBnplWebhook } = await import("./bnpl-runtime");
const { startBnplPayment } = await import("./bnpl-start");
const { verifyOrderPayment } = await import("./verify");
const { payOrderFromWallet } = await import("../wallet/pay-order");

let sim: BnplSimulator;
let clubId = "";
let plan: TestProduct;
let phoneIndex = 0;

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
  vi.stubGlobal("fetch", sim.fetch);
  vi.stubEnv("TABBY_SECRET_KEY", "sk_test_fixture");
  vi.stubEnv("TABBY_MERCHANT_CODE", "SIM");
  vi.stubEnv("TABBY_API_BASE", "");
  vi.stubEnv("TABBY_WEBHOOK_HEADER_NAME", "X-Auth-Key");
  vi.stubEnv("TABBY_WEBHOOK_HEADER_VALUE", HEADER_VALUE);
  vi.stubEnv("TAMARA_API_TOKEN", SIM_TAMARA.apiToken);
  vi.stubEnv("TAMARA_NOTIFICATION_TOKEN", SIM_TAMARA.notificationToken);
  vi.stubEnv("TAMARA_SANDBOX", "true");
  vi.stubEnv("PAYMENTS_MIN_PAYMENT_MINUTES", "10");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  sink.lines.length = 0;
});

afterAll(async () => {
  await db.$executeRaw`TRUNCATE wallet_topups, wallet_ledger_entries, wallet_accounts CASCADE`;
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function newOrder() {
  phoneIndex += 1;
  const input = orderInput(plan.slug, PRICE, { buyer: testBuyer(testPhone(phoneIndex)) });
  const { orderId } = unwrap(await createOrder(db, { ...input, now: new Date() }));
  return db.order.findUniqueOrThrow({ where: { id: orderId } });
}

function begin(orderId: string, provider: Provider) {
  return startBnplPayment({
    ...{ orderId, provider, locale: "ar", isMobile: undefined },
    returnUrl: "https://site.example/return",
    cancelUrl: "https://site.example/order",
  });
}

function tamaraToken(): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const signed = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ iss: "Tamara" })}`;
  const signature = createHmac("sha256", SIM_TAMARA.notificationToken).update(signed);
  return `${signed}.${signature.digest("base64url")}`;
}

/** إشعار كما يصل: لا حالة فيه تُصدَّق. `event` لتمارا وحدها. */
function notify(provider: Provider, id: string, event = "order_approved"): Promise<Response> {
  const body =
    provider === "tabby"
      ? { id, status: "authorized" }
      : { order_id: id, order_reference_id: "MSR-x", event_type: event };
  const headers: Record<string, string> =
    provider === "tabby"
      ? { "x-auth-key": HEADER_VALUE }
      : { authorization: `Bearer ${tamaraToken()}` };
  const url = `https://site.example/api/payments/webhooks/${provider}`;
  const request = new Request(url, { method: "POST", headers, body: JSON.stringify(body) });
  return handleBnplWebhook(request, provider);
}

const statusOf = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id } })).status;

describe.each(PROVIDERS)("%s: الرحلة", (provider) => {
  it("البدء يوجّه إلى صفحة المزوّد ومعه محاولة حيّة بمبلغ الطلب", async () => {
    const order = await newOrder();
    const started = await begin(order.id, provider);
    expect(started).toEqual({
      ok: true,
      url: `https://checkout.${provider}.example/${sim.only(provider).id}`,
    });
    expect(await db.paymentAttempt.findMany({ where: { orderId: order.id } })).toMatchObject([
      { provider, status: "pending", amountMinor: order.totalMinor },
    ]);
  });

  it("إشعارات متوازية مع عودة العميل: تسوية واحدة وتحصيل واحد، وإيصال للطلب", async () => {
    const order = await newOrder();
    await begin(order.id, provider);
    const payment = sim.only(provider);
    sim.approve(payment);
    const [replies] = await Promise.all([
      Promise.all(Array.from({ length: PARALLEL }, () => notify(provider, payment.id))),
      verifyOrderPayment(order.id),
    ]);
    // من وجد مزامنة جارية يرد 503 فيعيد المزوّد، ولا يرد أحد بغير 200 و503
    expect(replies.every((reply) => [200, 503].includes(reply.status))).toBe(true);
    const again = await notify(provider, payment.id);
    expect(again.status).toBe(200);
    expect(payment.captured).toBe(1);
    expect(await statusOf(order.id)).toBe("fulfilled");
    expect(await db.membership.count({ where: { orderId: order.id } })).toBe(1);
    const verified = { entityId: order.id, action: "payment_verified" };
    expect(await db.auditLog.count({ where: verified })).toBe(1);
    expect(dispatchReceipt).toHaveBeenCalledWith(order.id);
  });

  it("العودة وحدها تكفي حين يضيع الإشعار", async () => {
    const order = await newOrder();
    await begin(order.id, provider);
    sim.approve(sim.only(provider));
    await verifyOrderPayment(order.id);
    expect(await statusOf(order.id)).toBe("fulfilled");
  });

  it("المحفظة محجوبة ما دامت الجلسة مفتوحة بلا خصم، وتعمل بعد انتهائها", async () => {
    const order = await newOrder();
    unwrap(
      await creditWalletLedger(db, {
        ...{ clubId, customerId: order.customerId, entryKind: "topup_settled" },
        ...{ amountMinor: PRICE, bonusAmountMinor: 0, idempotencyKey: `t:${order.id}` },
        ...{ referenceType: "wallet_topup", referenceId: order.id, note: "اختبار" },
      }),
    );
    await begin(order.id, provider);
    const { publicToken, customerId } = order;
    const pay = () => payOrderFromWallet(db, { publicToken, customerId, now: new Date() });
    const blocked = await pay();
    expect(blocked.ok ? null : blocked.error.reason).toBe("payment.attempt_in_progress");
    expect(await db.walletLedgerEntry.count({ where: { entryKind: "order_debit" } })).toBe(0);
    sim.end(sim.only(provider), "expired");
    expect((await notify(provider, sim.only(provider).id, "order_expired")).status).toBe(200);
    expect((await pay()).ok).toBe(true);
    expect(await statusOf(order.id)).toBe("fulfilled");
  });

  it("إلغاء عند المزوّد ثم اختيار الآخر: الجلسة الأولى تُقرأ أولًا فيبدأ الثاني مباشرة", async () => {
    const order = await newOrder();
    const other = provider === "tabby" ? "tamara" : "tabby";
    await begin(order.id, provider);
    expect(await begin(order.id, other)).toEqual({ ok: false, blocked: "session_open" });
    sim.end(sim.only(provider), "expired");
    expect((await begin(order.id, other)).ok).toBe(true);
  });

  it("دفع ثم ضغط دفعًا جديدًا: يُسوّى الأول ولا تُفتح جلسة ثانية", async () => {
    const order = await newOrder();
    await begin(order.id, provider);
    sim.approve(sim.only(provider));
    const other = provider === "tabby" ? "tamara" : "tabby";
    expect(await begin(order.id, other)).toEqual({ ok: false, blocked: "order_changed" });
    expect(dispatchReceipt).toHaveBeenCalledWith(order.id);
    expect(await statusOf(order.id)).toBe("fulfilled");
    expect(sim.payments.size).toBe(1);
  });

  it("إشعار متأخر لطلب منتهٍ: 200 بحادثة، بلا تحصيل ولا تفعيل", async () => {
    const order = await newOrder();
    await begin(order.id, provider);
    const payment = sim.only(provider);
    await forceExpireOrder(db, order.id);
    sim.approve(payment);
    const reply = await notify(provider, payment.id);
    expect([reply.status, await reply.json()]).toEqual([
      200,
      { received: true, outcome: "incident" },
    ]);
    expect(payment.captured).toBe(0);
    expect(await statusOf(order.id)).toBe("expired");
  });

  it("موافقة متأخرة على محاولة انتهت والعميل يدفع عند الآخر: لا تحصيل ولا تفعيل، وحادثة", async () => {
    const order = await newOrder();
    const other = provider === "tabby" ? "tamara" : "tabby";
    await begin(order.id, provider);
    const late = sim.only(provider);
    sim.end(late, "expired");
    expect((await notify(provider, late.id, "order_expired")).status).toBe(200);
    expect((await begin(order.id, other)).ok).toBe(true);
    sim.approve(late);
    expect(await (await notify(provider, late.id)).json()).toMatchObject({ outcome: "incident" });
    expect(late.captured).toBe(0);
    expect(await statusOf(order.id)).toBe("pending_payment");
    const incidents = await db.paymentIncident.findMany({ where: { orderId: order.id } });
    expect(incidents.map((row) => row.kind)).toEqual(["late_payment_not_payable"]);
    const live = await db.paymentAttempt.findMany({ where: { provider: other } });
    expect(live).toMatchObject([{ orderId: order.id, status: "pending" }]);
  });

  it("المزوّد لا يُقرأ: 503 بلا تغيير، والإعادة تسوّي", async () => {
    const order = await newOrder();
    await begin(order.id, provider);
    const payment = sim.only(provider);
    sim.approve(payment);
    sim.loseReplies(/^GET /u, 1);
    expect((await notify(provider, payment.id)).status).toBe(503);
    expect(await statusOf(order.id)).toBe("pending_payment");
    expect((await notify(provider, payment.id)).status).toBe(200);
    expect(await statusOf(order.id)).toBe("fulfilled");
  });

  it("سوّتها الصورة القديمة والمحاولة ما زالت حيّة (تراجع ثم عودة): إعادة بلا أثر مزدوج", async () => {
    const order = await newOrder();
    await begin(order.id, provider);
    const payment = sim.only(provider);
    payment.status = provider === "tabby" ? "CLOSED" : "authorised";
    payment.captures.push({ amount: "1499.50" });
    unwrap(
      await markOrderPaid(db, {
        ...{ orderId: order.id, now: new Date(), actor: "provider" },
        payment: { provider, providerPaymentId: payment.id, amountMinor: PRICE, currency: "SAR" },
      }),
    );
    expect(await (await notify(provider, payment.id)).json()).toMatchObject({ outcome: "settled" });
    const attempt = await db.paymentAttempt.findFirstOrThrow({ where: { orderId: order.id } });
    expect(attempt).toMatchObject({ status: "captured", settlementResult: "replayed" });
    expect(await db.membership.count({ where: { orderId: order.id } })).toBe(1);
  });
});

describe("Tabby: توثيق الإشعار وجلسات ما قبل المحرك", () => {
  it("ترويسة خاطئة: 401 بلا نداء للمزوّد ولا كتابة", async () => {
    const order = await newOrder();
    await begin(order.id, "tabby");
    const payment = sim.only("tabby");
    sim.approve(payment);
    const calls = sim.calls.length;
    const url = "https://site.example/api/payments/webhooks/tabby";
    const body = JSON.stringify({ id: payment.id, status: "authorized" });
    const headers = { "x-auth-key": "wrong" };
    const reply = await handleBnplWebhook(
      new Request(url, { method: "POST", headers, body }),
      "tabby",
    );
    expect(reply.status).toBe(401);
    expect(sim.calls).toHaveLength(calls);
    expect(await statusOf(order.id)).toBe("pending_payment");
  });

  it("جلسة قديمة بلا محاولة والعميل يدفع الآن عند تمارا: لا تحصيل، وحادثة", async () => {
    const order = await newOrder();
    await sim.fetch("https://api.tabby.ai/api/v2/checkout", {
      method: "POST",
      body: JSON.stringify({
        payment: { amount: "1499.50", order: { reference_id: order.reference } },
      }),
    });
    const old = sim.only("tabby");
    sim.approve(old);
    await begin(order.id, "tamara");
    expect(await (await notify("tabby", old.id)).json()).toMatchObject({ outcome: "incident" });
    expect(old.captured).toBe(0);
    expect(await statusOf(order.id)).toBe("pending_payment");
  });

  it("بلا PAYMENTS_MIN_PAYMENT_MINUTES: لا جلسة ولا محاولة، وسطر خطأ يسمّي المتغير", async () => {
    vi.stubEnv("PAYMENTS_MIN_PAYMENT_MINUTES", "");
    const order = await newOrder();
    expect(await begin(order.id, "tabby")).toEqual({ ok: false });
    expect(sim.calls).toHaveLength(0);
    expect(await db.paymentAttempt.count()).toBe(0);
    expect(sink.lines[0]).toMatchObject({
      event: "payment.bnpl_config_invalid",
      fields: { variable: "PAYMENTS_MIN_PAYMENT_MINUTES" },
    });
  });
});
