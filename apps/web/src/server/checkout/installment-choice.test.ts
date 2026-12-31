import { DomainError, type ContractDocument } from "@masar/domain";
import { describe, expect, it } from "vitest";
import type { CheckoutForm } from "./form-schema";
import { acceptPlan, planRejection } from "./installment-choice";

/** الموافقة على شروط التقسيط في صفحة الشراء (القرار 220): على النص المنشور الآن وحده. */
const TERMS: ContractDocument = { brand: "club", content: "نص", version: "v1" };
const form = (values: Partial<CheckoutForm>) => values as CheckoutForm;
const chosen = { payPlan: "monthly", planOffer: "key", planTermsVersion: "v1" } as const;
const reason = (values: Partial<CheckoutForm>, terms: ContractDocument | null = TERMS) => {
  const result = acceptPlan(form(values), terms);
  return result.ok ? result.value : [result.error.reason, result.error.field];
};

describe("acceptPlan", () => {
  it("الدفع كاملًا: لا خطة ولا خطأ", () => {
    expect(reason({})).toBeNull();
  });

  it("موافقة على النص المنشور: الخطة بعرضها وشروطها", () => {
    expect(reason({ ...chosen, planConsent: "yes" })).toEqual({
      frequency: "monthly",
      offerKey: "key",
      terms: TERMS,
    });
  });

  it("بلا علامة، أو نص تغيّر، أو أُخفي", () => {
    expect(reason(chosen)).toEqual(["installments.consent_required", "planConsent"]);
    const old = { ...chosen, planConsent: "yes", planTermsVersion: "v0" } as const;
    expect(reason(old)).toEqual(["installments.terms_changed", undefined]);
    expect(reason({ ...chosen, planConsent: "yes" }, null)).toEqual([
      "installments.closed",
      undefined,
    ]);
  });
});

describe("planRejection", () => {
  it("سعر جديد لا يُؤكَّد بالضغط ثانية، وجوال غير الجلسة على حقله", () => {
    const rejected = (from: string) => {
      const error = planRejection(new DomainError("conflict", from));
      return [error.reason, error.field];
    };
    expect(rejected("cart.price_changed")).toEqual(["installments.terms_changed", undefined]);
    expect(rejected("installments.sign_in_required")).toEqual([
      "installments.sign_in_required",
      "mobile",
    ]);
    expect(rejected("installments.open_plan")).toEqual(["installments.open_plan", undefined]);
  });
});
