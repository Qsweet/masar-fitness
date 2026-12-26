import { describe, expect, it } from "vitest";
import { applyPromotion } from "../commerce/pricing/apply-promotion";
import { promotionRule } from "../commerce/pricing/test-support";
import { money } from "../money";
import { automaticZeroedProducts } from "./automatic-guard";
import { checkPromotionEdit, promotionEditPolicy, type PromotionTerms } from "./edit-policy";
import {
  finalPriceDiscount,
  validatePromotionDraft,
  type PromotionDraft,
  type PromotionDraftInput,
} from "./promotion-draft";

/** عرض بسعر نهائي لمنتج واحد (القرار 174). أسعار اختبار. */
const CONTEXT = { currency: "SAR", timeZone: "Asia/Riyadh" } as const;
const PLAN = "018f0000-0000-7000-8000-00000000000a";
const OTHER = "018f0000-0000-7000-8000-00000000000b";
const BASE = 154_900;
const FINAL = 64_900;

const INPUT: PromotionDraftInput = {
  type: "automatic",
  code: "",
  nameAr: "عرض الافتتاح",
  nameEn: "Opening offer",
  discountKind: "final_price",
  percent: "",
  amount: "",
  finalPrice: "649",
  scope: "listed_products",
  productIds: [PLAN],
  startsAt: "2027-01-01T00:00",
  endsAt: "",
  maxRedemptions: "",
  maxPerCustomer: "",
  stackable: false,
  audience: "anyone",
};

function draft(change: Partial<PromotionDraftInput> = {}) {
  return validatePromotionDraft({ ...INPUT, ...change }, CONTEXT);
}

function rule(finalMinor: number) {
  return promotionRule({
    id: "final",
    discount: { kind: "fixed_amount", amount: money(1), finalPrice: money(finalMinor) },
    scope: { kind: "listed_products", productIds: [PLAN] },
  });
}

describe("مسودة السعر النهائي", () => {
  it("تحمل السعر كما كُتب، وخصمها يُشتق لاحقًا من سعر الكتالوج", () => {
    const result = draft();
    expect(result.ok && result.value.discount).toEqual({
      kind: "fixed_amount",
      amount: money(0),
      finalPrice: money(FINAL),
    });
  });

  it("منتج واحد محدَّد فقط", () => {
    for (const change of [
      { productIds: [PLAN, OTHER] },
      { productIds: [] },
      { scope: "all_products", productIds: [] },
    ]) {
      const result = draft(change);
      expect(!result.ok && result.error.map((issue) => issue.reason)).toContain(
        "promotion.final_price_one_product",
      );
    }
  });

  it("السعر موجب وبصيغة مبلغ", () => {
    for (const finalPrice of ["0", "", "abc", "-5"]) {
      const result = draft({ finalPrice });
      expect(!result.ok && result.error.some((issue) => issue.field === "finalPrice")).toBe(true);
    }
  });

  it("حقل السعر النهائي لا يُقرأ مع شكل خصم آخر", () => {
    const result = draft({ discountKind: "fixed_amount", amount: "50", finalPrice: "649" });
    expect(result.ok && result.value.discount).toEqual({
      kind: "fixed_amount",
      amount: money(5_000),
    });
  });
});

describe("finalPriceDiscount", () => {
  it("الخصم ما يوصل سعر الكتالوج إلى السعر النهائي", () => {
    const result = finalPriceDiscount(money(FINAL), money(BASE));
    expect(result.ok && result.value).toEqual({
      kind: "fixed_amount",
      amount: money(BASE - FINAL),
      finalPrice: money(FINAL),
    });
  });

  it("سعر يساوي سعر الكتالوج أو يزيد عليه مرفوض", () => {
    for (const finalMinor of [BASE, BASE + 1]) {
      const result = finalPriceDiscount(money(finalMinor), money(BASE));
      expect(!result.ok && result.error.reason).toBe("promotion.final_price_not_below_base");
    }
    expect(finalPriceDiscount(money(BASE - 1), money(BASE)).ok).toBe(true);
  });
});

describe("التسعير بسعر نهائي", () => {
  const slots = (remaining: number) => [
    { productId: PLAN, kind: "membership", remaining },
    { productId: OTHER, kind: "addon", remaining: 30_000 },
  ];

  it("الخصم فرق الأساس الحالي عن السعر النهائي، على سطر المنتج وحده، لا المبلغ المحفوظ", () => {
    expect(applyPromotion(rule(FINAL), slots(BASE), "SAR")).toEqual({
      amount: BASE - FINAL,
      shares: [BASE - FINAL, 0],
    });
    expect(applyPromotion(rule(FINAL), slots(200_000), "SAR")?.amount).toBe(200_000 - FINAL);
  });

  it("أساس يساوي السعر النهائي أو ينزل عنه: العرض لا ينطبق", () => {
    expect(applyPromotion(rule(FINAL), slots(FINAL), "SAR")).toBeNull();
    expect(applyPromotion(rule(FINAL), slots(FINAL - 1), "SAR")).toBeNull();
    expect(applyPromotion(rule(FINAL), slots(FINAL + 1), "SAR")?.amount).toBe(1);
  });

  it("عملة مختلفة أو سعر غير موجب خلل لا يُسعَّر", () => {
    expect(() => applyPromotion(rule(FINAL), slots(BASE), "USD")).toThrow(
      "promotion.invalid_final_price",
    );
    expect(() => applyPromotion(rule(0), slots(BASE), "SAR")).toThrow(
      "promotion.invalid_final_price",
    );
  });
});

describe("حارس التصفير وتجميد الشروط", () => {
  const discount = {
    kind: "fixed_amount",
    amount: money(90_000),
    finalPrice: money(FINAL),
  } as const;

  it("سعر نهائي موجب لا يصفّر منتجًا ولو نزل سعر الكتالوج دون الخصم المحفوظ", () => {
    const product = { id: PLAN, name: { ar: "باقة", en: "Plan" }, price: money(50_000) };
    const scope = { kind: "listed_products", productIds: [PLAN] } as const;
    expect(automaticZeroedProducts({ code: null, discount, scope }, [product])).toEqual([]);
  });

  it("بعد أول استخدام: السعر النهائي هو الشرط المجمَّد، لا الخصم المشتق", () => {
    const parsed = draft();
    if (!parsed.ok) {
      throw new Error("fixture");
    }
    const current: PromotionTerms = {
      code: null,
      discount,
      scope: parsed.value.scope,
      audience: "anyone",
      startsAt: parsed.value.startsAt,
    };
    const frozen = promotionEditPolicy({
      status: "active",
      hasRedemptions: true,
      audience: "anyone",
    });
    const same = { ...parsed.value, discount: { ...discount, amount: money(1) } };
    expect(checkPromotionEdit(current, same, frozen).ok).toBe(true);
    const cheaper = { ...parsed.value, discount: { ...discount, finalPrice: money(59_900) } };
    const plain: PromotionDraft = {
      ...parsed.value,
      discount: { kind: "fixed_amount", amount: money(90_000) },
    };
    for (const changed of [cheaper, plain]) {
      const result = checkPromotionEdit(current, changed, frozen);
      expect(!result.ok && result.error.reason).toBe("promotion.terms_frozen");
    }
  });
});
