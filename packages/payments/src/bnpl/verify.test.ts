import { describe, expect, it, vi } from "vitest";
import type { TabbyConfig } from "./config";
import type { BnplExpectedOrder } from "./result";
import { fakeFetcher, jsonReply } from "./test-support";
import { verifyAndCaptureTabbyPayment } from "./verify";

/**
 * بدأت اختبارات توصيف (characterization) ثم عُدّل منها ما كان يثبّت خللًا مُصلَحًا (مذكور عند كل اختبار).
 * مُحضِر وهمي بلا شبكة: لا تُثبت صحة الواجهة عند المزوّد (يلزمها تحقق Sandbox).
 */
const TABBY: TabbyConfig = {
  secretKey: "sk_test_tabby-fixture",
  merchantCode: "MASAR_SA",
  apiBase: "https://api.tabby.ai",
};
const HEADERS = {
  Authorization: "Bearer sk_test_tabby-fixture",
  "Content-Type": "application/json",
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
const CAPTURED = { ...PAYMENT, status: "CLOSED", captures: [{ amount: "1499.50" }] };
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
const CAPTURE_BODY = { amount: "1499.50", reference_id: "capture-MA-1001" };

function lookup(order: BnplExpectedOrder | null = ORDER) {
  return vi.fn<(reference: string) => Promise<BnplExpectedOrder | null>>(() =>
    Promise.resolve(order),
  );
}

describe("verifyAndCaptureTabbyPayment: المسار السليم", () => {
  it("AUTHORIZED: يقرأ، يطابق طلبنا، ثم يحصّل بمفتاح منع التكرار، ويتحقق من رد التحصيل", async () => {
    // عُدّل: الجسم صار يحمل reference_id الإلزامي (T-F9)، والنجاح من رد التحصيل لا من res.ok (T-F6)
    const { fetcher, calls } = fakeFetcher(jsonReply(PAYMENT), jsonReply(CAPTURED));
    const find = lookup();
    expect(await verifyAndCaptureTabbyPayment(TABBY, "pay-1", find, fetcher)).toEqual(VERIFIED);
    expect(find).toHaveBeenCalledExactlyOnceWith("MA-1001");
    expect(calls).toEqual([
      {
        url: "https://api.tabby.ai/api/v2/payments/pay-1",
        method: "GET",
        headers: HEADERS,
        body: undefined,
        hasTimeout: true,
      },
      {
        url: "https://api.tabby.ai/api/v2/payments/pay-1/captures",
        method: "POST",
        headers: HEADERS,
        body: CAPTURE_BODY,
        hasTimeout: true,
      },
    ]);
  });

  it("العنوان الإقليمي المضبوط يُستعمل في القراءة والتحصيل", async () => {
    const { fetcher, calls } = fakeFetcher(jsonReply(PAYMENT), jsonReply(CAPTURED));
    const sa: TabbyConfig = { ...TABBY, apiBase: "https://api.tabby.sa" };
    await verifyAndCaptureTabbyPayment(sa, "pay-1", lookup(), fetcher);
    expect(calls.map((call) => call.url)).toEqual([
      "https://api.tabby.sa/api/v2/payments/pay-1",
      "https://api.tabby.sa/api/v2/payments/pay-1/captures",
    ]);
  });

  it("CLOSED محصَّلة كاملةً بلا استرداد: ناجحة بلا تحصيل، والحالة بلا حساسية لحالة الحروف", async () => {
    // عُدّل: CLOSED وحدها لم تعد دليل دفع (T-F5)؛ يلزم مجموع captures = المبلغ
    for (const status of ["CLOSED", "closed"]) {
      const { fetcher, calls } = fakeFetcher(jsonReply({ ...CAPTURED, status }));
      expect(await verifyAndCaptureTabbyPayment(TABBY, "pay-1", lookup(), fetcher)).toEqual(
        VERIFIED,
      );
      expect(calls).toHaveLength(1);
    }
    const lower = fakeFetcher(jsonReply({ ...PAYMENT, status: "authorized" }), jsonReply(CAPTURED));
    expect(await verifyAndCaptureTabbyPayment(TABBY, "pay-1", lookup(), lower.fetcher)).toEqual(
      VERIFIED,
    );
    expect(lower.calls).toHaveLength(2);
  });

  it("CLOSED بتحصيلين مجموعهما المبلغ، ومع طلب مدفوع سلفًا (غير قابل للدفع): ناجحة للإعادة", async () => {
    const split = { ...CAPTURED, captures: [{ amount: "1000.00" }, { amount: "499.50" }] };
    const { fetcher } = fakeFetcher(jsonReply(split));
    const paid = lookup({ ...ORDER, payable: false });
    expect(await verifyAndCaptureTabbyPayment(TABBY, "pay-1", paid, fetcher)).toEqual(VERIFIED);
  });

  it("المعرّف يُرمَّز في المسار، وبلا id في الرد يُستعمل المعرّف المطلوب", async () => {
    const { fetcher, calls } = fakeFetcher(
      jsonReply({ ...PAYMENT, id: undefined }),
      jsonReply({ ...CAPTURED, id: undefined }),
    );
    const result = await verifyAndCaptureTabbyPayment(TABBY, "a/b?c", lookup(), fetcher);
    expect(result).toEqual({ ...VERIFIED, providerPaymentId: "a/b?c" });
    expect(calls.map((call) => call.url)).toEqual([
      "https://api.tabby.ai/api/v2/payments/a%2Fb%3Fc",
      "https://api.tabby.ai/api/v2/payments/a%2Fb%3Fc/captures",
    ]);
  });
});

describe("verifyAndCaptureTabbyPayment: القراءة والحالات بلا مال", () => {
  it.each([401, 404, 500])(
    "خطأ HTTP %i عند القراءة: عابر، بلا بحث عن الطلب ولا تحصيل",
    async (s) => {
      const { fetcher, calls } = fakeFetcher(jsonReply({}, s));
      const find = lookup();
      expect(await verifyAndCaptureTabbyPayment(TABBY, "pay-1", find, fetcher)).toEqual({
        ok: false,
        disposition: "retry",
        reason: `tabby_verify_http_${String(s)}`,
      });
      expect(calls).toHaveLength(1);
      expect(find).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["CREATED", "tabby_status_CREATED"],
    ["rejected", "tabby_status_REJECTED"],
    ["EXPIRED", "tabby_status_EXPIRED"],
    ["", "tabby_status_unknown"],
    [undefined, "tabby_status_unknown"],
  ])("حالة بلا مال %j: مُهملة بلا بحث عن الطلب ولا تحصيل", async (status, reason) => {
    const { fetcher, calls } = fakeFetcher(jsonReply({ ...PAYMENT, status }));
    const find = lookup();
    expect(await verifyAndCaptureTabbyPayment(TABBY, "pay-1", find, fetcher)).toEqual({
      ok: false,
      disposition: "ignore",
      reason,
    });
    expect(calls).toHaveLength(1);
    expect(find).not.toHaveBeenCalled();
  });

  it.each([
    ["captures فارغة", { captures: [] }],
    ["captures غائبة", { captures: undefined, refunds: undefined }],
  ])("CLOSED بلا تحصيل (%s) إلغاء: لا تسوية أبدًا", async (_label, override) => {
    // عُدّل: كانت CLOSED تُعامل دفعًا ناجحًا بلا فحص captures (D-T2)
    const { fetcher, calls } = fakeFetcher(
      jsonReply({ ...PAYMENT, status: "CLOSED", ...override }),
    );
    expect(await verifyAndCaptureTabbyPayment(TABBY, "pay-1", lookup(), fetcher)).toEqual({
      ok: false,
      disposition: "ignore",
      reason: "tabby_closed_without_capture",
    });
    expect(calls).toHaveLength(1);
  });

  it("خطأ شبكة أو جسم ليس JSON عند القراءة: عابر، ولا يُرمى", async () => {
    const failed = { ok: false, disposition: "retry", reason: "tabby_verify_network_error" };
    const read = fakeFetcher(new TypeError("fetch failed"));
    expect(await verifyAndCaptureTabbyPayment(TABBY, "pay-1", lookup(), read.fetcher)).toEqual(
      failed,
    );
    const notJson = fakeFetcher(new Response("<html>", { status: 200 }));
    expect(await verifyAndCaptureTabbyPayment(TABBY, "pay-1", lookup(), notJson.fetcher)).toEqual(
      failed,
    );
    const notObject = fakeFetcher(jsonReply([PAYMENT]));
    expect(
      await verifyAndCaptureTabbyPayment(TABBY, "pay-1", lookup(), notObject.fetcher),
    ).toMatchObject({ disposition: "retry", reason: "tabby_verify_invalid_body" });
  });

  it("عطل البحث عن الطلب (قاعدتنا) يُرمى للمستدعي بلا تحصيل", async () => {
    const { fetcher, calls } = fakeFetcher(jsonReply(PAYMENT));
    const broken = vi.fn(() => Promise.reject(new Error("db down")));
    await expect(verifyAndCaptureTabbyPayment(TABBY, "pay-1", broken, fetcher)).rejects.toThrow(
      "db down",
    );
    expect(calls).toHaveLength(1);
  });
});
