import { createHmac } from "node:crypto";
import { ok } from "@masar/domain";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BNPL_ORDER as ORDER,
  createLogSink,
  httpError,
  providerCalls,
  stubProvider as provider,
} from "./bnpl-test-fixtures";

/**
 * سياسة رموز رد إشعار تمارا وأمان التسوية، عبر منطق @masar/payments الحقيقي بمُحضِر وهمي مكان `fetch`
 * وقاعدة وهمية. لا شبكة ولا مزوّد حقيقي.
 */
const sink = createLogSink();
const logs = sink.lines;
const findOrder = vi.fn();
const createIncidents = vi.fn();
const markOrderPaid = vi.fn();
const dispatchReceipt = vi.fn();

vi.mock("@masar/db", () => ({
  markOrderPaid,
  // جلسة بلا محاولة (فُتحت قبل دخول المحرك): هذا الملف يثبّت مسارها القائم
  findAttemptBySession: () => Promise.resolve(undefined),
  getOrderPaymentSummary: () => Promise.resolve({ liveAttempt: null }),
}));
vi.mock("../db", () => ({
  getDb: () => ({
    order: {
      findUnique: findOrder,
      aggregate: () =>
        Promise.resolve({ _count: 0, _min: { paidAt: null }, _max: { paidAt: null } }),
    },
    paymentIncident: { createMany: createIncidents },
  }),
}));
vi.mock("../env", () => ({ getEnv: () => ({ SITE_URL: "https://site.example" }) }));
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

const { handleBnplWebhook, startBnplPayment } = await import("./bnpl-runtime");

const NOTIFY = "tamara-notification-fixture-secret";
const API_TOKEN = "tamara-api-token-fixture-secret";
const AUTHORISED = {
  order_id: "tamara-order-1",
  status: "authorised",
  authorized_amount: { amount: 1499.5, currency: "SAR" },
};
const DETAILS = {
  order_id: "tamara-order-1",
  order_reference_id: "MSR-0001001",
  status: "approved",
  total_amount: { amount: 1499.5, currency: "SAR" },
};
const EVENT = {
  order_id: "tamara-order-1",
  order_reference_id: "MSR-0001001",
  event_type: "order_approved",
  data: [],
};

function jwt(claims: Record<string, unknown>, secret = NOTIFY): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const signed = `${encode({ alg: "HS256", typ: "JWT" })}.${encode(claims)}`;
  return `${signed}.${createHmac("sha256", secret).update(signed).digest("base64url")}`;
}
function fresh(): string {
  const now = Math.floor(Date.now() / 1000);
  return jwt({ exp: now + 900, iat: now, iss: "Tamara" });
}

function webhook(body: unknown = EVENT, token: string | null = fresh()): Promise<Response> {
  const url = new URL("https://site.example/api/payments/webhooks/tamara");
  if (token !== null) url.searchParams.set("tamaraToken", token);
  const request = new Request(url, { method: "POST", body: JSON.stringify(body) });
  return handleBnplWebhook(request, "tamara");
}

beforeEach(() => {
  vi.stubEnv("TAMARA_API_TOKEN", API_TOKEN);
  vi.stubEnv("TAMARA_NOTIFICATION_TOKEN", NOTIFY);
  vi.stubEnv("TAMARA_SANDBOX", "true");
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
  providerCalls.length = 0;
});

