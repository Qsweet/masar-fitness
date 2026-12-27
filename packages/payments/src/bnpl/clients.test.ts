import { describe, expect, it } from "vitest";
import { createTabbyCheckout, createTamaraCheckout, type BnplCheckoutRequest } from "./clients";
import type { TabbyConfig, TamaraConfig } from "./config";
import { fakeFetcher, jsonReply } from "./test-support";

/**
 * اختبارات توصيف (characterization) كُتبت قبل تقسيم الدوال: تثبّت الطلب المرسل حرفيًا والنتيجة لكل
 * رد، بمُحضِر وهمي بلا شبكة. لا تُثبت صحة الواجهة عند المزوّد (يلزمها تحقق Sandbox).
 */
const TABBY: TabbyConfig = {
  secretKey: "sk_test_tabby-fixture",
  merchantCode: "MASAR_SA",
  apiBase: "https://api.tabby.ai",
};
const TAMARA: TamaraConfig = {
  apiToken: "tamara-api-token-fixture",
  notificationToken: "tamara-notification-fixture",
  sandbox: true,
};
const REQUEST: BnplCheckoutRequest = {
  orderReference: "MA-1001",
  amountMinor: 149_950,
  paidHistory: { count: 0, firstPaidAt: null, lastPaidAt: null },
  currency: "SAR",
  locale: "ar",
  buyerName: "سارة",
  buyerPhoneE164: "+966500000001",
  buyerEmail: "buyer@example.com",
  registeredSince: new Date("2026-11-01T09:30:00.000Z"),
  isMobile: true,
  itemTitle: "اشتراك 12 شهرًا",
  successUrl: "https://site.example/ok",
  cancelUrl: "https://site.example/cancel",
  failureUrl: "https://site.example/fail",
  webhookUrl: "https://site.example/api/payments/webhooks/tamara",
};
const TABBY_OK = {
  id: "tabby-session-1",
  configuration: {
    available_products: { installments: [{ web_url: "https://checkout.tabby.example/s1" }] },
  },
};

