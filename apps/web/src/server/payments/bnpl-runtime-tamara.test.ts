import { createHmac } from "node:crypto";
import { DomainError, err, ok } from "@masar/domain";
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
    order: { findUnique: findOrder },
    paymentIncident: { createMany: createIncidents },
  }),
}));
vi.mock("../env", () => ({ getEnv: () => ({ SITE_URL: "https://site.example" }) }));
vi.mock("../logger", () => ({ logger: sink.logger }));
vi.mock("../messaging/order-receipt", () => ({ dispatchOrderReceiptIfNeeded: dispatchReceipt }));
vi.mock("./throttle", () => ({ allowWebhookFromIp: () => true }));

const { handleBnplWebhook } = await import("./bnpl-runtime");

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

function incidentKinds(): unknown[] {
  return createIncidents.mock.calls.flatMap(([arg]) =>
    (arg as { data: { kind: string }[] }).data.map((row) => row.kind),
  );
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

describe("إشعار تمارا: التوثيق والجسم", () => {
  it("المزوّد غير مضبوط: 404", async () => {
    vi.stubEnv("TAMARA_NOTIFICATION_TOKEN", "");
    expect((await webhook()).status).toBe(404);
  });

  it.each([
    ["بلا رمز", null],
    ["توقيع بسر آخر", jwt({ exp: 9_999_999_999 }, "other-secret")],
    ["رمز منتهٍ (exp مضى)", jwt({ exp: 1_681_216_443, iat: 1_681_215_543, iss: "Tamara" })],
  ])("توثيق فاشل (%s): 401 بلا قراءة طلب ولا نداء", async (_label, token) => {
    expect((await webhook(EVENT, token)).status).toBe(401);
    expect(findOrder).not.toHaveBeenCalled();
    expect(providerCalls).toHaveLength(0);
  });

  it("الرمز من ترويسة Authorization مقبول، وبلا exp يبقى مقبولًا بتوقيعه", async () => {
    provider(DETAILS, AUTHORISED);
    const request = new Request("https://site.example/api/payments/webhooks/tamara", {
      method: "POST",
      body: JSON.stringify(EVENT),
      headers: { authorization: `Bearer ${jwt({ iss: "Tamara" })}` },
    });
    expect((await handleBnplWebhook(request, "tamara")).status).toBe(200);
  });

  it.each([{}, { ...EVENT, order_id: "" }, { ...EVENT, order_reference_id: undefined }])(
    "جسم بلا معرّف أو مرجع %j: 400",
    async (body) => {
      expect((await webhook(body)).status).toBe(400);
    },
  );

  it.each(["order_declined", "order_expired", "order_captured", "order_authorised"])(
    "حدث %s: 200 مُهمل بلا قراءة طلب ولا نداء (السلوك القائم)",
    async (eventType) => {
      const response = await webhook({ ...EVENT, event_type: eventType });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ received: true, outcome: "ignored" });
      expect(findOrder).not.toHaveBeenCalled();
      expect(providerCalls).toHaveLength(0);
    },
  );
});

