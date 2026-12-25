import { legalTextVersion } from "@masar/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  checkoutForm,
  closeCheckout,
  draftLegal,
  legalPage,
  mockCheckoutRuntime,
  openCheckout,
  preview,
  publishLegal,
  REDIRECT,
  sha256Hex,
  testDb,
} from "@/test/checkout-agreement-harness";

/**
 * ما يتغير بين عرض صفحة الشراء وإرسالها (القرار 161): نشر نص آخر، نسخة مختلقة، إعادة إرسال نموذج طلبه
 * قائم، وموظف يعاين مسودة. قاعدة حقيقية ومحتوى منشور حقيقي.
 */
mockCheckoutRuntime();

const { submitCheckout } = await import("./actions");
const { initialCheckoutState } = await import("./form-state");
const { currentAgreement } = await import("./agreement");
const { getSiteContent } = await import("../content/site-content");

const TERMS = legalPage("نص الشروط");
const TERMS_REPUBLISHED = legalPage("نص الشروط بعد نشر ثانٍ");
const TERMS_AFTER_ORDER = legalPage("نص الشروط بعد طلب قائم");
const TERMS_DRAFT = legalPage("مسودة شروط لم تُنشر");
const RETURNS = legalPage("نص سياسة الاسترجاع");

const form = (overrides: Record<string, string> = {}) =>
  checkoutForm(initialCheckoutState, overrides);

/** حقول الموافقة كما ترسمها صفحة الشراء الآن: العلامة ونسختا ما يراه المشتري. */
async function agreed(): Promise<Record<string, string>> {
  const terms = await currentAgreement("ar");
  if (terms === null) {
    throw new Error("الشروط غير منشورة الآن");
  }
  return { agreement: "yes", ...terms.versions };
}

/** يرسل النموذج ويرجع صف الطلب الذي أُنشئ بمفتاحه. */
async function order(overrides: Record<string, string> = {}) {
  const { state, data } = form(overrides);
  await expect(submitCheckout(state, data)).rejects.toThrow(REDIRECT);
  return testDb().order.findUniqueOrThrow({ where: { idempotencyKey: state.idempotencyKey } });
}

beforeAll(openCheckout);
afterAll(closeCheckout);

describe("موافقة الشراء حين يتغير النص بين العرض والإرسال", () => {
  it("نشر بين عرض الصفحة والإرسال: يُرفض ولا يُكتب شيء، ثم الموافقة على النص الجديد تُختم بنسخته", async () => {
    await publishLegal(TERMS, RETURNS);
    const seen = await agreed();
    await publishLegal(TERMS_REPUBLISHED, RETURNS);
    const before = {
      orders: await testDb().order.count(),
      customers: await testDb().customer.count(),
    };
    const { state, data } = form(seen);
    const result = await submitCheckout(state, data);
    expect(result.errors).toEqual({ agreement: "checkout.agreement_required" });
    expect(result.values.agreed).toBe(false);
    expect(result.agreement?.versions.termsVersion).toBe(
      legalTextVersion(TERMS_REPUBLISHED, sha256Hex),
    );
    expect({
      orders: await testDb().order.count(),
      customers: await testDb().customer.count(),
    }).toEqual(before);
    const row = await order(await agreed());
    expect(row.termsVersion).toBe(legalTextVersion(TERMS_REPUBLISHED, sha256Hex));
    expect(row.termsVersion).not.toBe(seen.termsVersion);
  });

  it("نسخة مختلقة من المتصفح لا تُختم: تُقارن فتُرفض", async () => {
    const forged = {
      agreement: "yes",
      termsVersion: "f".repeat(64),
      returnsVersion: "f".repeat(64),
    };
    const { state, data } = form(forged);
    const result = await submitCheckout(state, data);
    expect(result.errors).toEqual({ agreement: "checkout.agreement_required" });
    expect(await testDb().order.count({ where: { idempotencyKey: state.idempotencyKey } })).toBe(0);
    expect(await testDb().order.count({ where: { termsVersion: forged.termsVersion } })).toBe(0);
  });

  it("نموذج أنشأ طلبه ثم نُشر نص آخر: إعادة إرساله تعود إلى طلبه وموافقته كما خُتمت، بلا طلب جديد", async () => {
    const { state, data } = form(await agreed());
    await expect(submitCheckout(state, data)).rejects.toThrow(REDIRECT);
    const placed = await testDb().order.findUniqueOrThrow({
      where: { idempotencyKey: state.idempotencyKey },
    });
    await publishLegal(TERMS_AFTER_ORDER, RETURNS);
    const orders = await testDb().order.count();
    await expect(submitCheckout(state, data)).rejects.toThrow(
      `${REDIRECT} /checkout/orders/${placed.publicToken}`,
    );
    expect(await testDb().order.count()).toBe(orders);
    const kept = await testDb().order.findUniqueOrThrow({ where: { id: placed.id } });
    expect(kept.termsVersion).toBe(legalTextVersion(TERMS_REPUBLISHED, sha256Hex));
    expect(kept.termsAcceptedAt).toEqual(placed.termsAcceptedAt);

    // المفتاح نفسه ببيانات مشترٍ آخر ليس إعادة: لا يُكشف الطلب، وتُطلب الموافقة على النص الجديد
    data.set("name", "مشترٍ آخر");
    const other = await submitCheckout(state, data);
    expect(other.errors).toEqual({ agreement: "checkout.agreement_required" });
    expect(await testDb().order.count()).toBe(orders);
  });

  it("موظف يعاين مسودة لم تُنشر: طلبه يُختم بنسخة المنشور، وبصمة المسودة مرفوضة", async () => {
    await draftLegal(TERMS_DRAFT, RETURNS);
    preview.on = true;
    try {
      // المعاينة فعّالة حقًا: قراءة الصفحات العامة ترى نص المسودة
      const seenInPreview = await getSiteContent("ar");
      expect(seenInPreview.mode).toBe("preview");
      const draftVersion = legalTextVersion(seenInPreview.settings["legal.terms"], sha256Hex);
      expect(draftVersion).toBe(legalTextVersion(TERMS_DRAFT, sha256Hex));

      const row = await order(await agreed());
      expect(row.termsVersion).toBe(legalTextVersion(TERMS_AFTER_ORDER, sha256Hex));
      expect(row.returnsVersion).toBe(legalTextVersion(RETURNS, sha256Hex));

      const { state, data } = form({ ...(await agreed()), termsVersion: draftVersion });
      const result = await submitCheckout(state, data);
      expect(result.errors).toEqual({ agreement: "checkout.agreement_required" });
      expect(await testDb().order.count({ where: { termsVersion: draftVersion } })).toBe(0);
    } finally {
      preview.on = false;
    }
  });
});
