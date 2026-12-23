import { DomainError, err, ok } from "@masar/domain";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BNPL_ORDER as ORDER,
  TABBY_CAPTURED as CAPTURED,
  TABBY_PAYMENT as PAYMENT,
  createLogSink,
  providerCalls as fetchCalls,
  stubProvider as provider,
} from "./bnpl-test-fixtures";

/**
 * إشعار Tabby: ما يُرد عليه 200 (عولج، أُهمل، رُفض رفضًا دائمًا بعد حادثة) وما يُرفض قبل المعالجة،
 * عبر منطق @masar/payments الحقيقي، بمُحضِر وهمي مكان `fetch` وقاعدة وهمية. لا شبكة ولا مزوّد حقيقي.
 */
const sink = createLogSink();
const logs = sink.lines;
const findOrder = vi.fn();
const createIncidents = vi.fn();
const markOrderPaid = vi.fn();
const dispatchReceipt = vi.fn();
const allowWebhookFromIp = vi.fn();

vi.mock("@masar/db", () => ({
  markOrderPaid,
  // جلسة بلا محاولة (فُتحت قبل دخول المحرك): هذا الملف يثبّت مسارها القائم
  findAttemptBySession: () => Promise.resolve(undefined),
  getOrderPaymentSummary: () => Promise.resolve({ liveAttempt: null }),
}));
vi.mock("../db", () => ({
  getDb: () => ({
    order: { findUnique: findOrder },
    paymentIncident: { createMany: createIncidents },
  }),
}));
vi.mock("../env", () => ({ getEnv: () => ({ SITE_URL: "https://site.example" }) }));
vi.mock("../logger", () => ({ logger: sink.logger }));
vi.mock("../messaging/order-receipt", () => ({ dispatchOrderReceiptIfNeeded: dispatchReceipt }));
vi.mock("./throttle", () => ({ allowWebhookFromIp }));

const { handleBnplWebhook } = await import("./bnpl-runtime");

const SECRET_KEY = "sk_test_tabby-fixture-secret";