describe("إشعار تمارا order_approved: 200", () => {
  it("تفويض مطابق من رد تمارا: تسوية بمعرّف طلب تمارا ومبلغ طلبنا المطابَق، 200", async () => {
    provider(DETAILS, AUTHORISED);
    const response = await webhook();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: "settled" });
    expect(providerCalls.map((call) => [call.method, call.url])).toEqual([
      ["GET", "https://api-sandbox.tamara.co/orders/tamara-order-1"],
      ["POST", "https://api-sandbox.tamara.co/orders/tamara-order-1/authorise"],
    ]);
    expect(markOrderPaid.mock.calls[0]?.[1]).toMatchObject({
      orderId: "order-uuid-1",
      payment: {
        provider: "tamara",
        providerPaymentId: "tamara-order-1",
        amountMinor: 149_950,
        currency: "SAR",
      },
    });
    expect(dispatchReceipt).toHaveBeenCalledExactlyOnceWith("order-uuid-1");
  });

  it("إعادة إرسال لطلب مدفوع بالدفعة نفسها: 200 بلا نداء authorise ولا تسوية", async () => {
    const paid = { paidProvider: "tamara", paidProviderPaymentId: "tamara-order-1" };
    findOrder.mockResolvedValue({ ...ORDER, status: "fulfilled", ...paid });
    expect((await webhook()).status).toBe(200);
    expect(providerCalls).toHaveLength(0);
    expect(markOrderPaid).not.toHaveBeenCalled();
    expect(incidentKinds()).toEqual([]);
  });

  it.each([
    ["منتهٍ", { status: "expired" }, "late_payment_not_payable"],
    ["ملغى", { status: "cancelled" }, "late_payment_not_payable"],
    [
      "مدفوع بدفعة أخرى",
      { status: "paid", paidProvider: "moyasar", paidProviderPaymentId: "m-1" },
      "order_already_paid",
    ],
    [
      "مدفوع بطلب تمارا آخر",
      { status: "paid", paidProvider: "tamara", paidProviderPaymentId: "t-2" },
      "order_already_paid",
    ],
    ["بغير الريال", { currency: "USD" }, "currency_mismatch"],
  ])("طلبنا %s: حادثة وسطر خطأ ثم 200، بلا نداء authorise", async (_label, override, kind) => {
    findOrder.mockResolvedValue({ ...ORDER, ...override });
    const response = await webhook();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: "incident" });
    expect(providerCalls).toHaveLength(0);
    expect(incidentKinds()).toEqual([kind]);
    expect(logs.at(-1)).toMatchObject({
      level: "error",
      event: "payment.bnpl_incident",
      fields: {
        provider: "tamara",
        providerPaymentId: "tamara-order-1",
        orderReference: "MSR-0001001",
      },
    });
  });

  it.each([
    [
      "مبلغ التفويض أقل من طلبنا",
      [DETAILS, { ...AUTHORISED, authorized_amount: { amount: 1, currency: "SAR" } }],
      "amount_mismatch",
    ],
    [
      "عملة التفويض أخرى",
      [DETAILS, { ...AUTHORISED, authorized_amount: { amount: 1499.5, currency: "AED" } }],
      "currency_mismatch",
    ],
    [
      "طلب تمارا لمرجع آخر (جسم إشعار مزوَّر)",
      [{ ...DETAILS, order_reference_id: "MSR-0000002" }],
      "unknown_reference",
    ],
    [
      "إجمالي طلب تمارا لا يطابق",
      [{ ...DETAILS, total_amount: { amount: 10, currency: "SAR" } }],
      "amount_mismatch",
    ],
    ["رفض دائم للتفويض 400", [DETAILS, httpError(400), DETAILS], "capture_blocked"],
    [
      "409 ثم الطلب منتهٍ عند تمارا",
      [DETAILS, httpError(409), { ...DETAILS, status: "expired" }],
      "provider_reversed",
    ],
  ])("رد تمارا يرفض رفضًا دائمًا (%s): حادثة ثم 200، بلا تسوية", async (_label, replies, kind) => {
    provider(...replies);
    expect((await webhook()).status).toBe(200);
    expect(markOrderPaid).not.toHaveBeenCalled();
    expect(incidentKinds()).toEqual([kind]);
  });

  it.each([
    [
      "409 والطلب مفوَّض مطابق عند تمارا",
      [DETAILS, httpError(409), { ...DETAILS, status: "authorised" }],
    ],
    [
      "رد تفويض بلا authorized_amount",
      [
        DETAILS,
        { ...AUTHORISED, authorized_amount: undefined },
        { ...DETAILS, status: "authorised" },
      ],
    ],
    ["مفوَّض سلفًا (تفويض آلي أو إعادة بعد عطل عندنا)", [{ ...DETAILS, status: "authorised" }]],
  ])("%s: تسوية من قراءة تمارا، 200", async (_label, replies) => {
    // عُدّل: كان «409 ⇒ 503» مثبَّتًا صحيحًا؛ صار الحكم من GET /orders/{order_id}
    provider(...replies);
    const response = await webhook();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: "settled" });
    expect(markOrderPaid).toHaveBeenCalledOnce();
  });

  it("التسوية ترفض بعد التفويض (طلب انتهى أثناء النداء): حادثة مسموعة، 200", async () => {
    provider(DETAILS, AUTHORISED);
    markOrderPaid.mockResolvedValue(err(new DomainError("conflict", "order.not_payable")));
    expect((await webhook()).status).toBe(200);
    expect(incidentKinds()).toEqual(["late_payment_not_payable"]);
    expect(dispatchReceipt).not.toHaveBeenCalled();
  });
});
