import type { DomainError } from "../../errors";
import { ok, type Result } from "../../result";
import type { MembershipStartRule } from "../lifecycle";
import { priceCart, validateCart, type CouponOutcome, type PricedCart } from "../pricing";
import { checkoutBlockers, type UndecidedPolicy } from "./commerce-policy";
import { couponFieldError, unknownCouponError, type OrderFacts } from "./order-draft";

/** حقائق عرض السعر: قبل معرفة المشتري، فلا اسم ولا جوال ولا مكانة ولا طلبات معلّقة. */
export type QuoteFacts = Omit<OrderFacts, "buyer" | "customer" | "maxPendingOrders" | "locale"> & {
  /** صاحب الجلسة الموثقة عضو باشتراك ساري: يرى سعر الأعضاء الذي سيُعاد فحصه عند الطلب (القرار 181). */
  readonly activeMember?: boolean;
};

export type Quote = PricedCart & {
  /** السياسات غير المحسومة: تُعرض فتقرر الصفحة «غير متاح»، ولا تُرجَع خطأً هنا. */
  readonly blockers: readonly UndecidedPolicy[];
  /**
   * خطأ الكوبون على حقله، والسعر المعروض بلا خصمه. السبب `promotion.audience_unverified`
   * ليس رفضًا نهائيًا: الأهلية تُتحقق عند التأكيد بالمكانة الحقيقية.
   */
  readonly couponError: DomainError | null;
  /** القاعدة التي ستُختم على سطر الاشتراك، وnull لغيره أو ما دامت غير محسومة. */
  readonly membershipStartRule: MembershipStartRule | null;
  /** طُبّق سعر الأعضاء: يسري لجوال صاحب الجلسة وحده (القرار 181). */
  readonly memberPriceApplied: boolean;
};

function couponErrorOf(facts: QuoteFacts, outcome: CouponOutcome): DomainError | null {
  if (facts.coupon.kind === "unknown_code") {
    return unknownCouponError();
  }
  return outcome.kind === "rejected" ? couponFieldError("validation", outcome.error) : null;
}

/**
 * عرض السعر قبل الجوال: المكانة `unknown`، فالعرض المقيَّد بجمهور أو بحد للعميل لا يُطبَّق
 * ويُعلَّم `promotion.audience_unverified`. يستعمل محرك التسعير نفسه الذي يكتب الطلب.
 */
export function buildQuote(facts: QuoteFacts): Result<Quote, DomainError> {
  const lines = validateCart(facts);
  if (!lines.ok) {
    return lines;
  }
  const priced = priceCart({
    lines: lines.value,
    automatic: facts.automatic,
    coupon: facts.coupon.kind === "found" ? facts.coupon.candidate : null,
    vatRate: facts.policy.vatRate,
    now: facts.now,
    standing: "unknown",
    activeMember: facts.activeMember ?? false,
  });
  if (!priced.ok) {
    return priced;
  }
  const memberOffers = new Set(
    facts.automatic
      .filter(({ rule }) => rule.audience === "active_member")
      .map(({ rule }) => rule.id),
  );
  const isMembership = facts.primary.kind === "membership";
  return ok({
    ...priced.value,
    blockers: checkoutBlockers(facts.policy, facts.primary.kind),
    couponError: couponErrorOf(facts, priced.value.couponOutcome),
    membershipStartRule: isMembership ? facts.policy.membershipStartRule : null,
    memberPriceApplied: priced.value.discounts.some((item) => memberOffers.has(item.promotionId)),
  });
}
