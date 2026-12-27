import { describe, expect, it } from "vitest";
import {
  canReplaceForSignature,
  isStoredSignature,
  signContract,
  type ContractDocument,
  type ContractSubmission,
} from "./contract";
import { ORDER_STATUSES } from "./order-state";

const DOCUMENT: ContractDocument = { brand: "club", version: "v1", content: "[]" };
const SIGNED: ContractSubmission = {
  signature: "سارة العتيبي",
  consented: true,
  version: "v1",
};

function reasons(document: ContractDocument | null, submitted: ContractSubmission) {
  const result = signContract(document, submitted);
  return result.ok ? [] : result.error.map(({ field, reason }) => [field, reason]);
}

describe("توقيع العقد", () => {
  it("بالاسم الكامل والموافقة على النص المعروض: يحمل النص المنشور والاسم منظَّفًا", () => {
    const result = signContract(DOCUMENT, { ...SIGNED, signature: "  سارة   العتيبي " });
    expect(result).toEqual({ ok: true, value: { ...DOCUMENT, signerName: "سارة العتيبي" } });
  });

  it("بلا عقد منشور لا توقيع يُطلب ولا يُحفظ", () => {
    const nothing = { signature: undefined, consented: false, version: undefined };
    expect(signContract(null, nothing)).toEqual({ ok: true, value: null });
    expect(signContract(null, { ...nothing, signature: "سارة العتيبي" })).toEqual({
      ok: true,
      value: null,
    });
  });

  it.each([undefined, "", "   ", "سارة", "سارة 5", "سارة -"])(
    "الاسم %j ليس اسمًا كاملًا",
    (signature) => {
      expect(reasons(DOCUMENT, { ...SIGNED, signature })).toEqual([
        ["signature", "contract.signature_required"],
      ]);
    },
  );

  it("اسم أطول من الحد أو بلا حروف مرفوض بسببه", () => {
    const long = `${"س".repeat(80)} ${"ع".repeat(80)}`;
    expect(reasons(DOCUMENT, { ...SIGNED, signature: long })).toEqual([
      ["signature", "contract.signature_invalid"],
    ]);
  });

  it("الأخطاء معًا، والاسم الإنجليزي مقبول", () => {
    expect(reasons(DOCUMENT, { ...SIGNED, signature: "", consented: false })).toEqual([
      ["signature", "contract.signature_required"],
      ["contract", "contract.consent_required"],
    ]);
    expect(reasons(DOCUMENT, { ...SIGNED, signature: "Sara Al-Otaibi" })).toEqual([]);
  });

  it("نسخة غير المنشور، أو نُشر العقد أو أُخفي بعد فتح الصفحة: يُطلب من جديد", () => {
    const changed = [["contract", "contract.text_changed"]];
    expect(reasons(DOCUMENT, { ...SIGNED, version: "v0" })).toEqual(changed);
    expect(reasons(DOCUMENT, { ...SIGNED, version: undefined })).toEqual(changed);
    expect(reasons(null, SIGNED)).toEqual(changed);
  });
});

it("التوقيع المكتوب مقابل المحفوظ: المسافات لا تفرق، والاسم الآخر أو الممسوح تصحيح", () => {
  const stored = "سارة العتيبي";
  expect(isStoredSignature(stored, "  سارة   العتيبي ")).toBe(true);
  expect(isStoredSignature(stored, undefined)).toBe(true);
  expect(isStoredSignature(stored, "سارة العتيي")).toBe(false);
  expect(isStoredSignature(stored, "")).toBe(false);
  expect(isStoredSignature(null, stored)).toBe(false);
});

it("توقيع آخر لنموذج طلبه قائم: طلب جديد لما لم يُدفع ولا محاولة حيّة له وحده", () => {
  const replaceable = (live: boolean) =>
    ORDER_STATUSES.filter((status) => canReplaceForSignature(status, live));
  expect(replaceable(false)).toEqual(["pending_payment", "expired", "cancelled"]);
  expect(replaceable(true)).toEqual([]);
});
