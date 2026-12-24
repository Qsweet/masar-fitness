import { describe, expect, it } from "vitest";
import type { TamaraConfig } from "./config";
import { fakeFetcher, jsonReply, type FakeReply } from "./test-support";
import { authoriseTamaraOrder } from "./verify";

/**
 * نُقلت من verify.test.ts مع الدالة، وأعيدت كتابتها حين صار الحكم من ردود تمارا نفسها:
 * `GET /orders/{order_id}` (الربط بمرجعنا) ثم `POST .../authorise`. مُحضِر وهمي بلا شبكة.
 */
const TAMARA: TamaraConfig = {
  apiToken: "tamara-api-token-fixture",
  notificationToken: "tamara-notification-fixture",
  sandbox: true,
};
const AMOUNT = { amount: 1499.5, currency: "SAR" };
const ORDER = {
  order_id: "tamara-order-1",
  order_reference_id: "MA-1001",
  status: "approved",
  total_amount: AMOUNT,
};
const REPLY = { order_id: "tamara-order-1", status: "authorised", authorized_amount: AMOUNT };
const AUTHORISED = {
  ok: true,
  providerPaymentId: "tamara-order-1",
  orderReference: "MA-1001",
  amountMinor: 149_950,
  currency: "SAR",
};
const HEADERS = {
  Authorization: "Bearer tamara-api-token-fixture",
  "Content-Type": "application/json",
};

async function run(...replies: FakeReply[]) {
  const { fetcher, calls } = fakeFetcher(...replies);
  const result = await authoriseTamaraOrder(TAMARA, "tamara-order-1", "MA-1001", 149_950, fetcher);
  return { result, methods: calls.map((call) => call.method), calls };
}