describe("createTabbyCheckout", () => {
  it("نجاح: طلب POST واحد بالمبلغ نصًّا بالريال، ويرجع معرّف الجلسة ورابط التقسيط الأول", async () => {
    const { fetcher, calls } = fakeFetcher(jsonReply(TABBY_OK));
    expect(await createTabbyCheckout(TABBY, REQUEST, fetcher)).toEqual({
      ok: true,
      sessionId: "tabby-session-1",
      checkoutUrl: "https://checkout.tabby.example/s1",
    });
    expect(calls).toEqual([
      {
        url: "https://api.tabby.ai/api/v2/checkout",
        method: "POST",
        headers: {
          Authorization: "Bearer sk_test_tabby-fixture",
          "Content-Type": "application/json",
        },
        hasTimeout: true,
        body: {
          payment: {
            amount: "1499.50",
            currency: "SAR",
            description: "اشتراك 12 شهرًا",
            buyer: { name: "سارة", phone: "+966500000001", email: "buyer@example.com" },
            buyer_history: { registered_since: "2026-11-01T09:30:00.000Z", loyalty_level: 0 },
            order: {
              reference_id: "MA-1001",
              items: [
                {
                  title: "اشتراك 12 شهرًا",
                  quantity: 1,
                  unit_price: "1499.50",
                  category: "Fitness & Coaching",
                },
              ],
            },
          },
          lang: "ar",
          merchant_code: "MASAR_SA",
          merchant_urls: {
            success: "https://site.example/ok",
            cancel: "https://site.example/cancel",
            failure: "https://site.example/fail",
          },
        },
      },
    ]);
  });

  it("عنوان الاستلام يُرسل حين يوجد، ولا يُخترع حين يغيب (القرار 197)", async () => {
    const { fetcher, calls } = fakeFetcher(jsonReply(TABBY_OK));
    const serviceAddress = { city: "بريدة", address: "طريق الاختبار", zip: "52581" };
    await createTabbyCheckout(TABBY, { ...REQUEST, serviceAddress }, fetcher);
    await createTabbyCheckout(TABBY, REQUEST, fetcher);
    expect(calls[0]?.body).toMatchObject({ payment: { shipping_address: serviceAddress } });
    expect(JSON.stringify(calls[1]?.body)).not.toContain("shipping_address");
  });

  it("العنوان الإقليمي المضبوط (api.tabby.sa) يُستعمل لإنشاء الجلسة", async () => {
    const { fetcher, calls } = fakeFetcher(jsonReply(TABBY_OK));
    await createTabbyCheckout({ ...TABBY, apiBase: "https://api.tabby.sa" }, REQUEST, fetcher);
    expect(calls[0]?.url).toBe("https://api.tabby.sa/api/v2/checkout");
  });

  it.each([undefined, ""])("بلا بريد (%j) لا يُرسل حقل email", async (buyerEmail) => {
    const { fetcher, calls } = fakeFetcher(jsonReply(TABBY_OK));
    await createTabbyCheckout(TABBY, { ...REQUEST, buyerEmail, locale: "en" }, fetcher);
    expect(calls[0]?.body).toMatchObject({
      lang: "en",
      payment: { buyer: { name: "سارة", phone: "+966500000001" } },
    });
    expect(JSON.stringify(calls[0]?.body)).not.toContain("email");
  });

  it.each([400, 401, 500])("خطأ HTTP %i يرجع السبب بالحالة ولا يقرأ الجسم", async (status) => {
    const { fetcher } = fakeFetcher(jsonReply({ error: "x" }, status));
    expect(await createTabbyCheckout(TABBY, REQUEST, fetcher)).toEqual({
      ok: false,
      reason: `tabby_http_${String(status)}`,
    });
  });

  it.each([
    [{}],
    [{ id: "s" }],
    [{ id: "s", configuration: { available_products: { installments: [] } } }],
    [{ id: "s", configuration: { available_products: { installments: [{ web_url: "" }] } } }],
    [{ ...TABBY_OK, id: "" }],
    [{ configuration: TABBY_OK.configuration }],
  ])("رد 200 بلا معرّف أو بلا رابط تقسيط: غير متاح %j", async (body) => {
    const { fetcher } = fakeFetcher(jsonReply(body));
    expect(await createTabbyCheckout(TABBY, REQUEST, fetcher)).toEqual({
      ok: false,
      reason: "tabby_unavailable",
    });
  });

  it("خطأ شبكة أو جسم ليس JSON: خطأ شبكة، ولا يُرمى", async () => {
    const network = fakeFetcher(new TypeError("fetch failed"));
    expect(await createTabbyCheckout(TABBY, REQUEST, network.fetcher)).toEqual({
      ok: false,
      reason: "tabby_network_error",
    });
    const notJson = fakeFetcher(new Response("<html>", { status: 200 }));
    expect(await createTabbyCheckout(TABBY, REQUEST, notJson.fetcher)).toEqual({
      ok: false,
      reason: "tabby_network_error",
    });
  });
});

