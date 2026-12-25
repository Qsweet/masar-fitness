import { legalTextVersion } from "@masar/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  checkoutForm,
  closeCheckout,
  legalPage,
  mockCheckoutRuntime,
  openCheckout,
  publishLegal,
  REDIRECT,
  sha256Hex,
  testDb,
} from "@/test/checkout-agreement-harness";

/**
 * موافقة الشراء من النموذج إلى صف الطلب (القرار 161) بقاعدة حقيقية ومحتوى منشور حقيقي. ما يتغير بين
 * عرض الصفحة والإرسال في `agreement-changes.integration.test.ts`.
 */
mockCheckoutRuntime();

const { submitCheckout } = await import("./actions");
const { initialCheckoutState } = await import("./form-state");
const { currentAgreement } = await import("./agreement");

const TERMS = legalPage("نص الشروط");
const TERMS_EDITED = legalPage("نص الشروط بعد التعديل");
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

describe("موافقة الشراء من النموذج إلى الطلب", () => {
  it("الشروط غير منشورة: الطلب يُنشأ بلا موافقة مسجلة ولو وصلت علامتها", async () => {
    for (const overrides of [{}, { agreement: "yes" }]) {
      expect(await order(overrides)).toMatchObject({
        termsAcceptedAt: null,
        termsVersion: null,
        returnsVersion: null,
      });
    }
  });

  it("منشورة وبلا علامة: يُرفض النموذج ولا يُكتب طلب ولا عميل", async () => {
    await publishLegal(TERMS, RETURNS);
    const before = {
      orders: await testDb().order.count(),
      customers: await testDb().customer.count(),
    };
    const { state, data } = form();
    const result = await submitCheckout(state, data);
    expect(result.errors).toEqual({ agreement: "checkout.agreement_required" });
    expect(await testDb().order.count({ where: { idempotencyKey: state.idempotencyKey } })).toBe(0);
    expect({
      orders: await testDb().order.count(),
      customers: await testDb().customer.count(),
    }).toEqual(before);
  });

  it("منشورة ومعها العلامة: وقت الخادم ونسختا النصين المنشورين، لا ما يرسله المتصفح", async () => {
    const started = Date.now();
    const row = await order({ ...(await agreed()), termsAcceptedAt: "2020-01-01T00:00:00.000Z" });
    expect(row.termsVersion).toBe(legalTextVersion(TERMS, sha256Hex));
    expect(row.returnsVersion).toBe(legalTextVersion(RETURNS, sha256Hex));
    expect(row.termsAcceptedAt).toEqual(row.createdAt);
    expect(row.termsAcceptedAt?.getTime()).toBeGreaterThanOrEqual(started);
    expect(row.termsAcceptedAt?.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("إعادة نشر الشروط بنص آخر: الطلب التالي بنسخة جديدة، والسابق كما خُتم", async () => {
    const first = await order(await agreed());
    await publishLegal(TERMS_EDITED, RETURNS);
    const second = await order(await agreed());
    expect(second.termsVersion).toBe(legalTextVersion(TERMS_EDITED, sha256Hex));
    expect(second.termsVersion).not.toBe(first.termsVersion);
    expect(second.returnsVersion).toBe(first.returnsVersion);
    const kept = await testDb().order.findUniqueOrThrow({ where: { id: first.id } });
    expect(kept.termsVersion).toBe(legalTextVersion(TERMS, sha256Hex));
  });

  it("إخفاء إحدى الصفحتين: الموافقة لم تعد مطلوبة، والطلب بلا موافقة مسجلة", async () => {
    await publishLegal({ ...TERMS_EDITED, published: false }, RETURNS);
    expect(await order()).toMatchObject({ termsAcceptedAt: null, termsVersion: null });
  });
});