function webhook(body: unknown = { id: "pay-1", status: "authorized" }): Promise<Response> {
  const request = new Request("https://site.example/api/payments/webhooks/tabby", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return handleBnplWebhook(request, "tabby");
}

function incidents(): unknown[] {
  return createIncidents.mock.calls.flatMap(([arg]) => (arg as { data: unknown[] }).data);
}

beforeEach(() => {
  vi.stubEnv("TABBY_SECRET_KEY", SECRET_KEY);
  vi.stubEnv("TABBY_MERCHANT_CODE", "MASAR_SA");
  vi.stubEnv("TABBY_API_BASE", "");
  allowWebhookFromIp.mockReturnValue(true);
  findOrder.mockResolvedValue(ORDER);
  createIncidents.mockResolvedValue({ count: 1 });
  markOrderPaid.mockResolvedValue(ok({ replayed: false }));
  dispatchReceipt.mockResolvedValue(undefined);
  provider();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  logs.length = 0;
  fetchCalls.length = 0;
});

describe("إشعار Tabby: ردود بلا معالجة", () => {
  it("المزوّد غير مضبوط: 404 بلا أي نداء", async () => {
    vi.stubEnv("TABBY_SECRET_KEY", "");
    expect((await webhook()).status).toBe(404);
    expect(fetchCalls).toHaveLength(0);
  });

  it("TABBY_API_BASE غير مسموح: 404 وسطر خطأ يسمّي المتغير لا قيمته، بلا نداء", async () => {
    vi.stubEnv("TABBY_API_BASE", "https://evil.example");
    expect((await webhook()).status).toBe(404);
    expect(fetchCalls).toHaveLength(0);
    expect(logs).toEqual([
      {
        level: "error",
        event: "payment.bnpl_config_invalid",
        fields: { variable: "TABBY_API_BASE" },
      },
    ]);
  });

  it("TABBY_API_BASE=https://api.tabby.sa: النداءات على العنوان السعودي", async () => {
    vi.stubEnv("TABBY_API_BASE", "https://api.tabby.sa");
    provider(PAYMENT, CAPTURED);
    expect((await webhook()).status).toBe(200);
    expect(fetchCalls.map((call) => call.url)).toEqual([
      "https://api.tabby.sa/api/v2/payments/pay-1",
      "https://api.tabby.sa/api/v2/payments/pay-1/captures",
    ]);
  });

  it.each(["not-json", "[]", {}, { id: "" }, { id: 7 }])("جسم بلا معرّف %j: 400", async (body) => {
    expect((await webhook(body)).status).toBe(400);
    expect(fetchCalls).toHaveLength(0);
  });

  it("تجاوز حد المعدل: 429", async () => {
    allowWebhookFromIp.mockReturnValue(false);
    expect((await webhook()).status).toBe(429);
  });

  it("مفتاح الحد آخر قيمة في x-forwarded-for (ما كتبه الوسيط) لا ما اختاره المرسِل", async () => {
    allowWebhookFromIp.mockReturnValue(false);
    const headers = { "x-forwarded-for": "1.1.1.1, 203.0.113.7", "x-real-ip": "2.2.2.2" };
    const request = new Request("http://127.0.0.1/hook", { method: "POST", headers, body: "{}" });
    await handleBnplWebhook(request, "tabby");
    expect(allowWebhookFromIp).toHaveBeenCalledWith("203.0.113.7");
  });
});

describe("إشعار Tabby: 200 لما عولج أو أُهمل أو رُفض رفضًا دائمًا", () => {
  it("AUTHORIZED وطلبنا قابل للدفع: تحصيل ثم تسوية بقيم المزوّد المطابقة، 200", async () => {
    provider(PAYMENT, CAPTURED);
    const response = await webhook();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: "settled" });
    expect(fetchCalls.map((call) => call.method)).toEqual(["GET", "POST"]);
    expect(markOrderPaid).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      orderId: "order-uuid-1",
      now: expect.any(Date) as Date,
      actor: "provider",
      payment: {
        provider: "tabby",
        providerPaymentId: "pay-1",
        amountMinor: 149_950,
        currency: "SAR",
      },
    });
    expect(dispatchReceipt).toHaveBeenCalledExactlyOnceWith("order-uuid-1");
    expect(incidents()).toEqual([]);
  });

  it("إعادة إرسال لدفعة مسوّاة (CLOSED محصَّلة، والتسوية replay): 200 بلا تحصيل", async () => {
    provider(CAPTURED);
    findOrder.mockResolvedValue({ ...ORDER, status: "fulfilled", paidProvider: "tabby" });
    markOrderPaid.mockResolvedValue(ok({ replayed: true }));
    expect((await webhook({ id: "pay-1", status: "closed" })).status).toBe(200);
    expect(fetchCalls.map((call) => call.method)).toEqual(["GET"]);
    expect(incidents()).toEqual([]);
  });

  it.each([
    ["CREATED", PAYMENT.captures],
    ["REJECTED", PAYMENT.captures],
    ["EXPIRED", PAYMENT.captures],
    ["CLOSED", []],
  ])("حالة بلا مال %s: 200 بلا بحث عن الطلب ولا تسوية", async (status, captures) => {
    provider({ ...PAYMENT, status, captures });
    const response = await webhook();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: "ignored" });
    expect(findOrder).not.toHaveBeenCalled();
    expect(markOrderPaid).not.toHaveBeenCalled();
    expect(logs.map((line) => line.level)).toEqual(["info"]);
  });

  it.each([
    ["مبلغ المزوّد لا يطابق طلبنا", { ...PAYMENT, amount: "100.00" }, ORDER, "amount_mismatch"],
    ["عملة أخرى", { ...PAYMENT, currency: "AED" }, ORDER, "currency_mismatch"],
    ["طلبنا منتهٍ", PAYMENT, { ...ORDER, status: "expired" }, "late_payment_not_payable"],
    ["طلبنا ملغى", PAYMENT, { ...ORDER, status: "cancelled" }, "late_payment_not_payable"],
    [
      "استرداد عند المزوّد",
      { ...CAPTURED, refunds: [{ amount: "1.00" }] },
      ORDER,
      "provider_reversed",
    ],
  ])(
    "رفض دائم (%s): حادثة وسطر خطأ ثم 200، بلا تحصيل ولا تسوية",
    async (_l, payment, order, kind) => {
      provider(payment);
      findOrder.mockResolvedValue(order);
      const response = await webhook();
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ received: true, outcome: "incident" });
      expect(fetchCalls.map((call) => call.method)).toEqual(["GET"]);
      expect(markOrderPaid).not.toHaveBeenCalled();
      expect(incidents()).toEqual([
        {
          clubId: "club-uuid-1",
          orderId: "order-uuid-1",
          kind,
          data: {
            provider: "tabby",
            providerPaymentId: "pay-1",
            reason: expect.any(String) as string,
          },
          openedAt: expect.any(Date) as Date,
        },
      ]);
      expect(createIncidents.mock.calls[0]?.[0]).toMatchObject({ skipDuplicates: true });
      expect(logs).toEqual([
        {
          level: "error",
          event: "payment.bnpl_incident",
          fields: {
            provider: "tabby",
            providerPaymentId: "pay-1",
            orderReference: "MSR-0001001",
            reason: expect.any(String) as string,
            incident: kind,
          },
        },
      ]);
    },
  );

  it.each([
    ["order.not_payable", "late_payment_not_payable"],
    ["order.already_paid", "order_already_paid"],
    ["payment.already_used", "payment_already_used"],
    ["payment.amount_mismatch", "amount_mismatch"],
  ])("مال محصَّل والتسوية ترفض (%s): حادثة مسموعة لا صمت، 200", async (reason, kind) => {
    provider(PAYMENT, CAPTURED);
    markOrderPaid.mockResolvedValue(err(new DomainError("conflict", reason)));
    expect((await webhook()).status).toBe(200);
    expect(incidents()).toMatchObject([{ kind, data: { reason } }]);
    expect(dispatchReceipt).not.toHaveBeenCalled();
    expect(logs.at(-1)).toMatchObject({
      level: "error",
      event: "payment.bnpl_incident",
      fields: { orderReference: "MSR-0001001", providerPaymentId: "pay-1" },
    });
  });

  it("حادثة من النوع نفسه مفتوحة للطلب (دفعة ثانية مختلفة): سطر خطأ مميَّز لا طيّ صامت", async () => {
    provider({ ...PAYMENT, id: "pay-2", amount: "100.00" });
    createIncidents.mockResolvedValue({ count: 0 });
    expect((await webhook({ id: "pay-2" })).status).toBe(200);
    expect(logs).toEqual([
      {
        level: "error",
        event: "payment.bnpl_incident_deduped",
        fields: {
          provider: "tabby",
          providerPaymentId: "pay-2",
          orderReference: "MSR-0001001",
          reason: "tabby_amount_mismatch",
          incident: "amount_mismatch",
        },
      },
    ]);
  });
});
