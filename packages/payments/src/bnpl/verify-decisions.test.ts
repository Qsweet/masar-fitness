import { describe, expect, it, vi } from "vitest";
import type { TabbyConfig } from "./config";
import type { BnplExpectedOrder } from "./result";
import { fakeFetcher, jsonReply } from "./test-support";
import { verifyAndCaptureTabbyPayment } from "./verify";

/** صفوف جدول قرار Tabby التي ترفض أو تحصّل، من طرف إلى طرف بمُحضِر وهمي. */
const TABBY: TabbyConfig = {
  secretKey: "sk_test_tabby-fixture",
  merchantCode: "MASAR_SA",
  apiBase: "https://api.tabby.ai",
};
const PAYMENT = {
  id: "pay-1",
  status: "AUTHORIZED",
  amount: "1499.50",
  currency: "SAR",
  order: { reference_id: "MA-1001" },
  captures: [],
  refunds: [],
};
const FULL = [{ amount: "1499.50" }];
const CAPTURED = { ...PAYMENT, status: "CLOSED", captures: FULL };
const ORDER: BnplExpectedOrder = {
  reference: "MA-1001",
  amountMinor: 149_950,
  currency: "SAR",
  payable: true,
};
const VERIFIED = {
  ok: true,
  providerPaymentId: "pay-1",
  orderReference: "MA-1001",
  amountMinor: 149_950,
  currency: "SAR",
};

function lookup(order: BnplExpectedOrder | null = ORDER) {
  return vi.fn<(reference: string) => Promise<BnplExpectedOrder | null>>(() =>
    Promise.resolve(order),
  );
}

async function run(payment: unknown, order: BnplExpectedOrder | null = ORDER) {
  const { fetcher, calls } = fakeFetcher(jsonReply(payment));
  const result = await verifyAndCaptureTabbyPayment(TABBY, "pay-1", lookup(order), fetcher);
  return { result, calls };
}

