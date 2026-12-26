import type { LocalizedText } from "../../catalog/membership-plan";
import { DomainError } from "../../errors";
import type { Money } from "../../money";
import { err, ok, type Result } from "../../result";
import type { CouponCode } from "./coupon-code";
import type { BasisPoints } from "./vat";

/** `paused`: أوقفه الموظف مؤقتًا (يُفعَّل من جديد)، غير المسودة التي لم تُفعَّل قط. */
export const PROMOTION_STATUSES = ["draft", "active", "paused", "archived"] as const;
export type PromotionStatus = (typeof PROMOTION_STATUSES)[number];
/** `active_member`: من ثبت جواله بجلسة حسابه وله اشتراك ساري في الموقع (القرار 181). */
export type PromotionAudience = "anyone" | "new_customer" | "existing_customer" | "active_member";

export type PromotionDiscount =
  | { readonly kind: "percentage"; readonly rate: BasisPoints }
  | {
      readonly kind: "fixed_amount";
      readonly amount: Money;
      /**
       * سعر العرض النهائي كما كتبه المالك لمنتج واحد (القرار 174). وجوده يجعل الخصم = سعر الكتالوج الحالي
       * ناقص هذا السعر عند كل تسعير، فيبقى السعر النهائي كما كُتب ولو تغيّر سعر الكتالوج، ولا ينطبق العرض
       * إن نزل سعر الكتالوج إليه أو دونه. `amount` معه هو الخصم المشتق لحظة الحفظ.
       */
      readonly finalPrice?: Money;
    };

export type PromotionScope =
  | { readonly kind: "all_products" }
  | { readonly kind: "listed_products"; readonly productIds: readonly string[] };

/** عرض تلقائي (`code` فارغ) أو كوبون، كما في صف `promotions` وروابط منتجاته. */
export interface PromotionRule {
  readonly id: string;
  readonly code: CouponCode | null;
  readonly name: LocalizedText;
  readonly status: PromotionStatus;
  readonly discount: PromotionDiscount;
  readonly audience: PromotionAudience;
  readonly scope: PromotionScope;
  readonly stackable: boolean;
  readonly startsAt: Date;
  /** نهاية غير مشمولة: النافذة `[startsAt, endsAt)`. */
  readonly endsAt: Date | null;
  readonly maxRedemptions: number | null;
  readonly maxRedemptionsPerCustomer: number | null;
}

/** العرض مع استخداماته النشطة المعدودة تحت القفل (إجمالًا ولهذا العميل). */
export interface PromotionCandidate {
  readonly rule: PromotionRule;
  readonly usage: { readonly total: number; readonly byCustomer: number };
}

/**
 * مكانة العميل: `unknown` قبل معرفة الجوال (عرض السعر)، فلا يُطبَّق عليه عرض مقيَّد بجمهور أو بحد للعميل.
 */
export type CustomerStanding = "new" | "existing" | "unknown";

export interface PromotionContext {
  readonly now: Date;
  readonly standing: CustomerStanding;
  /** أثبت جواله بجلسة وله اشتراك ساري. غيابه لا: عرض الأعضاء لا يُمنح بالشك (القرار 181). */
  readonly activeMember?: boolean;
}

type Check = Result<true, DomainError>;

const PASS: Check = ok(true);

function reject(reason: string): Check {
  return err(new DomainError("conflict", reason));
}

/** هل يقع منتج من السلة في نطاق العرض؟ نطاق قائمة بلا منتجات لا ينطبق على شيء. */
export function isInScope(scope: PromotionScope, productId: string): boolean {
  return scope.kind === "all_products" || scope.productIds.includes(productId);
}

/**
 * نطاق العرض على سطر بنوعه (القرار 173): «كل المنتجات» كُتبت للاشتراكات وما معها، فلا تشمل الخدمة.
 * الخدمة لا يخصمها إلا عرض يسمّيها في قائمته.
 */
export function coversLine(
  scope: PromotionScope,
  line: { readonly productId: string; readonly kind: string },
): boolean {
  return scope.kind === "all_products"
    ? line.kind !== "service"
    : scope.productIds.includes(line.productId);
}

function checkTiming(rule: PromotionRule, now: Date): Check {
  if (rule.status !== "active") {
    return reject("promotion.inactive");
  }
  if (now.getTime() < rule.startsAt.getTime()) {
    return reject("promotion.not_started");
  }
  if (rule.endsAt !== null && rule.endsAt.getTime() <= now.getTime()) {
    return reject("promotion.ended");
  }
  return PASS;
}

const AUDIENCE_STANDING: Record<
  Exclude<PromotionAudience, "anyone" | "active_member">,
  CustomerStanding
> = {
  new_customer: "new",
  existing_customer: "existing",
};

export const MEMBERS_ONLY_REASON = "promotion.members_only";

function checkAudience(rule: PromotionRule, ctx: PromotionContext): Check {
  const { standing } = ctx;
  if (rule.audience === "active_member") {
    return ctx.activeMember === true ? PASS : reject(MEMBERS_ONLY_REASON);
  }
  const restricted = rule.audience !== "anyone" || rule.maxRedemptionsPerCustomer !== null;
  if (standing === "unknown" && restricted) {
    return reject("promotion.audience_unverified");
  }
  if (rule.audience !== "anyone" && AUDIENCE_STANDING[rule.audience] !== standing) {
    return reject("promotion.audience_mismatch");
  }
  return PASS;
}

function reachedLimit(used: number, limit: number | null): boolean {
  return limit !== null && used >= limit;
}

function checkUsage(candidate: PromotionCandidate): Check {
  const { rule, usage } = candidate;
  if (reachedLimit(usage.total, rule.maxRedemptions)) {
    return reject("promotion.exhausted");
  }
  if (reachedLimit(usage.byCustomer, rule.maxRedemptionsPerCustomer)) {
    return reject("promotion.customer_limit_reached");
  }
  return PASS;
}

/**
 * أهلية العرض بترتيب ثابت: الحالة، ثم النافذة، ثم النطاق، ثم الجمهور، ثم الحد الكلي، ثم حد العميل.
 * أول سبب رفض يُرجَع بصنف conflict.
 */
export function checkPromotion(
  candidate: PromotionCandidate,
  lines: readonly { readonly productId: string; readonly kind: string }[],
  ctx: PromotionContext,
): Check {
  const { rule } = candidate;
  const timing = checkTiming(rule, ctx.now);
  if (!timing.ok) {
    return timing;
  }
  if (!lines.some((line) => coversLine(rule.scope, line))) {
    return reject("promotion.not_applicable");
  }
  const audience = checkAudience(rule, ctx);
  return audience.ok ? checkUsage(candidate) : audience;
}