describe("authoriseTamaraOrder: الربط من تمارا قبل التفويض", () => {
  it("approved مطابق: GET ثم POST بلا جسم، والتسوية بعد مطابقة authorized_amount", async () => {
    const { fetcher, calls } = fakeFetcher(
      jsonReply({ ...ORDER, order_id: "o/1" }),
      jsonReply({ ...REPLY, order_id: "o/1" }),
    );
    const result = await authoriseTamaraOrder(TAMARA, "o/1", "MA-1001", 149_950, fetcher);
    expect(result).toEqual({ ...AUTHORISED, providerPaymentId: "o/1" });
    expect(calls).toEqual([
      {
        url: "https://api-sandbox.tamara.co/orders/o%2F1",
        method: "GET",
        headers: HEADERS,
        body: undefined,
        hasTimeout: true,
      },
      {
        url: "https://api-sandbox.tamara.co/orders/o%2F1/authorise",
        method: "POST",
        headers: HEADERS,
        body: undefined,
        hasTimeout: true,
      },
    ]);
  });

  it("الإنتاج على api.tamara.co، وfully_captured في رد التفويض مقبولة بلا حساسية للحروف", async () => {
    const { fetcher, calls } = fakeFetcher(
      jsonReply(ORDER),
      jsonReply({ status: "FULLY_CAPTURED", authorized_amount: AMOUNT }),
    );
    const live = { ...TAMARA, sandbox: false };
    expect(await authoriseTamaraOrder(live, "tamara-order-1", "MA-1001", 149_950, fetcher)).toEqual(
      AUTHORISED,
    );
    expect(calls.map((call) => call.url)).toEqual([
      "https://api.tamara.co/orders/tamara-order-1",
      "https://api.tamara.co/orders/tamara-order-1/authorise",
    ]);
  });

  it.each([
    [
      "مرجع طلب آخر",
      { order_reference_id: "MA-9999" },
      "tamara_reference_mismatch",
      "unknown_reference",
    ],
    [
      "بلا مرجع",
      { order_reference_id: undefined },
      "tamara_reference_mismatch",
      "unknown_reference",
    ],
    ["order_id آخر", { order_id: "other" }, "tamara_order_id_mismatch", "unknown_reference"],
    [
      "مبلغ أقل",
      { total_amount: { amount: 1, currency: "SAR" } },
      "tamara_amount_mismatch",
      "amount_mismatch",
    ],
    [
      "مبلغ أكثر",
      { total_amount: { amount: 1499.51, currency: "SAR" } },
      "tamara_amount_mismatch",
      "amount_mismatch",
    ],
    [
      "عملة أخرى",
      { total_amount: { amount: 1499.5, currency: "AED" } },
      "tamara_currency_mismatch",
      "currency_mismatch",
    ],
    [
      "بلا total_amount",
      { total_amount: undefined },
      "tamara_amount_unverified",
      "amount_mismatch",
    ],
    [
      "مبلغ بأكثر من خانتين",
      { total_amount: { amount: 1499.505, currency: "SAR" } },
      "tamara_amount_unverified",
      "amount_mismatch",
    ],
  ])("طلب تمارا لا يطابق طلبنا (%s): حادثة بلا تفويض", async (_l, override, reason, incident) => {
    for (const status of ["approved", "authorised"]) {
      const { result, methods } = await run(jsonReply({ ...ORDER, status, ...override }));
      expect(result).toEqual({ ok: false, disposition: "incident", reason, incident });
      expect(methods).toEqual(["GET"]);
    }
  });

  it.each(["authorised", "fully_captured", "AUTHORISED"])(
    "مفوَّض سلفًا عند تمارا (%s) ومطابق: تسوية بلا نداء authorise",
    async (status) => {
      const { result, methods } = await run(jsonReply({ ...ORDER, status }));
      expect(result).toEqual(AUTHORISED);
      expect(methods).toEqual(["GET"]);
    },
  );

  it.each([
    ["new", "retry", undefined],
    ["canceled", "incident", "provider_reversed"],
    ["declined", "incident", "provider_reversed"],
    ["expired", "incident", "provider_reversed"],
    ["fully_refunded", "incident", "provider_reversed"],
    ["partially_refunded", "incident", "provider_reversed"],
    ["partially_captured", "incident", "capture_blocked"],
    ["updated", "incident", "capture_blocked"],
    ["", "incident", "capture_blocked"],
  ])("حالة %j عند تمارا: %s بلا تفويض", async (status, disposition, incident) => {
    const { result, methods } = await run(jsonReply({ ...ORDER, status }));
    expect(result).toEqual({
      ok: false,
      disposition,
      reason: `tamara_status_${status || "unknown"}`,
      ...(incident === undefined ? {} : { incident }),
    });
    expect(methods).toEqual(["GET"]);
  });

  it.each([
    ["401", jsonReply({}, 401), "tamara_order_http_401"],
    ["404", jsonReply({}, 404), "tamara_order_http_404"],
    ["500", jsonReply({}, 500), "tamara_order_http_500"],
    ["خطأ شبكة", new TypeError("fetch failed"), "tamara_order_network_error"],
    ["جسم ليس JSON", new Response("oops", { status: 200 }), "tamara_order_network_error"],
    ["جسم ليس كائنًا", jsonReply([]), "tamara_order_invalid_body"],
  ])("تعذّر قراءة الطلب (%s): عابر بلا تفويض، ولا يُرمى", async (_label, reply, reason) => {
    const { result, methods } = await run(reply);
    expect(result).toEqual({ ok: false, disposition: "retry", reason });
    expect(methods).toEqual(["GET"]);
  });
});

