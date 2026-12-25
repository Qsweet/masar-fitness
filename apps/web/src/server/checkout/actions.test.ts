import { DomainError, err, money, ok } from "@masar/domain";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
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
vi.mock("./place-order", () => ({ placeOrder }));
const saveCart = vi.fn(() => Promise.resolve());
vi.mock("../cart/cookie", () => ({ saveCart }));
const limits = { ip: true, mobile: true };
const allowSubmitFromIp = vi.fn(() => limits.ip);
const allowSubmitForMobile = vi.fn(() => limits.mobile);
vi.mock("./throttle", () => ({
  allowSubmitFromIp,
  allowSubmitForMobile,
  requestIp: () => Promise.resolve("203.0.113.7"),
}));

const legal = { live: false, terms: "terms" };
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
    const settings = { "legal.terms": page(legal.terms), "legal.returns": page("returns") };
    return Promise.resolve({ settings });
  },
}));

const { submitCheckout } = await import("./actions");
const { initialCheckoutState } = await import("./form-state");
const { currentAgreement } = await import("./agreement");

const KEY = "0b6c1a52-8f0e-4c55-9a43-2f8f8d7c1e11";
const TOKEN = "a".repeat(43);
const SHA256_HEX = /^[0-9a-f]{64}$/;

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

/** حقول الموافقة كما يرسمها النموذج الآن: العلامة ونسختا المنشور. */
async function agreed(): Promise<Record<string, string>> {
  const terms = await currentAgreement("en");
  if (terms === null) {
    throw new Error("الشروط غير منشورة في هذا الاختبار");
  }
  return { agreement: "yes", ...terms.versions };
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
  saveCart.mockClear();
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

  it("النجاح ⇒ مشترٍ منظَّف وكوبون منظَّف، ثم تحويل إلى صفحة الطلب بلغة النموذج", async () => {
    placeOrder.mockResolvedValueOnce(ok({ publicToken: TOKEN }));
    await expect(submitCheckout(initial(), formData({ coupon: " demo10 " }))).rejects.toThrow(
      `${REDIRECT} /en/checkout/orders/${TOKEN}`,
    );
    expect(placeOrder).toHaveBeenCalledWith({
      slug: "one-year",
      addonSlugs: ["demo-addon"],
      couponCode: "DEMO10",
      buyer: { name: "محمد", mobile: "+966551234567" },
      customerEmail: "buyer@example.com",
      // الشروط غير منشورة ⇒ لا موافقة تُحفظ
      agreement: null,
      locale: "en",
      idempotencyKey: KEY,
      quotedTotalMinor: 280_000,
    });
    // الطلب أُنشئ ⇒ السلة تُفرَّغ قبل التحويل
    expect(saveCart).toHaveBeenCalledWith({ slug: null });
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
    expect(state.values).toEqual({ name: " ", mobile: "123", email: "x@", agreed: false });
    expect(state.idempotencyKey).toBe(KEY);
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it("بلا بريد ⇒ خطأ على حقله بلا طلب", async () => {
    const state = await submitCheckout(initial(), formData({ email: " " }));
    expect(state.errors).toEqual({ email: "buyer.email_required" });
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it("الشروط منشورة وبلا موافقة ⇒ خطأ على المربع مع بقية الأخطاء وبلا طلب", async () => {
    legal.live = true;
    const state = await submitCheckout(initial(), formData({ email: " " }));
    expect(state.errors).toEqual({
      email: "buyer.email_required",
      agreement: "checkout.agreement_required",
    });
    // فُتح النموذج قبل النشر (بلا مربع): الروابط تعود مع الخطأ فيظهر المربع بلا تحديث الصفحة
    expect(state.agreement?.links).toMatchObject({ terms: "/en/terms", returns: "/en/returns" });
    expect(state.agreement?.versions.termsVersion).toMatch(SHA256_HEX);
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it("خطأ آخر لا يضيّع علامة الموافقة", async () => {
    legal.live = true;
    const state = await submitCheckout(initial(), formData({ email: "x@", ...(await agreed()) }));
    expect(state.errors).toEqual({ email: "buyer.email_invalid" });
    expect(state.values.agreed).toBe(true);
  });

  it("الشروط منشورة ومعها الموافقة ⇒ يُنشأ الطلب بنسختي النصين المنشورين", async () => {
    legal.live = true;
    placeOrder.mockResolvedValueOnce(ok({ publicToken: TOKEN }));
    const fields = await agreed();
    await expect(submitCheckout(initial(), formData(fields))).rejects.toThrow(REDIRECT);
    expect(placeOrder).toHaveBeenCalledOnce();
    const sent = z
      .object({ agreement: z.object({ termsVersion: z.string(), returnsVersion: z.string() }) })
      .parse(placeOrder.mock.calls[0]?.[0]);
    expect(sent.agreement.termsVersion).toMatch(SHA256_HEX);
    expect(sent.agreement.returnsVersion).toMatch(SHA256_HEX);
    expect(sent.agreement.termsVersion).not.toBe(sent.agreement.returnsVersion);
    expect(sent.agreement).toEqual({
      termsVersion: fields.termsVersion,
      returnsVersion: fields.returnsVersion,
    });
  });

  it("نُشر نص آخر بين العرض والإرسال ⇒ لا طلب، والمربع يعود بلا علامة وبنسخة النص الجديد", async () => {
    legal.live = true;
    const seen = await agreed();
    legal.terms = "terms after republish";
    const state = await submitCheckout(initial(), formData(seen));
    expect(state.errors).toEqual({ agreement: "checkout.agreement_required" });
    expect(state.values.agreed).toBe(false);
    expect(state.agreement?.versions.termsVersion).not.toBe(seen.termsVersion);
    expect(state.agreement?.versions.returnsVersion).toBe(seen.returnsVersion);
    expect(placeOrder).not.toHaveBeenCalled();
    // الموافقة من جديد على ما عُرض الآن تُنشئ الطلب بنسخته
    placeOrder.mockResolvedValueOnce(ok({ publicToken: TOKEN }));
    const again = await agreed();
    await expect(submitCheckout(state, formData(again))).rejects.toThrow(REDIRECT);
    expect(placeOrder).toHaveBeenCalledWith(
      expect.objectContaining({ agreement: state.agreement?.versions }),
    );
  });

  it.each([
    ["بلا حقلي النسخة (نموذج فُتح قبل النشر)", {}],
    ["بنسخة مختلقة", { termsVersion: "f".repeat(64), returnsVersion: "f".repeat(64) }],
  ])("علامة موافقة %s ⇒ لا طلب", async (_name, versions) => {
    legal.live = true;
    const state = await submitCheckout(initial(), formData({ agreement: "yes", ...versions }));
    expect(state.errors).toEqual({ agreement: "checkout.agreement_required" });
    expect(state.values.agreed).toBe(false);
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it("علامة موافقة والشروط غير منشورة ⇒ طلب بلا موافقة مسجلة", async () => {
    placeOrder.mockResolvedValueOnce(ok({ publicToken: TOKEN }));
    await expect(submitCheckout(initial(), formData({ agreement: "yes" }))).rejects.toThrow(
      REDIRECT,
    );
    expect(placeOrder).toHaveBeenCalledWith(expect.objectContaining({ agreement: null }));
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
      total: { amount: "2,520", unit: "SAR" },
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
