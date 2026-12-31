import { DomainError, err, money, ok } from "@masar/domain";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CheckoutFormState } from "./form-state";

const flag = { enabled: true };
const NOT_FOUND = "NEXT_NOT_FOUND";
const REDIRECT = "NEXT_REDIRECT";
vi.mock("./flag", () => ({
  requireCheckout: () => {
    if (!flag.enabled) {
      throw new Error(NOT_FOUND);
    }
  },
}));
const redirect = vi.fn((path: string) => {
  throw new Error(`${REDIRECT} ${path}`);
});
vi.mock("next/navigation", () => ({ redirect }));
const placeOrder = vi.fn();
const findPlacedOrder = vi.fn<() => Promise<{ publicToken: string } | null>>(() =>
  Promise.resolve(null),
);
vi.mock("./place-order", () => ({ placeOrder, findPlacedOrder }));
const service = { terms: null as object | null };
vi.mock("../services/service-order", () => ({
  getServiceTerms: () => Promise.resolve(service.terms),
}));
const saveCart = vi.fn(() => Promise.resolve());
vi.mock("../cart/cookie", () => ({ saveCart }));
const saveIntent = vi.fn(() => Promise.resolve());
vi.mock("./intent", () => ({ saveIntent }));
/** الوجهة بعد الإنشاء (صفحة المزوّد أو صفحة الطلب) لها اختبارها: `after-order.test.ts`. */
const PROVIDER_PAGE = "https://pay.example/session";
const afterOrderPath = vi.fn(() => Promise.resolve(PROVIDER_PAGE));
vi.mock("./after-order", () => ({ afterOrderPath }));
const limits = { ip: true, mobile: true };
const allowSubmitFromIp = vi.fn(() => limits.ip);
const allowSubmitForMobile = vi.fn(() => limits.mobile);
vi.mock("./throttle", () => ({
  allowSubmitFromIp,
  allowSubmitForMobile,
  requestIp: () => Promise.resolve("203.0.113.7"),
}));

const legal = { live: false, terms: "terms" };
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("../content/site-content", () => ({
  // المنشور وحده: قراءة المعاينة (`getSiteContent`) غير معرَّفة هنا، فاستعمالها يُسقط الاختبار
  getPublishedContent: () => {
    const page = (text: string) => ({
      published: legal.live,
      reviewed: true,
      updatedOn: "2026-09-01",
      intro: { ar: "", en: "" },
      sections: [{ heading: { ar: text, en: text }, body: { ar: text, en: text } }],
    });
    const settings = {
      "legal.terms": page(legal.terms),
      "legal.returns": page("returns"),
      "legal.contract": { ...page("contract"), published: false },
    };
    return Promise.resolve({ settings, lostSettings: [] });
  },
}));

const { submitCheckout } = await import("./actions");
const { initialCheckoutState } = await import("./form-state");

const KEY = "0b6c1a52-8f0e-4c55-9a43-2f8f8d7c1e11";
const TOKEN = "a".repeat(43);

function initial(): CheckoutFormState {
  return { ...initialCheckoutState(money(280_000), "ar", null), idempotencyKey: KEY };
}

function formData(overrides: Record<string, string> = {}): FormData {
  const data = new FormData();
  const fields = {
    name: "محمد",
    mobile: "055 123 4567",
    email: " Buyer@Example.com ",
    coupon: "",
    idempotencyKey: KEY,
    quotedTotalMinor: "280000",
    locale: "en",
    slug: "one-year",
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) {
    data.append(key, value);
  }
  data.append("addon", "demo-addon");
  return data;
}

function rejectWith(error: DomainError): void {
  placeOrder.mockResolvedValueOnce(err(error));
}

afterEach(() => {
  flag.enabled = true;
  limits.ip = true;
  limits.mobile = true;
  legal.live = false;
  legal.terms = "terms";
  placeOrder.mockReset();
  findPlacedOrder.mockClear();
  saveCart.mockClear();
  saveIntent.mockClear();
  afterOrderPath.mockClear();
  redirect.mockClear();
  allowSubmitFromIp.mockClear();
  allowSubmitForMobile.mockClear();
});

