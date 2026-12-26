/**
 * بيانات استيراد أسعار 2027 (طلب المالك 2026-12-26): أسعار أساسية بالهللة شاملة الضريبة، بلا أشهر مجانية.
 * العروض لا تُكتب هنا: يدخلها المالك من شاشة العروض بعد النشر. البنية قائمة أقسام، فدفعة لاحقة (الخدمات)
 * تضيف قسمًا ومفتاحًا جديدًا ولا تغيّر هذا.
 */
import type { LocalizedText } from "@masar/domain";

export interface ClubPriceLine {
  readonly unit: "months" | "days";
  readonly count: number;
  readonly priceMinor: number;
  /** لمنتج جديد فقط: المعرّف واسم بالمدة وحدها. المنتج القائم يبقى على معرّفه واسمه. */
  readonly slug: string;
  readonly name: LocalizedText;
}

export interface DigitalPriceLine {
  readonly accessDays: number;
  readonly priceMinor: number;
  readonly slug: string;
  readonly name: LocalizedText;
}

export interface PriceImportData {
  /** مفتاح الدفعة في سجل التدقيق: كل سطر يُستورد به مرة واحدة. */
  readonly key: string;
  readonly club: readonly ClubPriceLine[];
  readonly digital: readonly DigitalPriceLine[];
  /** برامج لا تدخل المطابقة (العرض التجريبي). */
  readonly ignoredDigitalSlugs: readonly string[];
}

const WEEK = 7;
const MONTH = 30;
const QUARTER = 90;
const HALF_YEAR = 180;
const YEAR = 365;
const THREE = 3;
const SIX = 6;
const TWELVE = 12;

const DAY_NAME = { ar: "يوم واحد", en: "1 day" };
const WEEK_NAME = { ar: "أسبوع واحد", en: "1 week" };
const MONTH_NAME = { ar: "شهر واحد", en: "1 month" };
const THREE_NAME = { ar: "3 أشهر", en: "3 months" };
const SIX_NAME = { ar: "6 أشهر", en: "6 months" };
const TWELVE_NAME = { ar: "12 شهرًا", en: "12 months" };

export const PRICES_2027: PriceImportData = {
  key: "prices-2027",
  club: [
    { unit: "days", count: 1, priceMinor: 11_500, slug: "day-pass", name: DAY_NAME },
    { unit: "days", count: WEEK, priceMinor: 22_700, slug: "week-pass", name: WEEK_NAME },
    { unit: "months", count: 1, priceMinor: 43_000, slug: "one-month", name: MONTH_NAME },
    { unit: "months", count: THREE, priceMinor: 64_900, slug: "three-months", name: THREE_NAME },
    { unit: "months", count: SIX, priceMinor: 224_900, slug: "six-months", name: SIX_NAME },
    {
      unit: "months",
      count: TWELVE,
      priceMinor: 399_900,
      slug: "twelve-months",
      name: TWELVE_NAME,
    },
  ],
  digital: [
    { accessDays: WEEK, priceMinor: 19_900, slug: "yalla-start-week", name: WEEK_NAME },
    { accessDays: MONTH, priceMinor: 49_900, slug: "yalla-start-month", name: MONTH_NAME },
    {
      accessDays: QUARTER,
      priceMinor: 129_900,
      slug: "yalla-start-3-months",
      name: THREE_NAME,
    },
    {
      accessDays: HALF_YEAR,
      priceMinor: 229_900,
      slug: "yalla-start-6-months",
      name: SIX_NAME,
    },
    {
      accessDays: YEAR,
      priceMinor: 399_900,
      slug: "yalla-start-12-months",
      name: TWELVE_NAME,
    },
  ],
  ignoredDigitalSlugs: ["be-strong-preview"],
};
