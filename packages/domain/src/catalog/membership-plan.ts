import type { MembershipStartRule } from "../commerce/lifecycle";
import { DomainError } from "../errors";
import { money, type Money } from "../money";

export interface LocalizedText {
  readonly ar: string;
  readonly en: string;
}

/**
 * خصم معروض على سعر القائمة (القرار 167): سعر النسخة السارية قبل العرض التلقائي الذي يطبّقه محرك
 * التسعير نفسه، واسم ذلك العرض ونهايته الحقيقية. لا رقم يُكتب يدويًا هنا.
 */
export interface PriceDiscount {
  /** سعر النسخة السارية (`product_versions.price_minor`) شامل الضريبة: ما يُشطب. */
  readonly listPrice: Money;
  readonly promotionName: LocalizedText;
  /** نهاية العرض غير المشمولة، أو null لعرض بلا نهاية. */
  readonly endsAt: Date | null;
}

/** باقة اشتراك كما تُعرض للبيع الآن: هوية المنتج مع نسخة تسعيره السارية. */
export interface MembershipPlan {
  readonly slug: string;
  readonly name: LocalizedText;
  /** اسم الفئة التسويقي («رحلة الأبطال») من `products.tier_*`؛ null لباقة بلا اسم فئة. */
  readonly tier: LocalizedText | null;
  readonly summary: LocalizedText;
  /**
   * السعر الإجمالي شامل الضريبة **كما يُحصَّل الآن**: سعر النسخة السارية، أو ما يحسبه عرض السعر
   * (`buildQuote`) لزائر مجهول يشتري هذه الباقة وحدها حين يسري عليها عرض تلقائي. كل رقم مشتق (الشهري
   * واليومي والأوفر والدفعات) يُحسب منه.
   */
  readonly price: Money;
  /** حاضر فقط حين يخفض عرض تلقائي سعر القائمة الآن؛ فيه السعر المشطوب. */
  readonly discount?: PriceDiscount;
  readonly paidMonths: number;
  /** أشهر مجانية فوق المدة المدفوعة */
  readonly bonusMonths: number;
  readonly benefits: readonly LocalizedText[];
}

/**
 * تذكرة دخول بالأيام (يوم أو أسبوع، القرار 174) كما تُعرض للبيع الآن. نوع مستقل عن `MembershipPlan`:
 * لا شهر لها، فلا تدخل في أي حساب شهري أو مقارنة أو «الأوفر».
 */
export interface MembershipPass {
  readonly slug: string;
  readonly name: LocalizedText;
  readonly summary: LocalizedText;
  /** السعر شامل الضريبة كما يُحصَّل الآن. */
  readonly price: Money;
  readonly discount?: PriceDiscount;
  readonly paidDays: number;
  readonly benefits: readonly LocalizedText[];
  /** قاعدة بدء اشتراكات النادي الآن، وnull ما لم يحسمها المالك: منها يُعرف آخر يوم صالح قبل الشراء. */
  readonly startRule: MembershipStartRule | null;
}

/** المدة التي يحصل عليها المشترك فعلًا: المدفوعة مع المجانية. */
export function totalMonths(plan: Pick<MembershipPlan, "paidMonths" | "bonusMonths">): number {
  return plan.paidMonths + plan.bonusMonths;
}

/** عدد الهللات في الريال. */
export const MINOR_PER_MAJOR = 100;

function assertPositiveDuration(months: number): void {
  if (!Number.isInteger(months) || months <= 0) {
    throw new DomainError("invariant", "plan.duration_not_positive");
  }
}

/**
 * تكلفة الشهر التقريبية على كامل المدة، مقرَّبة لأقرب ريال **مرة واحدة** من السعر والمدة.
 * للمقارنة والعرض «ما يعادل …» فقط، ولا يُحصَّل بها.
 */
export function approximateMonthlyCost(plan: MembershipPlan): Money {
  const months = totalMonths(plan);
  assertPositiveDuration(months);
  const wholeRiyals = Math.round(plan.price.amountMinor / (months * MINOR_PER_MAJOR));
  return money(wholeRiyals * MINOR_PER_MAJOR, plan.price.currency);
}

/**
 * هل الباقة الأولى أقل تكلفة شهريًا من الثانية؟ مقارنة صحيحة بالضرب التبادلي (بلا قسمة ولا تقريب):
 * سعر‌أ ÷ مدة‌أ < سعر‌ب ÷ مدة‌ب ⇔ سعر‌أ × مدة‌ب < سعر‌ب × مدة‌أ. عند التعادل تُقدَّم الأطول مدة.
 */
function isBetterValue(candidate: MembershipPlan, current: MembershipPlan): boolean {
  const candidateMonths = totalMonths(candidate);
  const currentMonths = totalMonths(current);
  assertPositiveDuration(candidateMonths);
  assertPositiveDuration(currentMonths);
  const difference =
    candidate.price.amountMinor * currentMonths - current.price.amountMinor * candidateMonths;
  return difference < 0 || (difference === 0 && candidateMonths > currentMonths);
}

/**
 * الباقة الأقل تكلفة شهريًا على كامل مدتها: حقيقة محسوبة لا رأي تسويقي.
 * تُعرض مختارة افتراضيًا وتُعلَّم «الأقل تكلفة شهريًا».
 */
export function bestValuePlan(plans: readonly MembershipPlan[]): MembershipPlan | undefined {
  return plans.reduce<MembershipPlan | undefined>(
    (best, plan) => (best === undefined || isBetterValue(plan, best) ? plan : best),
    undefined,
  );
}

function benefitKey(benefit: LocalizedText): string {
  return JSON.stringify([benefit.ar, benefit.en]);
}

/**
 * المزايا المشتركة حين تشمل كل الباقات المعروضة المزايا نفسها تمامًا (بأي ترتيب)، وإلا undefined.
 * الواجهة تختصر بها («يشمل جميع مرافق النادي») بدل تكرار القائمة نفسها في كل باقة؛ حقيقة محسوبة
 * من الكتالوج لا افتراض، فإن اختلفت باقة واحدة عادت القوائم المفصّلة.
 */
export function sharedBenefits(
  plans: readonly Pick<MembershipPlan, "benefits">[],
): readonly LocalizedText[] | undefined {
  const [first, ...rest] = plans;
  if (first === undefined || first.benefits.length === 0) {
    return undefined;
  }
  const keys = new Set(first.benefits.map(benefitKey));
  const same = rest.every(
    (plan) =>
      plan.benefits.length === keys.size &&
      new Set(plan.benefits.map(benefitKey)).size === keys.size &&
      plan.benefits.every((benefit) => keys.has(benefitKey(benefit))),
  );
  return same && keys.size === first.benefits.length ? first.benefits : undefined;
}