describe("verifyAndCaptureTabbyPayment: الرفض قبل أي تحصيل", () => {
  it.each([
    ["عملة أخرى", { currency: "AED" }, "currency_mismatch"],
    ["عملة بحروف صغيرة", { currency: "sar" }, "currency_mismatch"],
    ["بلا عملة", { currency: undefined }, "currency_mismatch"],
    ["مبلغ صفر", { amount: "0" }, "amount_mismatch"],
    ["مبلغ سالب", { amount: "-5.00" }, "amount_mismatch"],
    ["بلا مبلغ", { amount: undefined }, "amount_mismatch"],
    // عُدّل: كان NaN يمرّ من `amountMinor <= 0` فيُحصَّل ويرجع ناجحًا (D-T11)
    ["مبلغ ليس رقمًا", { amount: "abc" }, "amount_mismatch"],
    // عُدّل: كان 699.999 يُقرَّب إلى 70000 هللة؛ صار مرفوضًا (أكثر من خانتين)
    ["أكثر من خانتين عشريتين", { amount: "699.999" }, "amount_mismatch"],
    ["صيغة أُسّية", { amount: "1e3" }, "amount_mismatch"],
  ])("حقول الدفعة غير صالحة (%s): حادثة بلا تحصيل", async (_label, override, incident) => {
    for (const status of ["AUTHORIZED", "CLOSED"]) {
      const payment = { ...PAYMENT, status, captures: FULL, ...override };
      const { result, calls } = await run(payment);
      expect(result).toEqual({
        ok: false,
        disposition: "incident",
        reason: "tabby_invalid_payment_fields",
        incident,
      });
      expect(calls).toHaveLength(1);
    }
  });

  it.each([
    ["بلا مرجع طلب", { order: {} }],
    ["مرجع طلب فارغ", { order: { reference_id: "" } }],
    ["بلا order", { order: undefined }],
  ])("%s: لا طلب يُطابَق، بلا تحصيل", async (_label, override) => {
    const { result, calls } = await run({ ...PAYMENT, ...override });
    expect(result).toEqual({
      ok: false,
      disposition: "unknown_order",
      reason: "tabby_invalid_payment_fields",
    });
    expect(calls).toHaveLength(1);
  });

  it("المرجع لا يطابق طلبًا عندنا: unknown_order بلا تحصيل", async () => {
    const { result, calls } = await run(PAYMENT, null);
    expect(result).toEqual({
      ok: false,
      disposition: "unknown_order",
      reason: "tabby_order_not_found",
    });
    expect(calls).toHaveLength(1);
  });

  it.each([
    [
      "مبلغ المزوّد أقل من طلبنا",
      PAYMENT,
      { ...ORDER, amountMinor: 200_000 },
      "tabby_amount_mismatch",
      "amount_mismatch",
    ],
    [
      "مبلغ المزوّد أكثر من طلبنا",
      CAPTURED,
      { ...ORDER, amountMinor: 100 },
      "tabby_amount_mismatch",
      "amount_mismatch",
    ],
    [
      "طلبنا بغير الريال",
      PAYMENT,
      { ...ORDER, currency: "USD" },
      "tabby_currency_mismatch",
      "currency_mismatch",
    ],
    [
      "AUTHORIZED وطلبنا منتهٍ أو ملغى",
      PAYMENT,
      { ...ORDER, payable: false },
      "tabby_order_not_payable",
      "late_payment_not_payable",
    ],
    [
      "AUTHORIZED مع تحصيل جزئي",
      { ...PAYMENT, captures: [{ amount: "100.00" }] },
      ORDER,
      "tabby_authorized_with_captures",
      "capture_blocked",
    ],
    [
      "CLOSED بتحصيل جزئي",
      { ...CAPTURED, captures: [{ amount: "1499.49" }] },
      ORDER,
      "tabby_closed_partial_capture",
      "amount_mismatch",
    ],
    [
      "CLOSED مع استرداد",
      { ...CAPTURED, refunds: [{ amount: "1499.50" }] },
      ORDER,
      "tabby_refunded",
      "provider_reversed",
    ],
    [
      "CLOSED باسترداد فقط",
      { ...CAPTURED, captures: [], refunds: [{ amount: "1.00" }] },
      ORDER,
      "tabby_refunded",
      "provider_reversed",
    ],
    [
      "captures ليست مصفوفة",
      { ...CAPTURED, captures: "x" },
      ORDER,
      "tabby_ledger_unreadable",
      "capture_blocked",
    ],
    [
      "تحصيل بمبلغ لا يُقرأ",
      { ...CAPTURED, captures: [{ amount: "abc" }] },
      ORDER,
      "tabby_ledger_unreadable",
      "capture_blocked",
    ],
    [
      "refunds لا تُقرأ",
      { ...CAPTURED, refunds: [null] },
      ORDER,
      "tabby_ledger_unreadable",
      "capture_blocked",
    ],
  ])("%s: حادثة بلا تحصيل ولا تسوية", async (_label, payment, order, reason, incident) => {
    const { result, calls } = await run(payment, order);
    expect(result).toEqual({ ok: false, disposition: "incident", reason, incident });
    expect(calls).toHaveLength(1);
  });

  it("AUTHORIZED بتحصيل كامل حالة انتقالية قبل CLOSED: عابر، بلا تحصيل ثانٍ ولا حادثة", async () => {
    const { result, calls } = await run({ ...PAYMENT, captures: FULL });
    expect(result).toEqual({
      ok: false,
      disposition: "retry",
      reason: "tabby_capture_pending_close",
    });
    expect(calls).toHaveLength(1);
  });

  it("معرّف الدفعة في الرد غير المطلوب: حادثة بلا تحصيل", async () => {
    const { result, calls } = await run({ ...PAYMENT, id: "pay-OTHER" });
    expect(result).toEqual({
      ok: false,
      disposition: "incident",
      reason: "tabby_payment_id_mismatch",
      incident: "unknown_reference",
    });
    expect(calls).toHaveLength(1);
  });
});

