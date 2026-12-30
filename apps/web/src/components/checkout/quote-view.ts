import type { PlanAddonOption } from "@masar/db";
import { MEMBERS_ONLY_REASON, type Quote } from "@masar/domain";
import { memberSignInPath } from "@/config/routes";
import { defaultDictionary } from "@/i18n/dictionaries";
import { moneyParts, type MoneyParts } from "@/i18n/format";
import { localizedPath, type Locale } from "@/i18n/locales";
import type { CheckoutViewer } from "@/server/checkout/quote";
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
  /** لباقة لها سعر مشتركين لم يُطبَّق: دعوة للدخول، أو سبب عدم ظهوره لمن دخل. */
  readonly member?: MemberHint | null;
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
  const { memberApplied } = defaultDictionary(locale).serviceSales.checkout;
  if (quote.memberPriceApplied) {
    notes.push(memberApplied);
  }
  return notes;
}

export interface MemberHint {
  readonly text: string;
  readonly link: { readonly href: string; readonly label: string } | null;
}

/** أين سعر المشتركين (القرار 219)؟ null حين طُبّق أو لا سعر مشتركين لهذه الباقة. */
export function memberHint(
  quote: Quote,
  viewer: CheckoutViewer,
  slug: string,
  locale: Locale,
): MemberHint | null {
  if (!quote.rejectedAutomatic.some((rejected) => rejected.reason === MEMBERS_ONLY_REASON)) {
    return null;
  }
  const { memberSignIn, memberSignInAction, notMember, memberUnknown } =
    defaultDictionary(locale).serviceSales.checkout;
  if (viewer !== "guest") {
    return { text: viewer === "unknown" ? memberUnknown : notMember, link: null };
  }
  const href = localizedPath(locale, memberSignInPath(slug));
  return { text: memberSignIn, link: { href, label: memberSignInAction } };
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
