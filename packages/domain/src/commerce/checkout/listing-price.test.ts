import { describe, expect, it } from "vitest";
import { money } from "../../money";
import { basisPoints } from "../pricing";
import { candidate, promotionRule } from "../pricing/test-support";
import { listingPrice, type ListedProduct, type ListingContext } from "./listing-price";
import { buildQuote } from "./quote";
import { DECIDED_POLICY, NOW, PLAN, PLAN_PRICE_MINOR, PT, orderFacts } from "./test-support";

const PRODUCT: ListedProduct = {
  productId: PLAN.productId,
  kind: "membership",
  listPrice: PLAN.listPrice,
  paidMonths: PLAN.paidMonths,
  paidDays: null,
};

const TEN_PERCENT = promotionRule({
  id: "ten",
  discount: { kind: "percentage", rate: basisPoints(1000) },
  endsAt: new Date(NOW.getTime() + 60_000),
});

function context(...rules: Parameters<typeof candidate>[0][]): ListingContext {
  return { policy: DECIDED_POLICY, automatic: rules.map((rule) => candidate(rule)), now: NOW };
}

describe("listingPrice", () => {
  it("بلا سياق أو بلا عروض: سعر القائمة بلا خصم", () => {
    const plain = { price: PLAN.listPrice, discount: null };
    expect(listingPrice(PRODUCT, null)).toEqual(plain);
    expect(listingPrice(PRODUCT, context())).toEqual(plain);
  });

  it("المعروض هو إجمالي buildQuote نفسه، مع سعر القائمة واسم العرض ونهايته", () => {
    const listed = listingPrice(PRODUCT, context(TEN_PERCENT));
    const quote = buildQuote({ ...orderFacts(), automatic: [candidate(TEN_PERCENT)] });
    expect(quote.ok && quote.value.total).toEqual(listed.price);
    expect(listed).toEqual({
      price: money(PLAN_PRICE_MINOR - 9_990),
      discount: {
        listPrice: PLAN.listPrice,
        promotionName: TEN_PERCENT.name,
        endsAt: TEN_PERCENT.endsAt,
      },
    });
  });

  it("المقيَّد بجمهور أو بحد للعميل، والمنتهي، وما يصفّر السعر: لا شطب", () => {
    const rejected = [
      promotionRule({ ...TEN_PERCENT, audience: "new_customer" }),
      promotionRule({ ...TEN_PERCENT, audience: "existing_customer" }),
      promotionRule({ ...TEN_PERCENT, maxRedemptionsPerCustomer: 1 }),
      promotionRule({ ...TEN_PERCENT, endsAt: NOW }),
      promotionRule({
        ...TEN_PERCENT,
        discount: { kind: "percentage", rate: basisPoints(10_000) },
      }),
    ];
    for (const rule of rejected) {
      expect(listingPrice(PRODUCT, context(rule)).discount).toBeNull();
    }
  });

  it("الإضافة لا تُشترى وحدها، والاشتراك بلا مدة لا يُسعَّر: سعر القائمة", () => {
    const addon: ListedProduct = { ...PRODUCT, productId: PT.productId, kind: "addon" };
    expect(listingPrice(addon, context(TEN_PERCENT)).discount).toBeNull();
    expect(
      listingPrice({ ...PRODUCT, paidMonths: null }, context(TEN_PERCENT)).discount,
    ).toBeNull();
  });
});