describe("verifyAndCaptureTabbyPayment: التحقق بعد التحصيل", () => {
  async function capture(...replies: (Response | Error)[]) {
    const { fetcher, calls } = fakeFetcher(jsonReply(PAYMENT), ...replies);
    const result = await verifyAndCaptureTabbyPayment(TABBY, "pay-1", lookup(), fetcher);
    return { result, methods: calls.map((call) => call.method) };
  }

  it("رد التحصيل 200 بجسم لا يثبت التحصيل: تُعاد القراءة، والقراءة تحسم", async () => {
    // عُدّل: كان `res.ok` وحده نجاحًا (D-T5)
    const { result, methods } = await capture(jsonReply({}), jsonReply(CAPTURED));
    expect(result).toEqual(VERIFIED);
    expect(methods).toEqual(["GET", "POST", "GET"]);
  });

  it.each([400, 409, 500])(
    "فشل التحصيل %i ثم القراءة تثبت التحصيل الكامل: ناجحة",
    async (status) => {
      const { result } = await capture(jsonReply({}, status), jsonReply(CAPTURED));
      expect(result).toEqual(VERIFIED);
    },
  );

  it("فشل التحصيل والدفعة ما زالت مفوَّضة بلا تحصيل: عابر بسبب التحصيل", async () => {
    // عُدّل: السبب نفسه (tabby_capture_http_409) لكن بعد إعادة قراءة (T-F10)
    const { result, methods } = await capture(jsonReply({}, 409), jsonReply(PAYMENT));
    expect(result).toEqual({ ok: false, disposition: "retry", reason: "tabby_capture_http_409" });
    expect(methods).toEqual(["GET", "POST", "GET"]);
  });

  it("خطأ شبكة عند التحصيل ثم مفوَّضة بلا تحصيل: عابر، ولا يُرمى", async () => {
    const { result } = await capture(new TypeError("fetch failed"), jsonReply(PAYMENT));
    expect(result).toEqual({
      ok: false,
      disposition: "retry",
      reason: "tabby_capture_network_error",
    });
  });

  it("تعذّر إعادة القراءة بعد التحصيل: عابر بسبب القراءة", async () => {
    const { result } = await capture(jsonReply({}, 500), new TypeError("fetch failed"));
    expect(result).toEqual({
      ok: false,
      disposition: "retry",
      reason: "tabby_verify_network_error",
    });
  });

  it.each([400, 403, 404, 422])(
    "رفض دائم للتحصيل %i والدفعة ما زالت مفوَّضة بلا تحصيل: حادثة لا إعادة",
    async (status) => {
      const { result } = await capture(jsonReply({}, status), jsonReply(PAYMENT));
      expect(result).toEqual({
        ok: false,
        disposition: "incident",
        reason: `tabby_capture_http_${String(status)}`,
        incident: "capture_failed",
      });
    },
  );

  it.each([409, 500, 503])("فشل تحصيل عابر %i ومفوَّضة بلا تحصيل: إعادة", async (status) => {
    const { result } = await capture(jsonReply({}, status), jsonReply(PAYMENT));
    expect(result).toMatchObject({ disposition: "retry" });
  });

  it.each([
    ["409 سباق", jsonReply({}, 409)],
    ["400 already closed", jsonReply({}, 400)],
    ["رد 200 ناقص", jsonReply({})],
  ])("بعد %s القراءة تُظهر AUTHORIZED بتحصيل كامل: انتقالية، عابر", async (_label, reply) => {
    const { result } = await capture(reply, jsonReply({ ...PAYMENT, captures: FULL }));
    expect(result).toEqual({
      ok: false,
      disposition: "retry",
      reason: "tabby_capture_pending_close",
    });
  });

  it("بعد التحصيل AUTHORIZED بتحصيل جزئي: حادثة تحصيل محجوب", async () => {
    const partial = { ...PAYMENT, captures: [{ amount: "10.00" }] };
    const { result } = await capture(jsonReply(partial), jsonReply(partial));
    expect(result).toEqual({
      ok: false,
      disposition: "incident",
      reason: "tabby_authorized_with_captures",
      incident: "capture_blocked",
    });
  });

  it.each([
    ["أُغلقت بلا تحصيل", { ...PAYMENT, status: "CLOSED" }],
    ["أُغلقت مع استرداد", { ...CAPTURED, refunds: [{ amount: "1499.50" }] }],
    ["مفوَّضة مع استرداد", { ...PAYMENT, refunds: [{ amount: "1.00" }] }],
  ])("بعد التحصيل الحالة لا تُحسم آليًّا (%s): حادثة فشل تحصيل", async (_label, after) => {
    const { result } = await capture(jsonReply(after), jsonReply(after));
    expect(result).toEqual({
      ok: false,
      disposition: "incident",
      reason: "tabby_capture_unconfirmed",
      incident: "capture_failed",
    });
  });

  it("رد تحصيل بمبلغ غير مبلغ طلبنا لا يُعدّ نجاحًا", async () => {
    const other = { ...CAPTURED, amount: "10.00", captures: [{ amount: "10.00" }] };
    const { result } = await capture(jsonReply(other), jsonReply(other));
    expect(result).toMatchObject({ disposition: "incident", incident: "capture_failed" });
  });
});
