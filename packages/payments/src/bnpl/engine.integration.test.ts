import { expireDueOrders, type Db } from "@masar/db";
import {
  createDbClients,
  createPlan,
  createTestClub,
  disconnectAll,
  forceExpireOrder,
  resetCommerceTables,
  testDatabaseUrl,
  TEST_NOW,
  TEST_PAYMENT_WINDOW_MINUTES,
  type TestProduct,
} from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PaymentDeps } from "../deps";
import { reconcileOnce } from "../reconcile";
import { syncAttempt } from "../sync";
import {
  createHarness,
  newPendingOrder,
  start,
  startRedirect,
  type Harness,
} from "../test-support";
import { createTabbyProvider, createTamaraProvider, type BnplBuyerDetails } from "./adapter";
import { BnplSimulator, SIM_TABBY, SIM_TAMARA } from "./simulator";

/** التقسيط داخل المحرك على قاعدة حقيقية، بمحاكي مزوّد في الذاكرة. لا شبكة ولا مزوّد حقيقي. */
const PRICE = 149_950;
const MINUTE_MS = 60_000;
const PARALLEL = 8;
const PROVIDERS = ["tabby", "tamara"] as const;
const COMPLETE = /POST .*\/(captures|authorise)$/u;
const BUYER: BnplBuyerDetails = {
  locale: "ar",
  buyerName: "عميل اختبار",
  buyerPhoneE164: "+966500000001",
  registeredSince: TEST_NOW,
  paidHistory: { count: 0, firstPaidAt: null, lastPaidAt: null },
  itemTitle: "اشتراك",
  webhookUrl: "https://site.example/api/payments/webhooks/x",
};

let db: Db;
let clients: Db[];
let plan: TestProduct;
let harness: Harness;
let sim: BnplSimulator;

beforeAll(async () => {
  [db, ...clients] = createDbClients(PARALLEL + 1) as [Db, ...Db[]];
  expect(testDatabaseUrl()).toContain("_test");
  await resetCommerceTables(db);
  plan = await createPlan(db, await createTestClub(db), { priceMinor: PRICE, durationMonths: 1 });
});

beforeEach(async () => {
  await db.$executeRaw`
    TRUNCATE audit_logs, memberships, order_discounts, order_items, orders, customers CASCADE`;
  harness = createHarness(db);
  sim = new BnplSimulator();
});

afterAll(async () => {
  await resetCommerceTables(db);
  await disconnectAll([db, ...clients]);
});

function depsOf(id: (typeof PROVIDERS)[number]): PaymentDeps {
  const options = { fetch: sim.fetch, buyer: BUYER };
  return harness.withProvider(
    id === "tabby"
      ? createTabbyProvider(SIM_TABBY, options)
      : createTamaraProvider(SIM_TAMARA, options),
  );
}

const order = (id: string) => db.order.findUniqueOrThrow({ where: { id } });
const attemptRow = (id: string) => db.paymentAttempt.findUniqueOrThrow({ where: { id } });
const kinds = async (orderId: string) =>
  (await db.paymentIncident.findMany({ where: { orderId } })).map((row) => row.kind);
const at = (minutes: number) => new Date(TEST_NOW.getTime() + minutes * MINUTE_MS);

async function opened(id: (typeof PROVIDERS)[number]) {
  const deps = depsOf(id);
  const orderId = await newPendingOrder(db, plan.slug, PRICE);
  const { attempt, result } = await startRedirect(deps, orderId);
  return { deps, orderId, attempt, url: result.url, payment: sim.only(id) };
}