describe("إشعار تمارا order_approved: 503 كي تعيد تمارا الإرسال", () => {
  it("طلب نظام آخر على حساب تمارا نفسه: 200 بلا قراءة ولا نداء ولا سطر خطأ (القرار 196)", async () => {
    const reply = await webhook({ ...EVENT, order_reference_id: "PR123" });
    expect(reply.status).toBe(200);
    expect(await reply.json()).toEqual({ received: true, outcome: "ignored" });
    expect(findOrder).not.toHaveBeenCalled();
    expect(providerCalls).toHaveLength(0);
    expect(logs).toEqual([]);
  });

  it("لا طلب عندنا بالمرجع: 503 وسطر خطأ، بلا نداء authorise", async () => {
    findOrder.mockResolvedValue(null);
    expect((await webhook()).status).toBe(503);
    expect(providerCalls).toHaveLength(0);
    expect(logs).toEqual([
      {
        level: "error",
        event: "payment.bnpl_unknown_order",
        fields: {
          provider: "tamara",
          providerPaymentId: "tamara-order-1",
          orderReference: null,
          reason: "order_not_found",
        },
      },
    ]);
  });

  it.each([
    [
      "خطأ شبكة عند التفويض",
      [DETAILS, new TypeError("fetch failed")],
      "tamara_authorise_network_error",
    ],
    ["500 عند التفويض", [DETAILS, httpError(500)], "tamara_authorise_http_500"],
    ["409 والطلب ما زال approved", [DETAILS, httpError(409), DETAILS], "tamara_status_approved"],
    ["تعذّر قراءة الطلب", [httpError(500)], "tamara_order_http_500"],
    ["الطلب ما زال new", [{ ...DETAILS, status: "new" }], "tamara_status_new"],
  ])("عطل عابر عند تمارا (%s): 503 وسطر خطأ بالمرجع والمعرّف", async (_label, replies, reason) => {
    provider(...replies);
    expect((await webhook()).status).toBe(503);
    expect(markOrderPaid).not.toHaveBeenCalled();
    expect(logs).toEqual([
      {
        level: "error",
        event: "payment.bnpl_webhook_retry",
        fields: {
          provider: "tamara",
          providerPaymentId: "tamara-order-1",
          orderReference: "MSR-0001001",
          reason,
        },
      },
    ]);
  });

  it.each([
    ["قراءة الطلب", () => findOrder.mockRejectedValue(new Error("db down"))],
    ["التسوية", () => markOrderPaid.mockRejectedValue(new Error("db down"))],
  ])("عطل قاعدتنا في %s: 503، ولا يُرمى", async (_label, arrange) => {
    provider(DETAILS, AUTHORISED);
    arrange();
    expect((await webhook()).status).toBe(503);
    expect(JSON.stringify(logs)).not.toContain(API_TOKEN);
  });
});

describe("إشعار تمارا: عطل الإيصال لا يغيّر مصير التسوية", () => {
  it("بعد تسوية ناجحة: 200 settled وسطر خطأ بلا رسالة العطل", async () => {
    provider(DETAILS, AUTHORISED);
    dispatchReceipt.mockRejectedValue(new Error("audit rejected +966512345678"));
    const response = await webhook();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ outcome: "settled" });
    expect(markOrderPaid).toHaveBeenCalledTimes(1);
    expect(logs.at(-1)).toMatchObject({
      level: "error",
      event: "payment.bnpl_receipt_failed",
      fields: { provider: "tamara", providerPaymentId: "tamara-order-1", errorName: "Error" },
    });
    expect(JSON.stringify(logs)).not.toContain("966512345678");
  });

  it("إعادة إرسال لطلب مدفوع بالدفعة نفسها: 200 ignored بلا تسوية ولا نداء للمزوّد", async () => {
    const paid = { paidProvider: "tamara", paidProviderPaymentId: "tamara-order-1" };
    findOrder.mockResolvedValue({ ...ORDER, status: "fulfilled", ...paid });
    dispatchReceipt.mockRejectedValue(new Error("mail down"));
    const response = await webhook();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ outcome: "ignored" });
    expect(markOrderPaid).not.toHaveBeenCalled();
    expect(providerCalls).toHaveLength(0);
    expect(logs.at(-1)).toMatchObject({ level: "error", event: "payment.bnpl_receipt_failed" });
  });
});

describe("startBnplPayment", () => {
  const input = {
    orderId: "order-uuid-1",
    provider: "tabby" as const,
    locale: "ar" as const,
    returnUrl: "https://site.example/ok",
    cancelUrl: "https://site.example/cancel",
    isMobile: undefined,
  };

  it("TABBY_API_BASE غير مسموح: لا جلسة ولا نداء، وسطر خطأ يسمّي المتغير", async () => {
    vi.stubEnv("TABBY_SECRET_KEY", "sk_test_fixture");
    vi.stubEnv("TABBY_MERCHANT_CODE", "MASAR_SA");
    vi.stubEnv("TABBY_API_BASE", "https://evil.example");
    const full = { ...ORDER, customerName: "عميل", customerPhoneE164: "+966500000001" };
    findOrder.mockResolvedValue({
      ...full,
      items: [{ durationMonths: 12 }],
      firstPaymentMinor: null,
      digitalEnrollment: null,
      serviceEntitlements: [],
      customer: { createdAt: new Date() },
    });
    expect(await startBnplPayment(input)).toEqual({ ok: false });
    expect(providerCalls).toHaveLength(0);
    expect(logs.map((line) => [line.event, line.fields])).toEqual([
      ["payment.bnpl_config_invalid", { variable: "TABBY_API_BASE" }],
      ["payment.bnpl_start_failed", { provider: "tabby", reason: "tabby_disabled" }],
    ]);
  });
});
