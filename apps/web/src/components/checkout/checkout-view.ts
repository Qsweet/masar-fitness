import type { LocalizedText, MembershipStartRule, Money } from "@masar/domain";
import { passValidityText } from "@/components/plans/pass-validity";
import { durationText } from "@/components/plans/plan-view";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { formatPassDays, moneyParts, type MoneyParts } from "@/i18n/format";
import type { Locale } from "@/i18n/locales";

/**
 * أجزاء العرض المشتركة بين ملخص الشراء ومراجعة الطلب. كل نص ورقم يُحسب هنا على الخادم
 * من السطور المسعَّرة (لا يُحسب سعر في الواجهة)، والمكوّنات تعرض فقط.
 */

/** نسبة الضريبة بنقاط الأساس: 100 نقطة = 1%. للعرض فقط، لا حساب مالي. */
const BASIS_POINTS_PER_PERCENT = 100;
const MAX_RATE_DIGITS = 2;
/** الأرقام لاتينية في اللغتين (القرار 15). */
const NUMBER_LOCALE = "en-US";

/** سطر مسعَّر كما يأتي من عرض السعر أو من لقطة الطلب. */
export interface LineSource {
  readonly slug: string;
  readonly name: LocalizedText;
  readonly paidMonths: number | null;
  /** أيام تذكرة اليوم أو الأسبوع؛ null لباقات الأشهر ولغير الاشتراك. */
  readonly paidDays: number | null;
  readonly bonusMonths: number;
  readonly listPrice: Money;
}

export interface LineView {
  readonly key: string;
  readonly name: string;
  /** المدة للاشتراك، وغائبة للإضافة. */
  readonly detail: string | undefined;
  readonly price: MoneyParts;
}

export interface DiscountSource {
  readonly code: string | null;
  readonly name: LocalizedText;
  readonly sequence: number;
  readonly amount: Money;
}

export interface DiscountView {
  readonly key: string;
  readonly name: string;
  /** «كوبون DEMO10» للكوبون، وغائب للعرض التلقائي. */
  readonly code: string | undefined;
  readonly amount: MoneyParts;
}

export interface TotalsSource {
  readonly subtotal: Money;
  readonly discount: Money;
  readonly total: Money;
  readonly vat: Money;
  readonly vatRateBps: number;
}

export interface TotalsView {
  readonly subtotal: MoneyParts;
  readonly discount: MoneyParts | undefined;
  readonly total: MoneyParts;
  readonly vatLabel: string;
  readonly vat: MoneyParts;
}

/** مدة السطر: أيام التذكرة أو أشهر الباقة، وغائبة لما لا مدة له. */
function lineDetail(line: LineSource, locale: Locale): string | undefined {
  if (line.paidDays !== null) {
    return formatPassDays(line.paidDays, locale);
  }
  return line.paidMonths === null
    ? undefined
    : durationText({ paidMonths: line.paidMonths, bonusMonths: line.bonusMonths }, locale);
}

export function toLineView(line: LineSource, locale: Locale): LineView {
  const name = line.name[locale];
  const detail = lineDetail(line, locale);
  return {
    key: line.slug,
    name,
    // باقة اسمها مدتها («6 أشهر»): لا يُكتب السطر مرتين
    detail: detail === name.trim() ? undefined : detail,
    price: moneyParts(line.listPrice, locale),
  };
}

export function toDiscountView(discount: DiscountSource, locale: Locale): DiscountView {
  const { couponDiscount } = defaultDictionary(locale).checkout.summary;
  return {
    key: String(discount.sequence),
    name: discount.name[locale],
    code: discount.code === null ? undefined : fill(couponDiscount, { code: discount.code }),
    amount: moneyParts(discount.amount, locale),
  };
}

export function formatVatRate(vatRateBps: number): string {
  return new Intl.NumberFormat(NUMBER_LOCALE, { maximumFractionDigits: MAX_RATE_DIGITS }).format(
    vatRateBps / BASIS_POINTS_PER_PERCENT,
  );
}

export function toTotalsView(totals: TotalsSource, locale: Locale): TotalsView {
  const { vat } = defaultDictionary(locale).checkout.summary;
  return {
    subtotal: moneyParts(totals.subtotal, locale),
    discount: totals.discount.amountMinor > 0 ? moneyParts(totals.discount, locale) : undefined,
    total: moneyParts(totals.total, locale),
    vatLabel: fill(vat, { rate: formatVatRate(totals.vatRateBps) }),
    vat: moneyParts(totals.vat, locale),
  };
}

/** نص قاعدة البدء من القاموس، بلفظ التذكرة لما يُباع بالأيام، أو غائب لغير الاشتراك. */
export function startRuleText(
  line: Pick<LineSource, "paidDays"> | undefined,
  rule: MembershipStartRule | null,
  locale: Locale,
): string | undefined {
  const { startRule, passStartRule } = defaultDictionary(locale).checkout.summary;
  const isPass = line !== undefined && line.paidDays !== null;
  return rule === null ? undefined : (isPass ? passStartRule : startRule)[rule];
}

/** آخر يوم صالح لتذكرة السطر قبل دفعها، أو غائب لغير التذكرة ولقاعدة لا تحسمه عند الشراء. */
export function lineValidityText(
  line: Pick<LineSource, "paidDays">,
  startRule: MembershipStartRule | null,
  locale: Locale,
  now: Date,
): string | undefined {
  return line.paidDays === null
    ? undefined
    : passValidityText({ paidDays: line.paidDays, startRule }, locale, now);
}
