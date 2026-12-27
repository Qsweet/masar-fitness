import { findOrderContract } from "@masar/db";
import { legalTextContent, legalTextVersion } from "@masar/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  checkoutForm,
  closeCheckout,
  legalPage,
  mockCheckoutRuntime,
  openCheckout,
  payOrder,
  publishContract,
  REDIRECT,
  sha256Hex,
  startAttempt,
  testDb,
} from "@/test/checkout-agreement-harness";

/**
 * توقيع عقد النادي قبل الدفع (القرار 183) بقاعدة حقيقية ومحتوى منشور حقيقي. القاعدة تبدأ بلا إصدار، فالحالة
 * الأولى «غير منشور»؛ الترتيب مقصود. نصوص اختبار لا عقد فعلي.
 */
mockCheckoutRuntime();

const { submitCheckout } = await import("./actions");
const { initialCheckoutState } = await import("./form-state");
const { currentContract } = await import("../contract/current");
const { getOrderContract } = await import("../contract/signed");

const CONTRACT = legalPage("بند تجريبي أول");
const CONTRACT_NEXT = legalPage("بند تجريبي بعد التعديل");
const SIGNATURE = "سارة العتيبي";

const form = (overrides: Record<string, string> = {}) =>
  checkoutForm(initialCheckoutState, overrides);

async function signed(): Promise<Record<string, string>> {
  const document = await currentContract("club");
  if (document === null) throw new Error("العقد غير منشور الآن");
  return { signature: SIGNATURE, contractConsent: "yes", contractVersion: document.version };
}

const orderOf = (idempotencyKey: string) =>
  testDb().order.findUnique({ where: { idempotencyKey } });

async function placed(overrides: Record<string, string> = {}) {
  const { state, data } = form(overrides);
  await expect(submitCheckout(state, data)).rejects.toThrow(REDIRECT);
  const order = await orderOf(state.idempotencyKey);
  if (order === null) throw new Error("لا طلب");
  return { order, state, data };
}

beforeAll(openCheckout);
afterAll(closeCheckout);

it("قبل النشر: الشراء كما كان، بلا توقيع يُطلب ولا يُحفظ", async () => {
  const { order } = await placed();
  expect(await getOrderContract(order.id)).toBeNull();
});

it("مسودة مكتوبة غير منشورة أو غير مراجَعة لا تُطلب", async () => {
  await publishContract({ ...CONTRACT, published: false });
  expect(await currentContract("club")).toBeNull();
  await placed();
});

