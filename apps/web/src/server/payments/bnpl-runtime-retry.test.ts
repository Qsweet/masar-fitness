import { DomainError, err, ok } from "@masar/domain";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BNPL_ORDER as ORDER,
  TABBY_CAPTURED as CAPTURED,
  TABBY_PAYMENT as PAYMENT,
  createLogSink,
  httpError,
  providerCalls as fetchCalls,
  stubProvider as provider,
} from "./bnpl-test-fixtures";

/**
 * إشعار Tabby: ما يُرد عليه بغير 200 كي يعيد المزوّد الإرسال (طلب غير موجود، عطل عابر، عطل عندنا)،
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

describe("إشعار Tabby: رد غير 200 كي يعيد المزوّد الإرسال", () => {
  it("دفعة نظام آخر على رمز المتجر نفسه: 200 بلا تحصيل ولا سطر خطأ (القرار 197)", async () => {
    provider({ ...PAYMENT, order: { reference_id: "PR123" } });
    const reply = await webhook();
    expect(reply.status).toBe(200);
    expect(await reply.json()).toEqual({ received: true, outcome: "ignored" });
    expect(findOrder).not.toHaveBeenCalled();
    expect(fetchCalls).toHaveLength(1);
    expect(logs).toEqual([]);
  });

  it("لا طلب عندنا يطابق مرجع الدفعة: 404 (نص وثيقة Tabby) وسطر خطأ، بلا تحصيل", async () => {
    provider(PAYMENT);
    findOrder.mockResolvedValue(null);
    expect((await webhook()).status).toBe(404);
    expect(fetchCalls).toHaveLength(1);
    expect(logs).toEqual([
      {
        level: "error",
        event: "payment.bnpl_unknown_order",
        fields: {
          provider: "tabby",
          providerPaymentId: "pay-1",
          orderReference: null,
          reason: "tabby_order_not_found",
        },
      },
    ]);
  });

  it.each([
    ["خطأ شبكة عند القراءة", [new TypeError("fetch failed")]],
    ["5xx من المزوّد", [httpError(500)]],
    ["404 من المزوّد (منطقة خاطئة)", [httpError(404)]],
    ["تحصيل غير محسوم", [PAYMENT, httpError(409), PAYMENT]],
    ["مفوَّضة بتحصيل كامل (انتقالية)", [{ ...PAYMENT, captures: CAPTURED.captures }]],
    ["تحصيل ثم تعذّر القراءة", [PAYMENT, new TypeError("fetch failed")]],
  ])("عطل عابر عند المزوّد (%s): 503 وسطر خطأ، بلا تسوية", async (_label, replies) => {
    provider(...replies);
    expect((await webhook()).status).toBe(503);
    expect(markOrderPaid).not.toHaveBeenCalled();
    expect(logs.at(-1)).toMatchObject({ level: "error", event: "payment.bnpl_webhook_retry" });
  });

  it.each([
    ["البحث عن الطلب", () => findOrder.mockRejectedValue(new Error("db down"))],
    ["التسوية", () => markOrderPaid.mockRejectedValue(new Error("db down"))],
    [
      "رفض تسوية غير معروف (invariant)",
      () => markOrderPaid.mockResolvedValue(err(new DomainError("invariant", "order.x"))),
    ],
  ])("عطل عندنا في %s: 503 وسطر خطأ، ولا يُرمى", async (_label, arrange) => {
    provider(PAYMENT, CAPTURED);
    arrange();
    expect((await webhook()).status).toBe(503);
    expect(logs.at(-1)).toMatchObject({
      level: "error",
      event: "payment.bnpl_webhook_failed",
      fields: { provider: "tabby" },
    });
  });

  it("عطل الإيصال بعد تسوية ناجحة: التسوية تثبت (200 settled) والعطل يُسجَّل بلا رسالته", async () => {
    provider(PAYMENT, CAPTURED);
    dispatchReceipt.mockRejectedValue(new Error("mail down +966512345678"));
    const response = await webhook();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ outcome: "settled" });
    expect(markOrderPaid).toHaveBeenCalledTimes(1);
    expect(logs.at(-1)).toMatchObject({
      level: "error",
      event: "payment.bnpl_receipt_failed",
      fields: { provider: "tabby", providerPaymentId: "pay-1", errorName: "Error" },
    });
    expect(JSON.stringify(logs)).not.toContain("966512345678");
  });

  it("تعذّر كتابة الحادثة: 503 لا 200، فلا تضيع", async () => {
    provider({ ...PAYMENT, amount: "100.00" });
    createIncidents.mockRejectedValue(new Error("db down"));
    expect((await webhook()).status).toBe(503);
  });

  it("السجلات بلا سر ولا بيانات شخصية", async () => {
    provider(PAYMENT, CAPTURED);
    await webhook();
    provider({ ...PAYMENT, amount: "100.00" });
    await webhook();
    const text = JSON.stringify(logs);
    expect(text).not.toContain(SECRET_KEY);
    expect(logs.flatMap((line) => Object.keys(line.fields)).sort()).toEqual(
      [
        ...["incident", "orderReference", "provider", "providerPaymentId", "reason"],
        ...["orderReference", "provider", "providerPaymentId", "replayed"],
      ].sort(),
    );
  });
});
