import type { Money } from "../../money";
import { priceCart, type PricedCart, type PromotionCandidate } from "../pricing";
import type { CommercePolicy } from "./commerce-policy";
import { listingLine, type ListedProduct } from "./listing-price";

export interface PromotionPreviewInput {
  readonly product: ListedProduct;
  readonly policy: CommercePolicy;
  /** العرض كما في النموذج، بحالة `active` كما سيكون بعد التفعيل. */
  readonly candidate: PromotionCandidate;
  /** العروض التلقائية الأخرى السارية لحظة `at`. */
  readonly others: readonly PromotionCandidate[];
  /** لحظة التسعير: الآن، أو بداية العرض المجدول. */
  readonly at: Date;
}

export interface PromotionPreview {
  /** ما يدفعه العميل؛ null حين يبلغ الخصم السعر كله (`cart.zero_total`). */
  readonly charged: Money | null;
  /** هل دخل هذا العرض في السعر؟ */
  readonly applied: boolean;
  /** العرض التلقائي الآخر الذي طُبّق: يغلب هذا العرض حين `applied` خطأ، ويُجمع معه حين صحيح. */
  readonly other: PromotionCandidate | null;
  /** سبب رفض المحرك لهذا العرض، حين لم يدخل ولم يغلبه غيره. */
  readonly reason: string | null;
}

function outcomeOf(input: PromotionPreviewInput, cart: PricedCart): PromotionPreview {
  const { candidate, others } = input;
  const applied = cart.discounts.some((item) => item.promotionId === candidate.rule.id);
  const other =
    others.find(({ rule }) => cart.discounts.some((item) => item.promotionId === rule.id)) ?? null;
  const rejected =
    cart.couponOutcome.kind === "rejected"
      ? cart.couponOutcome.error.reason
      : (cart.rejectedAutomatic.find((item) => item.promotionId === candidate.rule.id)?.reason ??
        null);
  return { charged: cart.total, applied, other, reason: applied ? null : rejected };
}

/**
 * ما سيدفعه عميل يؤهله العرض عن منتج واحد بلا إضافات، بمحرك التسعير نفسه الذي يكتب الطلب (`priceCart`)،
 * مع العروض التلقائية الأخرى: أيها يغلب، وأيها يُجمع. للمعاينة في اللوحة قبل الحفظ.
 */
export function previewPromotion(input: PromotionPreviewInput): PromotionPreview {
  const { candidate, others, policy } = input;
  const isCoupon = candidate.rule.code !== null;
  const priced = priceCart({
    lines: [listingLine(input.product)],
    automatic: isCoupon ? others : [...others, candidate],
    coupon: isCoupon ? candidate : null,
    vatRate: policy.vatRate,
    now: input.at,
    standing: candidate.rule.audience === "existing_customer" ? "existing" : "new",
    activeMember: candidate.rule.audience === "active_member",
  });
  if (!priced.ok) {
    return { charged: null, applied: false, other: null, reason: priced.error.reason };
  }
  return outcomeOf(input, priced.value);
}