describe("submitCheckout", () => {
  it("العلم مغلق ⇒ 404 قبل أي شيء، ولا نداء لإنشاء الطلب", async () => {
    flag.enabled = false;
    await expect(submitCheckout(initial(), formData())).rejects.toThrow(NOT_FOUND);
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it("النجاح ⇒ مشترٍ منظَّف وكوبون منظَّف، ثم بدء الدفع بالطريقة المختارة والتحويل إلى وجهته", async () => {
    const order = { orderId: "order-1", publicToken: TOKEN };
    placeOrder.mockResolvedValueOnce(ok(order));
    await expect(
      submitCheckout(initial(), formData({ coupon: " demo10 ", method: "tabby" })),
    ).rejects.toThrow(`${REDIRECT} ${PROVIDER_PAGE}`);
    expect(afterOrderPath).toHaveBeenCalledWith({ order, locale: "en", method: "tabby" });
    expect(placeOrder).toHaveBeenCalledWith({
      slug: "one-year",
      addonSlugs: ["demo-addon"],
      couponCode: "DEMO10",
      buyer: { name: "محمد", mobile: "+966551234567" },
      customerEmail: "buyer@example.com",
      // الشروط غير منشورة ⇒ لا موافقة تُحفظ
      agreement: null,
      contract: null,
      installments: null,
      locale: "en",
      idempotencyKey: KEY,
      quotedTotalMinor: 280_000,
    });
    // الطلب أُنشئ ⇒ نية المتصفح تُحفظ بمفتاحه وما طُلب، والسلة تُفرَّغ قبل التحويل
    expect(saveIntent).toHaveBeenCalledWith(KEY, {
      slug: "one-year",
      addonSlugs: ["demo-addon"],
      coupon: " demo10 ",
      totalMinor: 280_000,
      locale: "en",
      contractVersion: null,
      payPlan: null,
    });
    expect(saveCart).toHaveBeenCalledWith({ slug: null });
  });

  it("شراء خدمة لا يمسح اشتراكًا ينتظر في السلة", async () => {
    service.terms = {};
    placeOrder.mockResolvedValueOnce(ok({ orderId: "order-1", publicToken: TOKEN }));
    await expect(submitCheckout(initial(), formData())).rejects.toThrow(REDIRECT);
    expect(saveIntent).toHaveBeenCalled();
    expect(saveCart).not.toHaveBeenCalled();
    service.terms = null;
  });

  it("بلا طريقة في النموذج ⇒ البطاقة، وطريقة غريبة ⇒ خطأ عام بلا طلب", async () => {
    placeOrder.mockResolvedValueOnce(ok({ orderId: "order-1", publicToken: TOKEN }));
    await expect(submitCheckout(initial(), formData())).rejects.toThrow(REDIRECT);
    expect(afterOrderPath).toHaveBeenCalledWith(expect.objectContaining({ method: "moyasar" }));
    const state = await submitCheckout(initial(), formData({ method: "paypal" }));
    expect(state.errors).toEqual({ form: "form.invalid" });
    expect(placeOrder).toHaveBeenCalledTimes(1);
  });

  it("رفض الإنشاء ⇒ لا بدء دفع ولا نية محفوظة ولا تفريغ سلة", async () => {
    rejectWith(new DomainError("conflict", "order.too_many_pending"));
    await submitCheckout(initial(), formData());
    expect(afterOrderPath).not.toHaveBeenCalled();
    expect(saveIntent).not.toHaveBeenCalled();
    expect(saveCart).not.toHaveBeenCalled();
  });

  it("بيانات خاطئة ⇒ كل أخطاء الحقول معًا، والقيم محفوظة، والمفتاح نفسه", async () => {
    const state = await submitCheckout(
      initial(),
      formData({ name: " ", mobile: "123", email: "x@" }),
    );
    expect(state.errors).toEqual({
      name: "buyer.name_too_short",
      mobile: "mobile.not_saudi_mobile",
      email: "buyer.email_invalid",
    });
    expect(state.values).toEqual({
      ...{ name: " ", mobile: "123", email: "x@" },
      ...{ agreed: false, method: "moyasar", signature: "", consentedVersion: null },
      planConsentedVersion: null,
    });
    expect(state.idempotencyKey).toBe(KEY);
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it("بلا بريد ⇒ خطأ على حقله بلا طلب", async () => {
    const state = await submitCheckout(initial(), formData({ email: " " }));
    expect(state.errors).toEqual({ email: "buyer.email_required" });
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it("كوبون بصيغة خاطئة ⇒ الخطأ على حقل الكوبون بلا طلب", async () => {
    const state = await submitCheckout(initial(), formData({ coupon: "!!" }));
    expect(state.errors).toEqual({ coupon: "coupon.invalid_format" });
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it("حقل مخفي عُبث به ⇒ خطأ عام على النموذج بلا طلب", async () => {
    const state = await submitCheckout(initial(), formData({ idempotencyKey: "x" }));
    expect(state.errors).toEqual({ form: "form.invalid" });
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it("تغيّر السعر ⇒ الإجمالي الجديد منسَّقًا ومفتاح جديد وتنبيه، بلا خطأ", async () => {
    rejectWith(
      new DomainError("conflict", "cart.price_changed", { cause: { totalMinor: 252_000 } }),
    );
    const state = await submitCheckout(initial(), formData());
    expect(state).toMatchObject({
      errors: {},
      quotedTotalMinor: 252_000,
      total: { amount: "2,520", unit: "⃁", unitName: "Saudi riyals" },
      notice: "price_changed",
    });
    expect(state.idempotencyKey).not.toBe(KEY);
    expect(state.values.name).toBe("محمد");
  });

  it("المفتاح مستعمل ببيانات أخرى ⇒ مفتاح جديد وتنبيه «تغيّرت البيانات»", async () => {
    rejectWith(new DomainError("conflict", "order.idempotency_key_reused"));
    const state = await submitCheckout(initial(), formData());
    expect(state.notice).toBe("data_changed");
    expect(state.errors).toEqual({});
    expect(state.idempotencyKey).not.toBe(KEY);
    expect(state.correctsKey).toBe(KEY);

    rejectWith(new DomainError("conflict", "order.too_many_pending"));
    const { idempotencyKey } = state;
    await submitCheckout(state, formData({ idempotencyKey, correctsKey: KEY }));
    expect(placeOrder).toHaveBeenLastCalledWith(
      expect.objectContaining({ idempotencyKey, correctsKey: KEY }),
    );
  });

  it("الطلب مدفوع أو يُدفع الآن وعاد نموذجه بتوقيع آخر ⇒ صفحته بتنبيهها، بلا دفع ولا كوكي ولا مسح سلة", async () => {
    placeOrder.mockResolvedValueOnce(
      ok({ orderId: "order-1", publicToken: TOKEN, firstSignatureKept: true }),
    );
    await expect(submitCheckout(initial(), formData())).rejects.toThrow(
      `${REDIRECT} /en/checkout/orders/${TOKEN}?signed=1`,
    );
    expect(afterOrderPath).not.toHaveBeenCalled();
    expect(saveIntent).not.toHaveBeenCalled();
    expect(saveCart).not.toHaveBeenCalled();
  });

  it("كل سبب رفض آخر يذهب إلى حقله، والمفتاح يبقى", async () => {
    const cases: [DomainError, CheckoutFormState["errors"]][] = [
      [
        new DomainError("validation", "promotion.exhausted", { field: "coupon" }),
        { coupon: "promotion.exhausted" },
      ],
      [
        new DomainError("validation", "promotion.customer_limit_reached", { field: "coupon" }),
        { coupon: "promotion.customer_limit_reached" },
      ],
      [new DomainError("conflict", "order.too_many_pending"), { form: "order.too_many_pending" }],
      [
        new DomainError("not_found", "cart.product_unavailable"),
        { form: "cart.product_unavailable" },
      ],
      [
        new DomainError("conflict", "policy.undecided.order_payment_window"),
        { form: "policy.undecided.order_payment_window" },
      ],
    ];
    for (const [error, errors] of cases) {
      rejectWith(error);
      const state = await submitCheckout(initial(), formData());
      expect(state.errors, error.reason).toEqual(errors);
      expect(state.idempotencyKey).toBe(KEY);
      expect(state.notice).toBeNull();
    }
  });

  it("أسباب وجود الرمز (غير موجود، غير مفعّل، لم يبدأ) تُطوى في نص الكوبون العام", async () => {
    for (const reason of ["coupon.unknown", "promotion.inactive", "promotion.not_started"]) {
      rejectWith(new DomainError("validation", reason, { field: "coupon" }));
      const state = await submitCheckout(initial(), formData({ coupon: "SECRET1" }));
      expect(state.errors, reason).toEqual({ coupon: "coupon.rejected" });
    }
  });
});

describe("submitCheckout: حدود المحاولات", () => {
  it("تجاوز حد العنوان ⇒ خطأ على النموذج قبل قراءته، بلا طلب ولا فحص جوال", async () => {
    limits.ip = false;
    const state = await submitCheckout(initial(), formData());
    expect(state.errors).toEqual({ form: "checkout.throttled" });
    expect(state.values.name).toBe("محمد");
    expect(allowSubmitFromIp).toHaveBeenCalledWith("203.0.113.7");
    expect(allowSubmitForMobile).not.toHaveBeenCalled();
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it("تجاوز حد الجوال ⇒ الجوال بصيغته الموحّدة هو المفتاح، بلا طلب", async () => {
    limits.mobile = false;
    const state = await submitCheckout(initial(), formData());
    expect(state.errors).toEqual({ form: "checkout.throttled" });
    expect(state.idempotencyKey).toBe(KEY);
    expect(allowSubmitForMobile).toHaveBeenCalledWith("+966551234567");
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it("جوال غير صالح لا يستهلك حد الجوال", async () => {
    await submitCheckout(initial(), formData({ mobile: "123" }));
    expect(allowSubmitFromIp).toHaveBeenCalledTimes(1);
    expect(allowSubmitForMobile).not.toHaveBeenCalled();
  });
});