describe.each(PROVIDERS)("%s في محرك الدفع", (id) => {
  it("كل جلسة محاولة: المزوّد ومرجعه، والمبلغ إجمالي الطلب بالهللة وما أُرسل بالريال يساويه", async () => {
    const { orderId, attempt, payment, url } = await opened(id);
    expect(await attemptRow(attempt.id)).toMatchObject({
      ...{ orderId, provider: id, providerMode: "test", status: "pending" },
      ...{ amountMinor: PRICE, currency: "SAR", providerSessionId: payment.id, resumeUrl: url },
    });
    expect((await order(orderId)).totalMinor).toBe(PRICE);
    expect(String(payment.amount)).toBe(id === "tabby" ? "1499.50" : "1499.5");
  });

  it("ضغطة ثانية: الصفحة نفسها بلا جلسة ثانية", async () => {
    const { deps, orderId, attempt, url } = await opened(id);
    const again = await start(deps, orderId);
    expect(again).toEqual({ ok: true, value: { kind: "redirect", attemptId: attempt.id, url } });
    expect(sim.payments.size).toBe(1);
  });

  it("مزامنات متكررة ومتوازية لدفعة واحدة: تحصيل واحد وتفعيل واحد", async () => {
    const { deps, orderId, attempt, payment } = await opened(id);
    sim.approve(payment);
    await Promise.all(
      clients.map((client) => syncAttempt({ ...deps, db: client }, attempt.id, "webhook")),
    );
    await syncAttempt(deps, attempt.id, "return");
    expect(payment.captured).toBe(1);
    expect(sim.count(COMPLETE)).toBe(1);
    expect(await order(orderId)).toMatchObject({
      ...{ status: "fulfilled", paidProvider: id, paidProviderPaymentId: payment.id },
      paidAmountMinor: PRICE,
    });
    expect(await attemptRow(attempt.id)).toMatchObject({
      ...{ status: "captured", settlementResult: "paid", providerPaymentId: payment.id },
    });
    expect(await db.membership.count({ where: { orderId } })).toBe(1);
    expect(await db.orderReceipt.count({ where: { orderId } })).toBe(1);
    expect(await kinds(orderId)).toEqual([]);
  });

  it("الإشعار ضاع والعميل لم يعد: المطابقة تكمل الدفعة وتسوّي", async () => {
    const { deps, orderId, payment } = await opened(id);
    sim.approve(payment);
    harness.setMinutes(3);
    expect(await reconcileOnce(deps)).toMatchObject({ synced: 1 });
    expect((await order(orderId)).status).toBe("fulfilled");
    expect(await db.membership.count({ where: { orderId } })).toBe(1);
    expect(await db.orderReceipt.count({ where: { orderId } })).toBe(1);
  });

  it("رد التحصيل وما بعده انقطع: لا تسوية ولا حادثة، ثم تُسوّى مرة من القراءة التالية", async () => {
    const { deps, orderId, attempt, payment } = await opened(id);
    sim.approve(payment);
    // الردود كلها تنقطع من لحظة الإكمال: التنفيذ تم عند المزوّد ونحن لا نعلم
    sim.loseReplies(id === "tabby" ? /captures$/u : /authorise$/u, 1);
    const first = await syncAttempt(deps, attempt.id, "webhook");
    if (first.kind === "provider_error") {
      expect((await order(orderId)).status).toBe("pending_payment");
      await syncAttempt(deps, attempt.id, "webhook");
    }
    expect((await order(orderId)).status).toBe("fulfilled");
    expect(payment.captured).toBe(1);
    expect(await kinds(orderId)).toEqual([]);
  });

  it.each(["expired", "declined"] as const)(
    "%s عند المزوّد: المحاولة تنتهي، ومزوّد آخر يبدأ، والطلب يُنهى بمهلته",
    async (ending) => {
      const { deps, orderId, attempt, payment } = await opened(id);
      sim.end(payment, ending);
      await syncAttempt(deps, attempt.id, "webhook");
      const status = ending === "expired" ? "expired" : "failed";
      expect((await attemptRow(attempt.id)).status).toBe(status);
      expect(await kinds(orderId)).toEqual([]);
      const card = await startRedirect(harness.deps, orderId);
      harness.store.close(card.attempt.providerSessionId ?? "");
      await syncAttempt(harness.deps, card.attempt.id, "return");
      const now = at(TEST_PAYMENT_WINDOW_MINUTES + 1);
      expect(await expireDueOrders(db, { now, limit: 10 })).toBe(1);
      expect((await order(orderId)).status).toBe("expired");
    },
  );

  it("جلسة مفتوحة تحجب مزوّدًا آخر وتحمي الطلب من الإنهاء حتى يحسمها المزوّد", async () => {
    const { deps, orderId, payment } = await opened(id);
    const other = await start(harness.deps, orderId);
    expect(other.ok ? null : other.error.reason).toBe("payment.attempt_in_progress");
    const late = TEST_PAYMENT_WINDOW_MINUTES + 1;
    expect(await expireDueOrders(db, { now: at(late), limit: 10 })).toBe(0);
    // دُفعت بعد المهلة والمحاولة حيّة: الطلب ما زال ينتظرها فيُسوّى
    sim.approve(payment);
    harness.setMinutes(late);
    await reconcileOnce(deps);
    expect((await order(orderId)).status).toBe("fulfilled");
  });

  it("موافقة متأخرة وطلبنا انتهى: لا تحصيل ولا تفعيل، وحادثة", async () => {
    const { deps, orderId, attempt, payment } = await opened(id);
    await forceExpireOrder(db, orderId);
    sim.approve(payment);
    await syncAttempt(deps, attempt.id, "webhook");
    await syncAttempt(deps, attempt.id, "webhook");
    expect(sim.count(COMPLETE)).toBe(0);
    expect((await order(orderId)).status).toBe("expired");
    expect(await db.membership.count({ where: { orderId } })).toBe(0);
    expect(await kinds(orderId)).toEqual(["late_payment_not_payable"]);
  });

  it("محصَّلة سلفًا وطلبنا انتهى: مال بلا تفعيل، حادثة واحدة", async () => {
    const { deps, orderId, attempt, payment } = await opened(id);
    sim.approve(payment);
    await sim.fetch(completeUrl(id, payment.id), {
      method: "POST",
      body: JSON.stringify({ amount: "1499.50" }),
    });
    await forceExpireOrder(db, orderId);
    await syncAttempt(deps, attempt.id, "webhook");
    expect((await order(orderId)).status).toBe("expired");
    expect(await db.membership.count({ where: { orderId } })).toBe(0);
    expect(await kinds(orderId)).toEqual(["late_payment_not_payable"]);
  });

  it("مبلغ المزوّد يخالف طلبنا بهللة: لا تحصيل ولا تفعيل، وحادثة مبلغ", async () => {
    const { deps, orderId, attempt, payment } = await opened(id);
    payment.amount = id === "tabby" ? "1499.49" : 1499.49;
    sim.approve(payment);
    await syncAttempt(deps, attempt.id, "webhook");
    expect(sim.count(COMPLETE)).toBe(0);
    expect((await order(orderId)).status).toBe("pending_payment");
    expect(await kinds(orderId)).toEqual(["amount_mismatch"]);
  });

  it("مرجع الطلب عند المزوّد لغيرنا: لا تحصيل ولا تفعيل، وحادثة مرجع", async () => {
    const { deps, orderId, attempt, payment } = await opened(id);
    payment.reference = "MSR-9999999";
    sim.approve(payment);
    await syncAttempt(deps, attempt.id, "webhook");
    expect(sim.count(COMPLETE)).toBe(0);
    expect((await order(orderId)).status).toBe("pending_payment");
    expect(await kinds(orderId)).toEqual(["unknown_reference"]);
  });

  it("انقطاع عند إنشاء الجلسة: المحاولة failed ويبدأ العميل من جديد", async () => {
    const deps = depsOf(id);
    const orderId = await newPendingOrder(db, plan.slug, PRICE);
    sim.loseReplies(/checkout$/u, 1);
    const failed = await start(deps, orderId);
    expect(failed.ok ? null : failed.error.reason).toBe("payment.provider_unavailable");
    expect(await db.paymentAttempt.findFirstOrThrow({ where: { orderId } })).toMatchObject({
      ...{ status: "failed", failureReason: "provider_unreachable" },
    });
    expect((await start(deps, orderId)).ok).toBe(true);
  });

  it.each([401, 404])(
    "قراءة مرفوضة دائمًا (%i): حادثة stuck_pending واحدة بعد الموعد بساعة، والطلب محمي",
    async (httpStatus) => {
      const { deps, orderId, attempt } = await opened(id);
      sim.rejectReads = httpStatus;
      const { deadlineAt } = await attemptRow(attempt.id);
      const alertMinute = (deadlineAt.getTime() - TEST_NOW.getTime()) / MINUTE_MS + 60;
      harness.setMinutes(alertMinute - 1);
      expect((await syncAttempt(deps, attempt.id, "reconcile")).kind).toBe("provider_error");
      expect(await kinds(orderId)).toEqual([]);
      harness.setMinutes(alertMinute);
      await syncAttempt(deps, attempt.id, "reconcile");
      await syncAttempt(deps, attempt.id, "reconcile");
      expect(await kinds(orderId)).toEqual(["stuck_pending"]);
      const alerts = harness.logs.filter((line) => line.event === "payment.incident_open");
      expect(alerts).toHaveLength(1);
      expect((await attemptRow(attempt.id)).status).toBe("pending");
      expect((await order(orderId)).status).toBe("pending_payment");
    },
  );

  it("قراءة تتعطل بعد التسوية: لا حادثة تعليق", async () => {
    const { deps, orderId, attempt, payment } = await opened(id);
    sim.approve(payment);
    await syncAttempt(deps, attempt.id, "webhook");
    sim.rejectReads = 401;
    harness.setMinutes(24 * 60 + 1);
    await reconcileOnce(deps);
    expect(await kinds(orderId)).toEqual([]);
  });

  it("سجل المحرك بلا رابط صفحة ولا بيانات مشترٍ", async () => {
    const { url } = await opened(id);
    const text = JSON.stringify(harness.logs);
    expect(text).not.toContain(url);
    expect(text).not.toContain(BUYER.buyerPhoneE164);
  });
});

