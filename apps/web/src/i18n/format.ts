import { passDurationUnit, type Money } from "@masar/domain";
import { countText } from "./count";
import { defaultDictionary } from "./dictionaries";
import type { Locale } from "./locales";

const MINOR_PER_MAJOR = 100;
const HALALA_DIGITS = 2;
const ARABIC_FEW_MAX = 10;
const DUAL = 2;

/** الأرقام لاتينية في اللغتين (العرف السائد في المتاجر السعودية) — القرار 15. */
const NUMBER_LOCALE = "en-US";

/** رمز الريال السعودي الرسمي (U+20C1)، يرسمه خط الموقع (`--font-riyal`). خارج صفحاتنا نص القاموس. */
export const RIYAL_SIGN = "\u20C1";

export interface MoneyParts {
  readonly amount: string;
  /** رمز العملة كما يُرسم. */
  readonly unit: string;
  /** اسم العملة لقارئ الشاشة: كثير منها لا ينطق الرمز الجديد. */
  readonly unitName: string;
}

/**
 * المبلغ ورمزه نصًا واحدًا بمسافة لا تنكسر، والرمز يسار الرقم دائمًا (دليل البنك المركزي السعودي): بعده
 * في ترتيب النص العربي، وقبله في الإنجليزي.
 */
export function joinMoney(
  { amount, unit }: Pick<MoneyParts, "amount" | "unit">,
  locale: Locale,
): string {
  return locale === "ar" ? `${amount}\u00a0${unit}` : `${unit}\u00a0${amount}`;
}

/** `moneyParts` نصًا واحدًا لجملة داخل صفحاتنا. */
export function moneyText(value: Money, locale: Locale): string {
  return joinMoney(moneyParts(value, locale), locale);
}

/**
 * المبلغ بنص العملة («ر.س» وSAR) لما يُقرأ خارج صفحاتنا (نتائج البحث وبطاقات المشاركة): خطوط الأجهزة
 * لا تحمل الرمز بعد، فيظهر مربعًا فارغًا.
 */
export function plainMoneyText(value: Money, locale: Locale): string {
  const unit = defaultDictionary(locale).currency[value.currency];
  return `${moneyParts(value, locale).amount}\u00a0${unit}`;
}

/** المبلغ ووحدته منفصلين لتنسيق كل منهما. الهللات تظهر فقط إن وُجدت. */
export function moneyParts(value: Money, locale: Locale): MoneyParts {
  const hasHalalas = value.amountMinor % MINOR_PER_MAJOR !== 0;
  const amount = new Intl.NumberFormat(NUMBER_LOCALE, {
    minimumFractionDigits: hasHalalas ? HALALA_DIGITS : 0,
    maximumFractionDigits: HALALA_DIGITS,
  }).format(value.amountMinor / MINOR_PER_MAJOR);
  return {
    amount,
    unit: RIYAL_SIGN,
    unitName: defaultDictionary(locale).currencyName[value.currency],
  };
}

export interface MonthsParts {
  /** العدد إن كان يُكتب رقمًا؛ فارغ حين تغني الكلمة عنه («شهر»، «شهران»). */
  readonly count: string | undefined;
  readonly unit: string;
}

/**
 * عدد الأشهر بصيغته الصحيحة. منطق اختيار الصيغة هنا والكلمات من القاموس:
 * العربية تفرّق بين المفرد والمثنى (بلا رقم) والجمع (3–10) وتمييز ما فوق العشرة؛ الإنجليزية مفرد وجمع.
 */
export function monthsParts(months: number, locale: Locale): MonthsParts {
  const words = defaultDictionary(locale).months;
  if (months === 1) {
    return { count: locale === "ar" ? undefined : String(months), unit: words.one };
  }
  if (months === DUAL) {
    return { count: locale === "ar" ? undefined : String(months), unit: words.two };
  }
  return { count: String(months), unit: months <= ARABIC_FEW_MAX ? words.few : words.many };
}

/** مدة تذكرة بالأيام كما تُقرأ: «يوم واحد»، «أسبوع واحد»، «10 أيام». الأسبوع لما يقبل القسمة على سبعة. */
export function formatPassDays(days: number, locale: Locale): string {
  const { unit, count } = passDurationUnit(days);
  return unit === "weeks"
    ? countText(count, defaultDictionary(locale).weeks)
    : countText(count, defaultDictionary(locale).days);
}

/** قائمة في جملة بعطف اللغة الصحيح: «أ وب وج» بالعربية، و“a, b, and c” بالإنجليزية. */
export function formatList(items: readonly string[], locale: Locale): string {
  return new Intl.ListFormat(locale, { type: "conjunction" }).format(items);
}

/** عدد بفواصل الآلاف وأرقام لاتينية: «1,841». */
export function formatNumber(value: number): string {
  return new Intl.NumberFormat(NUMBER_LOCALE).format(value);
}

export function formatMonths(months: number, locale: Locale): string {
  const { count, unit } = monthsParts(months, locale);
  return count === undefined ? unit : `${count} ${unit}`;
}