describe("createTamaraCheckout", () => {
  const OK = { order_id: "tamara-order-1", checkout_url: "https://checkout.tamara.example/o1" };

  it("نجاح على البيئة التجريبية: المبلغ رقمًا بالريال و4 دفعات ورابط الإشعار", async () => {
    const { fetcher, calls } = fakeFetcher(jsonReply(OK));
    expect(await createTamaraCheckout(TAMARA, REQUEST, fetcher)).toEqual({
      ok: true,
      sessionId: "tamara-order-1",
      checkoutUrl: "https://checkout.tamara.example/o1",
    });
    expect(calls).toEqual([
      {
        url: "https://api-sandbox.tamara.co/checkout",
        method: "POST",
        headers: {
          Authorization: "Bearer tamara-api-token-fixture",
          "Content-Type": "application/json",
        },
        hasTimeout: true,
        body: {
          order_reference_id: "MA-1001",
          total_amount: { amount: 1499.5, currency: "SAR" },
          shipping_amount: { amount: 0, currency: "SAR" },
          tax_amount: { amount: 0, currency: "SAR" },
          risk_assessment: {
            is_premium_customer: false,
            account_creation_date: "01-11-2026",
            total_order_count: 0,
            date_first_paid: null,
            date_last_paid: null,
          },
          description: "اشتراك 12 شهرًا",
          country_code: "SA",
          payment_type: "PAY_BY_INSTALMENTS",
          instalments: 4,
          platform: "web",
          is_mobile: true,
          locale: "ar_SA",
          consumer: {
            first_name: "سارة",
            last_name: ".",
            phone_number: "+966500000001",
            email: "buyer@example.com",
          },
          items: [
            {
              reference_id: "MA-1001",
              type: "Digital",
              name: "اشتراك 12 شهرًا",
              sku: "MA-1001",
              quantity: 1,
              total_amount: { amount: 1499.5, currency: "SAR" },
            },
          ],
          merchant_url: {
            success: "https://site.example/ok",
            cancel: "https://site.example/cancel",
            failure: "https://site.example/fail",
            notification: "https://site.example/api/payments/webhooks/tamara",
          },
        },
      },
    ]);
  });

  it("الإنتاج على api.tamara.co، والإنجليزية en_US، وبلا بريد لا يُرسل email", async () => {
    const { fetcher, calls } = fakeFetcher(jsonReply(OK));
    const request = { ...REQUEST, locale: "en" as const, buyerEmail: undefined };
    await createTamaraCheckout({ ...TAMARA, sandbox: false }, request, fetcher);
    expect(calls[0]?.url).toBe("https://api.tamara.co/checkout");
    expect(calls[0]?.body).toMatchObject({ locale: "en_US" });
    expect(JSON.stringify(calls[0]?.body)).not.toContain("email");
  });

  it("جهاز غير معروف لا يُرسل is_mobile، والحاسب false", async () => {
    const { fetcher, calls } = fakeFetcher(jsonReply(OK), jsonReply(OK));
    await createTamaraCheckout(TAMARA, { ...REQUEST, isMobile: undefined }, fetcher);
    await createTamaraCheckout(TAMARA, { ...REQUEST, isMobile: false }, fetcher);
    expect(calls[0]?.body).not.toHaveProperty("is_mobile");
    expect(calls[1]?.body).toHaveProperty("is_mobile", false);
  });

  it("بريد فوق حد تمارا (128) لا يُرسل ولا يُقص، والحد نفسه يُرسل", async () => {
    const { fetcher, calls } = fakeFetcher(jsonReply(OK), jsonReply(OK));
    const atLimit = `${"a".repeat(116)}@example.com`;
    await createTamaraCheckout(TAMARA, { ...REQUEST, buyerEmail: atLimit }, fetcher);
    await createTamaraCheckout(TAMARA, { ...REQUEST, buyerEmail: `a${atLimit}` }, fetcher);
    expect(calls[0]?.body).toHaveProperty("consumer.email", atLimit);
    expect(calls[1]?.body).not.toHaveProperty("consumer.email");
  });

  it.each([400, 401, 503])("خطأ HTTP %i يرجع السبب بالحالة", async (status) => {
    const { fetcher } = fakeFetcher(jsonReply({}, status));
    expect(await createTamaraCheckout(TAMARA, REQUEST, fetcher)).toEqual({
      ok: false,
      reason: `tamara_http_${String(status)}`,
    });
  });

  it.each([
    [{}],
    [{ order_id: "o" }],
    [{ checkout_url: "https://x.example" }],
    [{ ...OK, order_id: "" }],
  ])("رد 200 بلا معرّف طلب أو بلا رابط: غير متاح %j", async (body) => {
    const { fetcher } = fakeFetcher(jsonReply(body));
    expect(await createTamaraCheckout(TAMARA, REQUEST, fetcher)).toEqual({
      ok: false,
      reason: "tamara_unavailable",
    });
  });

  it("خطأ شبكة أو جسم ليس JSON: خطأ شبكة، ولا يُرمى", async () => {
    const network = fakeFetcher(new TypeError("fetch failed"));
    expect(await createTamaraCheckout(TAMARA, REQUEST, network.fetcher)).toEqual({
      ok: false,
      reason: "tamara_network_error",
    });
    const notJson = fakeFetcher(new Response("oops", { status: 200 }));
    expect(await createTamaraCheckout(TAMARA, REQUEST, notJson.fetcher)).toEqual({
      ok: false,
      reason: "tamara_network_error",
    });
  });
});
