import type { PlanAddonOption } from "@masar/db";
import { MEMBERS_ONLY_REASON, type Quote } from "@masar/domain";
import { defaultDictionary } from "@/i18n/dictionaries";
import { moneyParts, type MoneyParts } from "@/i18n/format";
import type { Locale } from "@/i18n/locales";
import {
  lineValidityText,
  startRuleText,
  toDiscountView,
  toLineView,
  toTotalsView,
  type DiscountView,
  type LineView,
  type TotalsView,
} from "./checkout-view";
import { errorText } from "./error-text";

/** الكوبون المقيَّد بجمهور لا يُحسم قبل الجوال: رسالة إعلامية لا تمنع الطلب. */
const UNVERIFIED = "promotion.audience_unverified";

export interface QuoteView {
  readonly lines: readonly LineView[];
  readonly discounts: readonly DiscountView[];
  readonly totals: TotalsView;
  readonly startRule: string | undefined;
  /** آخر يوم صالح للتذكرة إن كانت في السلة وكان معلومًا. */
  readonly passValidity: string | undefined;
  /** ملاحظات تُذكر قبل الإرسال: الكوبون الذي غلبه عرض أوفر، والأهلية التي تُتحقق عند التأكيد. */
  readonly notes: readonly string[];
  /** شروط باقة الخدمة (الجلسات ومدتها والصلاحية)، وغائبة لغيرها. */
  readonly terms?: readonly string[];
}

export interface CouponMessage {
  readonly text: string;
  /** خطأ نهائي: لا طلب حتى يُزال الكوبون أو يُصحَّح. */
  readonly blocking: boolean;
}

export interface AddonChoice {
  readonly slug: string;
  readonly name: string;
  readonly price: MoneyParts;
  readonly checked: boolean;
}

function quoteNotes(quote: Quote, locale: Locale): string[] {
  const { couponNotCombinable, eligibilityAtConfirm } = defaultDictionary(locale).checkout.summary;
  const notes: string[] = [];
  if (quote.couponOutcome.kind === "not_combinable") {
    notes.push(couponNotCombinable);
  }
  if (quote.rejectedAutomatic.some((rejected) => rejected.reason === UNVERIFIED)) {
    notes.push(eligibilityAtConfirm);
  }
  const { memberApplied, memberSignIn } = defaultDictionary(locale).serviceSales.checkout;
  if (quote.memberPriceApplied) {
    notes.push(memberApplied);
  }
  if (quote.rejectedAutomatic.some((rejected) => rejected.reason === MEMBERS_ONLY_REASON)) {
    notes.push(memberSignIn);
  }
  return notes;
}

/** ملخص الطلب قبل الجوال: السطور بسعر القائمة، ثم الخصومات بأسمائها، ثم الإجمالي وضريبته. */
export function toQuoteView(quote: Quote, locale: Locale, now = new Date()): QuoteView {
  const [primary] = quote.lines;
  return {
    lines: quote.lines.map((line) => toLineView(line, locale)),
    discounts: quote.discounts.map((discount) => toDiscountView(discount, locale)),
    totals: toTotalsView({ ...quote, vatRateBps: quote.vatRate }, locale),
    startRule: startRuleText(primary, quote.membershipStartRule, locale),
    passValidity:
      primary === undefined
        ? undefined
        : lineValidityText(primary, quote.membershipStartRule, locale, now),
    notes: quoteNotes(quote, locale),
  };
}

/** رسالة حقل الكوبون، أو غائبة إن لم يكن فيه خطأ. */
export function couponMessage(quote: Quote, locale: Locale): CouponMessage | undefined {
  const error = quote.couponError;
  if (error === null) {
    return undefined;
  }
  return {
    text: errorText(error.reason, { checkout: defaultDictionary(locale).checkout }),
    blocking: error.reason !== UNVERIFIED,
  };
}

/** خانات الإضافات بسعر القائمة، والمختار منها معلَّم. */
export function addonChoices(
  addons: readonly PlanAddonOption[],
  selected: readonly string[],
  locale: Locale,
): AddonChoice[] {
  return addons.map((addon) => ({
    slug: addon.slug,
    name: addon.name[locale],
    price: moneyParts(addon.listPrice, locale),
    checked: selected.includes(addon.slug),
  }));
}
