import { money, ok } from "@masar/domain";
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
const findPlacedOrder = vi.fn<() => Promise<{ publicToken: string } | null>>(() =>
  Promise.resolve(null),
);
vi.mock("./place-order", () => ({ placeOrder, findPlacedOrder }));
const saveCart = vi.fn(() => Promise.resolve());
vi.mock("../cart/cookie", () => ({ saveCart }));
vi.mock("./intent", () => ({ saveIntent: () => Promise.resolve() }));
// الوجهة بعد الإنشاء لها اختبارها (`after-order.test.ts`)؛ هنا صفحة الطلب كما بلا مزوّد دفع
const afterOrderPath = vi.fn(
  ({ order, locale }: { order: { publicToken: string }; locale: string }) =>
    Promise.resolve(`/${locale}/checkout/orders/${order.publicToken}`),
);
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
const contract = { live: false, text: "عقد" };
const refresh = vi.fn();
vi.mock("next/cache", () => ({ refresh }));
vi.mock("../services/service-order", () => ({ getServiceTerms: () => Promise.resolve(null) }));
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
      "legal.contract": { ...page(contract.text), published: contract.live },
    };
    return Promise.resolve({ settings, lostSettings: [] });
  },
}));

const { submitCheckout } = await import("./actions");
const { initialCheckoutState } = await import("./form-state");
const { currentAgreement } = await import("./agreement");
const { currentContract } = await import("../contract/current");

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

afterEach(() => {
  flag.enabled = true;
  limits.ip = true;
  limits.mobile = true;
  legal.live = false;
  legal.terms = "terms";
  contract.live = false;
  contract.text = "عقد";
  refresh.mockClear();
  placeOrder.mockReset();
  findPlacedOrder.mockClear();
  saveCart.mockClear();
  afterOrderPath.mockClear();
  redirect.mockClear();
  allowSubmitFromIp.mockClear();
  allowSubmitForMobile.mockClear();
});

describe("submitCheckout: موافقة الشراء", () => {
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

  it("الموافقة شرط قبل الدفع: بلا علامتها، أو بعلامة على نص غير المنشور، لا طلب ولا بدء دفع", async () => {
    legal.live = true;
    const stale = {
      agreement: "yes",
      termsVersion: "0".repeat(64),
      returnsVersion: "0".repeat(64),
    };
    for (const fields of [{}, { method: "tabby" }, stale]) {
      const state = await submitCheckout(initial(), formData(fields));
      expect(state.errors).toEqual({ agreement: "checkout.agreement_required" });
      expect(state.values.agreed).toBe(false);
    }
    expect(placeOrder).not.toHaveBeenCalled();
    expect(afterOrderPath).not.toHaveBeenCalled();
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

  it("نموذج أنشأ طلبه ثم نُشر نص آخر: إعادة إرساله تعود إلى طلبه القائم بلا إنشاء", async () => {
    legal.live = true;
    const seen = await agreed();
    legal.terms = "terms after republish";
    findPlacedOrder.mockResolvedValueOnce({ publicToken: TOKEN });
    await expect(submitCheckout(initial(), formData(seen))).rejects.toThrow(
      `${REDIRECT} /en/checkout/orders/${TOKEN}`,
    );
    expect(findPlacedOrder).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: KEY }),
      undefined,
    );
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it("الموافقة مقبولة ⇒ لا بحث عن طلب سابق: الإنشاء نفسه يعيد الطلب بمفتاحه", async () => {
    legal.live = true;
    placeOrder.mockResolvedValueOnce(ok({ publicToken: TOKEN }));
    await expect(submitCheckout(initial(), formData(await agreed()))).rejects.toThrow(REDIRECT);
    expect(findPlacedOrder).not.toHaveBeenCalled();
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
});

/** حقول العقد كما يرسمها النموذج الآن، موقّعة وموافقًا عليها. */
async function signed(): Promise<Record<string, string>> {
  const document = await currentContract("club");
  return {
    signature: " محمد  القحطاني ",
    contractConsent: "yes",
    contractVersion: document?.version ?? "",
  };
}

describe("submitCheckout: توقيع العقد (القرار 183)", () => {
  it("العقد غير منشور: لا توقيع يُطلب ولا يُمرَّر، ولو أُرسل توقيع بلا نسخة", async () => {
    placeOrder.mockResolvedValueOnce(ok({ publicToken: TOKEN }));
    await expect(
      submitCheckout(initial(), formData({ signature: "محمد القحطاني" })),
    ).rejects.toThrow(REDIRECT);
    expect(placeOrder).toHaveBeenCalledWith(expect.objectContaining({ contract: null }));
  });

  it("منشور وبلا توقيع ولا موافقة: خطأ لكل منهما وبلا طلب ولا دفع", async () => {
    contract.live = true;
    const { contractVersion = "" } = await signed();
    const state = await submitCheckout(initial(), formData({ contractVersion }));
    expect(state.errors).toEqual({
      signature: "contract.signature_required",
      contract: "contract.consent_required",
    });
    expect(placeOrder).not.toHaveBeenCalled();
    expect(afterOrderPath).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("منشور والنموذج بلا حقوله (فُتح قبل النشر): يُطلب من جديد وتُرسم الصفحة بالنص", async () => {
    contract.live = true;
    const state = await submitCheckout(initial(), formData());
    expect(state.errors).toEqual({ contract: "contract.text_changed" });
    expect(refresh).toHaveBeenCalledOnce();
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it("تغيّر النص بعد فتح الصفحة، أو أُخفي: توقيعه على غيره فلا طلب، والاسم باقٍ والعلامة مرفوعة", async () => {
    contract.live = true;
    const seen = await signed();
    for (const change of [() => (contract.text = "عقد آخر"), () => (contract.live = false)]) {
      change();
      const state = await submitCheckout(initial(), formData(seen));
      expect(state.errors).toEqual({ contract: "contract.text_changed" });
      expect(state.values.signature).toBe(seen.signature);
      expect(state.values.consentedVersion).toBeNull();
    }
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it("خطأ آخر لا يضيّع التوقيع ولا الموافقة", async () => {
    contract.live = true;
    const seen = await signed();
    const state = await submitCheckout(initial(), formData({ email: "x@", ...seen }));
    expect(state.errors).toEqual({ email: "buyer.email_invalid" });
    // النسخة التي وافق عليها: نص آخر على الشاشة لا تُحدَّد موافقته
    expect(state.values).toMatchObject({
      signature: " محمد  القحطاني ",
      consentedVersion: seen.contractVersion,
    });
  });

  it("موقّع: يُنشأ الطلب بالاسم منظَّفًا وبالنص المنشور لا بما أرسله المتصفح", async () => {
    contract.live = true;
    const document = await currentContract("club");
    placeOrder.mockResolvedValueOnce(ok({ publicToken: TOKEN }));
    await expect(submitCheckout(initial(), formData(await signed()))).rejects.toThrow(REDIRECT);
    expect(placeOrder).toHaveBeenCalledWith(
      expect.objectContaining({ contract: { ...document, signerName: "محمد القحطاني" } }),
    );
  });

  it("نموذج أنشأ طلبه ثم تغيّر العقد: يعود إلى طلبه القائم بلا إنشاء", async () => {
    contract.live = true;
    const seen = await signed();
    contract.text = "عقد آخر";
    findPlacedOrder.mockResolvedValueOnce({ publicToken: TOKEN });
    await expect(submitCheckout(initial(), formData(seen))).rejects.toThrow(REDIRECT);
    expect(placeOrder).not.toHaveBeenCalled();
  });
});
