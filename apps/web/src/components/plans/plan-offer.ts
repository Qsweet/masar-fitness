import type { CountdownParts, MembershipPlan } from "@masar/domain";
import { CLUB_TIME_ZONE } from "@/config/site-settings/club";
import { countText, type CountForms } from "@/i18n/count";
import { formatDateTime } from "@/i18n/dates";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { formatList, moneyParts, type MoneyParts } from "@/i18n/format";
import type { Locale } from "@/i18n/locales";

/** نصوص العدّاد كما يحتاجها مكوّن المتصفح: لا قاموس كامل في حمولة الصفحة. */
export interface OfferTimerLabels {
  /** «المتبقي على نهاية العرض» */
  readonly remaining: string;
  readonly units: Readonly<Record<keyof CountdownParts, string>>;
  readonly forms: Readonly<Record<"days" | "hours" | "minutes", CountForms>>;
  readonly lessThanMinute: string;
}

/** ما يحتاجه المتصفح ليُنهي العرض في موعده: النهاية المخزَّنة ولحظة رسم الخادم. */
export interface OfferExpiryView {
  readonly endsAtMs: number;
  readonly renderedAtMs: number;
}

/**
 * عدّاد نهاية العرض (القرار 167): الهدف `endsAt` المخزَّن للعرض التلقائي نفسه. لا مؤقت لكل زائر ولا
 * تمديد. الخانات تُرسم بعد الترطيب وحده؛ الخادم يرسم سطر التاريخ الثابت.
 */
export interface OfferTimerView extends OfferExpiryView {
  /** «ينتهي في 5 يناير 2027، 9:00 م بتوقيت الرياض»: النص الثابت الذي يعمل بلا JavaScript. */
  readonly endsText: string;
  readonly locale: Locale;
  readonly labels: OfferTimerLabels;
}

/**
 * «الآن» بساعة الخادم كما يقدّرها المتصفح: لحظة رسم الخادم مضافًا إليها ما مضى منذ الترطيب (بساعة رتيبة
 * لا تتأثر بضبط ساعة الجهاز)، ولا تقل عن ساعة الجهاز. التقدير لا يسبق ساعة الخادم إلا إن كانت ساعة
 * الجهاز متقدمة، فيُنهي العرض مبكرًا (الاتجاه الآمن)؛ وساعة جهاز متأخرة لا تمدّه.
 */
export function authoritativeNow(
  renderedAtMs: number,
  clientNowMs: number,
  elapsedMs: number,
): number {
  return Math.max(clientNowMs, renderedAtMs + Math.max(0, elapsedMs));
}

/** السعر المشطوب جاهزًا للرسم، بنصوصه. حاضر فقط حين يخفض عرض تلقائي سعر القائمة الآن. */
export interface PlanOfferView {
  readonly listPrice: MoneyParts;
  readonly promotionName: string;
  /** «بدل» الظاهرة، و«السعر قبل الخصم» و«السعر الآن» لقارئ الشاشة. */
  readonly labels: { readonly was: string; readonly before: string; readonly now: string };
  /** غائب لعرض بلا نهاية: لا عدّاد ولا تاريخ. */
  readonly timer: OfferTimerView | undefined;
}

/** «ينتهي في {date} بتوقيت الرياض» بلحظة النهاية الحقيقية على ساعة النادي. */
export function offerEndsText(endsAt: Date, locale: Locale): string {
  const { plans } = defaultDictionary(locale);
  const date = formatDateTime(endsAt, CLUB_TIME_ZONE, locale);
  return `${fill(plans.offerEndsAt, { date })} ${plans.offerTimeZone}`;
}

function timerView(endsAt: Date, now: Date, locale: Locale): OfferTimerView {
  const { plans, days } = defaultDictionary(locale);
  return {
    endsAtMs: endsAt.getTime(),
    renderedAtMs: now.getTime(),
    endsText: offerEndsText(endsAt, locale),
    locale,
    labels: {
      remaining: plans.offerRemaining,
      units: plans.offerUnits,
      forms: { days, hours: plans.offerHours, minutes: plans.offerMinutes },
      lessThanMinute: plans.offerLessThanMinute,
    },
  };
}

/** نموذج عرض الخصم من الباقة المسعَّرة، أو غائب بلا خصم (فلا يتغير شيء في الصفحة). */
export function planOfferView(
  plan: Pick<MembershipPlan, "discount">,
  locale: Locale,
  now: Date,
): PlanOfferView | undefined {
  const { discount } = plan;
  if (discount === undefined) {
    return undefined;
  }
  const { plans } = defaultDictionary(locale);
  return {
    listPrice: moneyParts(discount.listPrice, locale),
    promotionName: discount.promotionName[locale],
    labels: { was: plans.offerWas, before: plans.priceBefore, now: plans.priceNow },
    timer: discount.endsAt === null ? undefined : timerView(discount.endsAt, now, locale),
  };
}

/**
 * المتبقي مقروءًا بأكبر وحدتين بلا ثوانٍ («يومان و5 ساعات»)، فلا يتغير أكثر من مرة في الدقيقة. أقل من
 * دقيقة: «أقل من دقيقة». صيغ العدد من القاموس بالمساعد نفسه (`countText`).
 */
export function remainingText(
  parts: CountdownParts,
  labels: OfferTimerLabels,
  locale: Locale,
): string {
  const pieces = (["days", "hours", "minutes"] as const)
    .filter((unit) => parts[unit] > 0)
    .slice(0, 2)
    .map((unit) => countText(parts[unit], labels.forms[unit]));
  return pieces.length === 0 ? labels.lessThanMinute : formatList(pieces, locale);
}

/** الخانات المرئية: الثواني في الساعة الأخيرة وحدها، واليوم يسقط حين يصير صفرًا. */
export function timerUnits(parts: CountdownParts): readonly (keyof CountdownParts)[] {
  if (parts.days > 0) {
    return ["days", "hours", "minutes"];
  }
  return parts.hours > 0 ? ["hours", "minutes"] : ["minutes", "seconds"];
}
