import type { PlanView } from "@/components/plans/plan-view";
import {
  approximateMonthlyCost,
  bestValuePlan,
  type MembershipPlan,
  type SettingValues,
} from "@masar/domain";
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

/** مدد الرئيسية: الشهر (طلب المالك 2026-12-27) وثلاثة أشهر فأكثر، أربع بطاقات على الأكثر. */
const HOME_MONTH = 1;
const HOME_MIN_LONG_MONTHS = 3;
const HOME_MAX_PLANS = 4;
/** ما زاد يسقط من الوسط: تبقى أقصر مدتين وأطولها. */
const HOME_KEPT_SHORTEST = 2;

/**
 * عضويات الرئيسية (القراران 175 و186)، بترتيبها من الأقصر. اليوم والأسبوع وما بين الشهر والثلاثة في صفحة العضويات.
 * تُختار قبل حساب النصوص: المقارنة و«تبدأ العضويات من» لا تشيران إلى اشتراك لا يراه الزائر في الصفحة.
 */
export function homePlans<Plan extends Pick<MembershipPlan, "paidMonths">>(
  plans: readonly Plan[],
): readonly Plan[] {
  if (plans.length <= HOME_MAX_PLANS) {
    return plans;
  }
  const shown = plans.filter(
    ({ paidMonths }) => paidMonths === HOME_MONTH || paidMonths >= HOME_MIN_LONG_MONTHS,
  );
  const extra = Math.max(shown.length - HOME_MAX_PLANS, 0);
  return shown.length === 0
    ? plans
    : shown.filter((_, index) => index < HOME_KEPT_SHORTEST || index >= HOME_KEPT_SHORTEST + extra);
}

/** «الأكثر قيمة» وعد عن كل العضويات: لا يوضع على بطاقة في الرئيسية وفي صفحة العضويات أوفر منها. */
export function honestBestValue(
  views: readonly PlanView[],
  all: readonly MembershipPlan[],
): readonly PlanView[] {
  const best = bestValuePlan(all)?.slug;
  return views.map((view) =>
    view.isBestValue && view.slug !== best ? { ...view, isBestValue: false } : view,
  );
}

/** أقل سعر معروض الآن (المحصَّل مع العرض التلقائي إن سرى). */
function lowestPrice(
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

/** سطر السعر في الواجهة: السنوي بما يعادله شهريًا وإجماليه معًا، وإلا أقل سعر معروض (القرار 202). */
export type HeroPrice =
  | { readonly kind: "annual"; readonly monthly: MoneyParts; readonly total: MoneyParts }
  | { readonly kind: "from"; readonly price: MoneyParts };

const ANNUAL_MONTHS = 12;

export function heroPrice(plans: readonly MembershipPlan[], locale: Locale): HeroPrice | undefined {
  const annual = plans.find((plan) => plan.paidMonths === ANNUAL_MONTHS);
  if (annual !== undefined) {
    return {
      kind: "annual",
      monthly: moneyParts(approximateMonthlyCost(annual), locale),
      total: moneyParts(annual.price, locale),
    };
  }
  const price = lowestPrice(plans, locale);
  return price === undefined ? undefined : { kind: "from", price };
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