describe("authoriseTamaraOrder: رد التفويض", () => {
  it.each([
    ["مبلغ أقل", { amount: 1, currency: "SAR" }, "tamara_amount_mismatch", "amount_mismatch"],
    [
      "عملة أخرى",
      { amount: 1499.5, currency: "AED" },
      "tamara_currency_mismatch",
      "currency_mismatch",
    ],
    ["بلا عملة", { amount: 1499.5 }, "tamara_currency_mismatch", "currency_mismatch"],
  ])("authorized_amount مقروء ولا يطابق (%s): حادثة", async (_l, amount, reason, incident) => {
    const { result } = await run(
      jsonReply(ORDER),
      jsonReply({ ...REPLY, authorized_amount: amount }),
    );
    expect(result).toEqual({ ok: false, disposition: "incident", reason, incident });
  });

  it("order_id في رد التفويض غير المطلوب: حادثة", async () => {
    const { result } = await run(jsonReply(ORDER), jsonReply({ ...REPLY, order_id: "other" }));
    expect(result).toMatchObject({ disposition: "incident", reason: "tamara_order_id_mismatch" });
  });

  it("المبلغ نصًّا عشريًّا في رد التفويض يُقبل بالتحليل الصارم نفسه", async () => {
    const amount = { amount: "1499.50", currency: "SAR" };
    const { result } = await run(
      jsonReply(ORDER),
      jsonReply({ ...REPLY, authorized_amount: amount }),
    );
    expect(result).toEqual(AUTHORISED);
  });

  it.each([
    ["409 تعارض حالة", () => jsonReply({}, 409)],
    ["400 بعد تفويض آلي سبقنا", () => jsonReply({}, 400)],
    ["422 بعد تفويض آلي سبقنا", () => jsonReply({}, 422)],
    ["200 بلا authorized_amount", () => jsonReply({ ...REPLY, authorized_amount: undefined })],
    ["200 بمبلغ لا يُقرأ", () => jsonReply({ ...REPLY, authorized_amount: { amount: "abc" } })],
  ])("%s: تُعاد قراءة الطلب، ومفوَّض مطابق ⇒ تسوية", async (_label, reply) => {
    for (const status of ["authorised", "fully_captured"]) {
      const after = jsonReply({ ...ORDER, status });
      const { result, methods } = await run(jsonReply(ORDER), reply(), after);
      expect(result).toEqual(AUTHORISED);
      expect(methods).toEqual(["GET", "POST", "GET"]);
    }
  });

  it.each([
    ["ما زال approved", jsonReply(ORDER), "retry", "tamara_status_approved"],
    ["صار new", jsonReply({ ...ORDER, status: "new" }), "retry", "tamara_status_new"],
    ["انتهى", jsonReply({ ...ORDER, status: "expired" }), "incident", "tamara_status_expired"],
    ["أُلغي", jsonReply({ ...ORDER, status: "canceled" }), "incident", "tamara_status_canceled"],
    [
      "مرجع آخر",
      jsonReply({ ...ORDER, status: "authorised", order_reference_id: "X" }),
      "incident",
      "tamara_reference_mismatch",
    ],
    ["تعذّرت القراءة", new TypeError("fetch failed"), "retry", "tamara_order_network_error"],
  ])("بعد 409 والقراءة: %s ⇒ %s", async (_label, after, disposition, reason) => {
    const { result } = await run(jsonReply(ORDER), jsonReply({}, 409), after);
    expect(result).toMatchObject({ ok: false, disposition, reason });
  });

  it.each([400, 401, 403, 404, 422])(
    "رفض التفويض %i والطلب ما زال approved: حادثة",
    async (status) => {
      const { result, methods } = await run(
        jsonReply(ORDER),
        jsonReply({}, status),
        jsonReply(ORDER),
      );
      expect(result).toEqual({
        ok: false,
        disposition: "incident",
        reason: `tamara_authorise_http_${String(status)}`,
        incident: "capture_blocked",
      });
      expect(methods).toEqual(["GET", "POST", "GET"]);
    },
  );

  it("رفض التفويض ثم تعذّرت القراءة: إعادة لا حادثة، فالحالة الفعلية مجهولة", async () => {
    const { result } = await run(jsonReply(ORDER), jsonReply({}, 400), jsonReply({}, 500));
    expect(result).toEqual({
      ...{ ok: false, disposition: "retry", reason: "tamara_order_http_500" },
    });
  });

  it.each([
    ["500", jsonReply({}, 500), "tamara_authorise_http_500"],
    ["503", jsonReply({}, 503), "tamara_authorise_http_503"],
    ["خطأ شبكة", new TypeError("fetch failed"), "tamara_authorise_network_error"],
    ["جسم ليس JSON", new Response("oops", { status: 200 }), "tamara_authorise_network_error"],
    ["جسم ليس كائنًا", jsonReply([]), "tamara_authorise_invalid_body"],
    ["حالة new في رد 200", jsonReply({ ...REPLY, status: "new" }), "tamara_status_new"],
    ["بلا حالة في رد 200", jsonReply({ authorized_amount: AMOUNT }), "tamara_status_unknown"],
  ])("فشل تفويض عابر (%s): إعادة، ولا يُرمى", async (_label, reply, reason) => {
    const { result } = await run(jsonReply(ORDER), reply);
    expect(result).toEqual({ ok: false, disposition: "retry", reason });
  });
});
