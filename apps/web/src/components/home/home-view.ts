import type { PlanView } from "@/components/plans/plan-view";
import type { MembershipPlan, SettingValues } from "@masar/domain";
import { formatDate } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { formatNumber, moneyParts, type MoneyParts } from "@/i18n/format";
import type { Locale } from "@/i18n/locales";

/** شارة العرض فوق صورة الواجهة: مكافأة الاشتراك الأوفر شهريًا كما في الكتالوج (محسوبة، لا مكتوبة). */
export interface OfferView {
  readonly title: string;
  readonly line: string;
}

export function offerView(
  plans: readonly PlanView[],
  dictionary: Dictionary,
): OfferView | undefined {
  const best = plans.find((plan) => plan.isBestValue && plan.bonusText !== undefined);
  if (best?.bonusText === undefined) {
    return undefined;
  }
  return { title: best.bonusText, line: fill(dictionary.hero.offerWith, { term: best.term }) };
}

/** أقصر مدة مدفوعة تُعرض في الرئيسية حين تكثر العضويات؛ الأقصر منها في صفحة العضويات. */
const HOME_MIN_PAID_MONTHS = 3;
const HOME_MAX_PLANS = 3;

/** عضويات الرئيسية (القرار 175): كلها حتى ثلاث، وبعدها مدد ثلاثة أشهر فأكثر وحدها. */
export function homePlans(plans: readonly PlanView[]): readonly PlanView[] {
  if (plans.length <= HOME_MAX_PLANS) {
    return plans;
  }
  const long = plans.filter((plan) => plan.paidMonths >= HOME_MIN_PAID_MONTHS);
  return long.length === 0 ? plans : long;
}

/** أقل سعر معروض الآن (المحصَّل مع العرض التلقائي إن سرى)، لسطر «تبدأ العضويات من» في الواجهة. */
export function lowestPrice(
  plans: readonly Pick<MembershipPlan, "price">[],
  locale: Locale,
): MoneyParts | undefined {
  const [first, ...rest] = plans.map((plan) => plan.price);
  if (first === undefined) {
    return undefined;
  }
  const lowest = rest.reduce(
    (low, next) => (next.amountMinor < low.amountMinor ? next : low),
    first,
  );
  return moneyParts(lowest, locale);
}

/** تقييم Google بأرقامه ومصدره وتاريخ قراءته، من إعداد `club.rating`. */
export interface RatingView {
  readonly value: string;
  readonly outOf: number;
  /** عدد المراجعات رقمًا منسّقًا: «1,841». */
  readonly countValue: string;
  readonly count: string;
  readonly source: string;
  /** تاريخ القراءة مكتوبًا، لسطر مصدر الأرقام. */
  readonly date: string;
}

const RATING_OUT_OF = 5;

/** null حتى يدخل المالك القيمة وعدد المراجعات وتاريخ القراءة ويفعّل العرض: لا رقم بلا مصدره وتاريخه. */
export function ratingView(
  rating: SettingValues["club.rating"],
  dictionary: Dictionary,
  locale: Locale,
): RatingView | null {
  if (!rating.show || rating.value === "" || rating.count === "" || rating.asOf === "") {
    return null;
  }
  const { reviews } = dictionary;
  const date = formatDate(rating.asOf, locale);
  const countValue = formatNumber(Number(rating.count));
  return {
    value: rating.value,
    outOf: RATING_OUT_OF,
    countValue,
    count: fill(reviews.ratingCount, { count: countValue }),
    source: fill(reviews.ratingSource, { date }),
    date,
  };
}
