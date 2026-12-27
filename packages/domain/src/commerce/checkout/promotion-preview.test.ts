import { describe, expect, it } from "vitest";
import { money } from "../../money";
import { basisPoints } from "../pricing";
import { candidate, promotionRule } from "../pricing/test-support";
import { previewPromotion, type PromotionPreviewInput } from "./promotion-preview";
import { NOW, TEST_VAT_BPS } from "./test-support";

const PRICE = 64_900;

const fixed = (id: string, amountMinor: number, code: string | null = null) =>
  candidate(
    promotionRule({
      id,
      code: code as never,
      discount: { kind: "fixed_amount", amount: money(amountMinor) },
    }),
  );

function input(change: Partial<PromotionPreviewInput>): PromotionPreviewInput {
  return {
    product: {
      productId: "plan",
      kind: "membership",
      listPrice: money(PRICE),
      paidMonths: 3,
      paidDays: null,
    },
    policy: {
      vatRate: basisPoints(TEST_VAT_BPS),
      currency: "SAR",
      timeZone: "Asia/Riyadh",
      orderPaymentWindowMinutes: 60,
      membershipStartRule: "on_payment",
    },
    candidate: fixed("b", 39_900),
    others: [],
    at: NOW,
    ...change,
  };
}

describe("previewPromotion", () => {
  it("وحده: يُطبَّق", () => {
    const result = previewPromotion(input({}));
    expect(result).toMatchObject({ applied: true, other: null, charged: money(25_000) });
  });

  it("تلقائي أكبر يغلبه، ويُسمّى", () => {
    const result = previewPromotion(input({ others: [fixed("a", 50_000)] }));
    expect(result.applied).toBe(false);
    expect(result.other?.rule.id).toBe("a");
    expect(result.charged).toEqual(money(PRICE - 50_000));
  });

  it("الكوبون يُحسب مع التلقائي، وصفر السعر بلا مبلغ", () => {
    const coupon = fixed("c", 10_000, "SAVE100");
    const result = previewPromotion(input({ candidate: coupon, others: [fixed("a", 20_000)] }));
    expect(result).toMatchObject({ applied: false, charged: money(PRICE - 20_000) });
    const free = previewPromotion(input({ candidate: fixed("c", PRICE, "FREE") }));
    expect(free).toMatchObject({ charged: null, reason: "cart.zero_total" });
  });

  it("المنتهي لا يُطبَّق بسببه", () => {
    const ended = fixed("e", 100);
    const rule = { ...ended.rule, endsAt: NOW };
    const result = previewPromotion(input({ candidate: { ...ended, rule } }));
    expect(result).toMatchObject({ applied: false, reason: "promotion.ended" });
  });
});
