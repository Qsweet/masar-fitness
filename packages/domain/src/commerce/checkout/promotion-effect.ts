import type { Money } from "../../money";
import { priceCart, type CustomerStanding, type PromotionCandidate } from "../pricing";
import type { CommercePolicy } from "./commerce-policy";
import { listingLine, type ListedProduct } from "./listing-price";

export interface PromotionEffectInput {
  readonly product: ListedProduct;
  readonly policy: CommercePolicy;
  /** العرض أو الكوبون المفحوص. */
  readonly candidate: PromotionCandidate;
  /** كل العروض التلقائية التي تغطي المنتج: الكوبون يُحسب معها كما يُحسب عند الشراء. */
  readonly automatic: readonly PromotionCandidate[];
  readonly now: Date;
}

export interface PromotionEffect {
  /** ما يُحصَّل من عميل يؤهله العرض، يشتري المنتج وحده؛ null إن رفض المحرك الطلب. */
  readonly charged: Money | null;
  readonly applied: boolean;
  /** سبب عدم انطباقه أو رفض الطلب؛ null حين ينطبق. */
  readonly reason: string | null;
}

/** أول لحظة يسري فيها العرض: الآن، أو بدايته إن كان مجدولًا. */
function effectiveAt(candidate: PromotionCandidate, now: Date): Date {
  return new Date(Math.max(now.getTime(), candidate.rule.startsAt.getTime()));
}

function standingFor(candidate: PromotionCandidate): CustomerStanding {
  return candidate.rule.audience === "existing_customer" ? "existing" : "new";
}

/**
 * أثر عرض قائم على سعر جديد للمنتج (القرار 174)، بمحرك التسعير نفسه الذي يكتب الطلب (`priceCart`): العرض
 * التلقائي وحده، والكوبون مع العروض التلقائية، لعميل من جمهور العرض، وفي أول لحظة يسري فيها.
 */
export function promotionEffect(input: PromotionEffectInput): PromotionEffect {
  const { candidate, policy } = input;
  const isCoupon = candidate.rule.code !== null;
  const priced = priceCart({
    lines: [listingLine(input.product)],
    automatic: isCoupon ? input.automatic : [candidate],
    coupon: isCoupon ? candidate : null,
    vatRate: policy.vatRate,
    now: effectiveAt(candidate, input.now),
    standing: standingFor(candidate),
    activeMember: candidate.rule.audience === "active_member",
  });
  if (!priced.ok) {
    return { charged: null, applied: false, reason: priced.error.reason };
  }
  const { discounts, total, couponOutcome, rejectedAutomatic } = priced.value;
  if (discounts.some((discount) => discount.promotionId === candidate.rule.id)) {
    return { charged: total, applied: true, reason: null };
  }
  const rejected =
    couponOutcome.kind === "rejected"
      ? couponOutcome.error.reason
      : (rejectedAutomatic[0]?.reason ?? "promotion.not_combinable");
  return { charged: total, applied: false, reason: rejected };
}