describe("بعد النشر", () => {
  it("بلا توقيع أو بلا موافقة، ونموذج فُتح قبل النشر: لا طلب ولا عميل", async () => {
    await publishContract(CONTRACT);
    const { contractVersion = "" } = await signed();
    const customers = await testDb().customer.count();
    for (const [fields, errors] of [
      [{}, { contract: "contract.text_changed" }],
      [
        { contractVersion, contractConsent: "yes", signature: "سارة" },
        { signature: "contract.signature_required" },
      ],
      [{ contractVersion, signature: SIGNATURE }, { contract: "contract.consent_required" }],
      [
        { ...(await signed()), contractVersion: "f".repeat(64) },
        { contract: "contract.text_changed" },
      ],
    ] as const) {
      const { state, data } = form(fields);
      expect((await submitCheckout(state, data)).errors).toEqual(errors);
      expect(await orderOf(state.idempotencyKey)).toBeNull();
    }
    expect(await testDb().customer.count()).toBe(customers);
  });

  it("موقّع: يُحفظ النص المنشور بحرفه وبصمته والاسم ووقت الطلب", async () => {
    const { order } = await placed(await signed());
    expect(await getOrderContract(order.id)).toEqual({
      orderId: order.id,
      brand: "club",
      version: legalTextVersion(CONTRACT, sha256Hex),
      content: legalTextContent(CONTRACT),
      signerName: SIGNATURE,
      signedAt: order.createdAt,
    });
  });

  it("تغيّر العقد: النموذج المفتوح يُطلب من جديد، والطلب القائم يعود إليه بنصه الأول", async () => {
    const earlier = await placed(await signed());
    const open = form(await signed());
    await publishContract(CONTRACT_NEXT);
    const refused = await submitCheckout(open.state, open.data);
    expect(refused.errors).toEqual({ contract: "contract.text_changed" });
    expect(refused.values).toMatchObject({ signature: SIGNATURE, consentedVersion: null });

    const orders = await testDb().order.count();
    await expect(submitCheckout(earlier.state, earlier.data)).rejects.toThrow(
      `${REDIRECT} /checkout/orders/${earlier.order.publicToken}`,
    );
    expect(await testDb().order.count()).toBe(orders);
    const kept = await findOrderContract(testDb(), earlier.order.id);
    expect(kept?.content).toBe(legalTextContent(CONTRACT));

    open.data.set("contractVersion", legalTextVersion(CONTRACT_NEXT, sha256Hex));
    await expect(submitCheckout(refused, open.data)).rejects.toThrow(REDIRECT);
    const order = await orderOf(open.state.idempotencyKey);
    expect((await findOrderContract(testDb(), order?.id ?? ""))?.content).toBe(
      legalTextContent(CONTRACT_NEXT),
    );
  });

  it("تصحيح الاسم قبل أن يبدأ أي دفع: يُؤكَّد بمفتاح جديد ويُحفظ المصحَّح، والضغطة المكررة طلب واحد", async () => {
    const typo = await placed({ ...(await signed()), signature: "سارة العتيي" });
    const orders = await testDb().order.count();
    typo.data.set("signature", " سارة  العتيي ");
    await expect(submitCheckout(typo.state, typo.data)).rejects.toThrow(REDIRECT);
    expect(await testDb().order.count()).toBe(orders);

    typo.data.set("signature", SIGNATURE);
    const asked = await submitCheckout(typo.state, typo.data);
    expect(asked).toMatchObject({ notice: "data_changed", values: { signature: SIGNATURE } });
    expect(asked.idempotencyKey).not.toBe(typo.state.idempotencyKey);
    typo.data.set("idempotencyKey", asked.idempotencyKey);
    typo.data.set("correctsKey", asked.correctsKey ?? "");
    const twice = await Promise.allSettled([
      submitCheckout(asked, typo.data),
      submitCheckout(asked, typo.data),
    ]);
    expect(
      new Set(twice.map((end) => (end.status === "rejected" ? String(end.reason) : ""))).size,
    ).toBe(1);
    expect(await testDb().order.count()).toBe(orders + 1);
    const order = await orderOf(asked.idempotencyKey);
    expect((await getOrderContract(order?.id ?? ""))?.signerName).toBe(SIGNATURE);
    expect((await getOrderContract(typo.order.id))?.signerName).toBe("سارة العتيي");
  });

  it.each([
    ["يُدفع الآن", startAttempt],
    ["مدفوع", payOrder],
  ])(
    "اسم آخر والطلب %s: صفحته القائمة بتنبيهها، بلا طلب ثانٍ ولو تغيّر العقد",
    async (_state, prepare) => {
      await publishContract(CONTRACT);
      const first = await placed({ ...(await signed()), signature: "ساره العتيبي" });
      await prepare(first.order.id);
      const orders = await testDb().order.count();
      const attempts = await testDb().paymentAttempt.count();
      const page = `${REDIRECT} /checkout/orders/${first.order.publicToken}?signed=1`;
      first.data.set("signature", SIGNATURE);
      await expect(submitCheckout(first.state, first.data)).rejects.toThrow(page);
      first.data.delete("contractConsent");
      await expect(submitCheckout(first.state, first.data)).rejects.toThrow(page);
      await publishContract(CONTRACT_NEXT);
      await expect(submitCheckout(first.state, first.data)).rejects.toThrow(page);
      expect(await testDb().order.count()).toBe(orders);
      expect(await testDb().paymentAttempt.count()).toBe(attempts);
      expect((await getOrderContract(first.order.id))?.signerName).toBe("ساره العتيبي");
    },
  );

  it("بدأ دفع الطلب بين الرفض والتأكيد: التأكيد يعود إليه", async () => {
    const first = await placed({ ...(await signed()), signature: "ساره العتيبي" });
    first.data.set("signature", SIGNATURE);
    const asked = await submitCheckout(first.state, first.data);
    await startAttempt(first.order.id);
    first.data.set("idempotencyKey", asked.idempotencyKey);
    first.data.set("correctsKey", asked.correctsKey ?? "");
    await expect(submitCheckout(asked, first.data)).rejects.toThrow(
      `${REDIRECT} /checkout/orders/${first.order.publicToken}?signed=1`,
    );
    expect(await orderOf(asked.idempotencyKey)).toBeNull();
  });

  it("تصحيح الاسم وقد تغيّر العقد: لا يعود إلى الطلب القديم بصمت، ويُطلب توقيع النص الجديد", async () => {
    await publishContract(CONTRACT);
    const typo = await placed({ ...(await signed()), signature: "سارة العتيي" });
    await publishContract(CONTRACT_NEXT);
    typo.data.set("signature", SIGNATURE);
    const refused = await submitCheckout(typo.state, typo.data);
    expect(refused.errors).toEqual({ contract: "contract.text_changed" });
  });

  it("التوقيع لا يدخل سجل التدقيق ولا صف الطلب", async () => {
    const { order } = await placed({ ...(await signed()), signature: "توقيع فريد للاختبار" });
    const audit = await testDb().auditLog.findMany({ where: { entityId: order.id } });
    expect(audit.length).toBeGreaterThan(0);
    expect(JSON.stringify([audit, { ...order, reference: "" }], bigintSafe)).not.toContain(
      "توقيع فريد",
    );
  });

  it("إخفاء العقد يعيد الشراء كما كان، والموقّع قبله باقٍ", async () => {
    const before = await placed({
      ...(await signed()),
    });
    await publishContract({ ...CONTRACT_NEXT, published: false });
    const after = await placed();
    expect(await getOrderContract(after.order.id)).toBeNull();
    expect((await getOrderContract(before.order.id))?.signerName).toBe(SIGNATURE);
  });
});

function bigintSafe(_key: string, value: unknown): unknown {
  return typeof value === "bigint" ? String(value) : value;
}