describe("Tabby: استرداد بعد التسوية", () => {
  it("يُكشف في الفحص اليومي بحادثة، والطلب لا يتغير", async () => {
    const { deps, orderId, attempt, payment } = await opened("tabby");
    sim.approve(payment);
    await syncAttempt(deps, attempt.id, "webhook");
    payment.refunds.push({ amount: "10.00" });
    harness.setMinutes(24 * 60 + 1);
    expect(await reconcileOnce(deps)).toMatchObject({ rechecked: 1 });
    expect(await kinds(orderId)).toEqual(["provider_reversed"]);
    expect((await order(orderId)).status).toBe("fulfilled");
    const total = async () =>
      (await db.paymentAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).refundedMinor;
    expect(await total()).toBe(1_000);
    // جزئي ثانٍ: لا حادثة جديدة، والمجموع يزيد (القرار 208)
    payment.refunds.push({ amount: "5.50" });
    await syncAttempt(deps, attempt.id, "webhook");
    expect(await total()).toBe(1_550);
    payment.refunds.pop();
    await syncAttempt(deps, attempt.id, "webhook");
    expect(await total()).toBe(1_550);
  });
});

describe("Tabby: بيئة الدفعة", () => {
  it("دفعة حيّة والمفتاح تجريبي: لا نداء تحصيل ولا تفعيل، وتُرفض", async () => {
    const { deps, orderId, attempt, payment } = await opened("tabby");
    payment.isTest = false;
    sim.approve(payment);
    await syncAttempt(deps, attempt.id, "webhook");
    expect(sim.count(COMPLETE)).toBe(0);
    expect(payment.captured).toBe(0);
    expect((await order(orderId)).status).toBe("pending_payment");
  });
});

function completeUrl(id: (typeof PROVIDERS)[number], reference: string): string {
  return id === "tabby"
    ? `${SIM_TABBY.apiBase}/api/v2/payments/${reference}/captures`
    : `https://api-sandbox.tamara.co/orders/${reference}/authorise`;
}
