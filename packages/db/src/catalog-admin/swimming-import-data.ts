/**
 * باقة تعليم السباحة كما أرسلها المالك في 2026-12-30 (القرار 218): 14 حصة مدة شهر، 690 لغير المشتركين و390
 * للمشتركين. مدة الحصة ليست هنا: تُكتب في سطر الأمر لأن المالك لم يذكرها. بعد الاستيراد يُعدَّل كل رقم من اللوحة.
 */
import type { LocalizedText } from "@masar/domain";

export interface SwimmingImportData {
  /** يُختم به الاستيراد في سجل التدقيق، فلا يُعاد. */
  readonly key: string;
  readonly slug: string;
  readonly name: LocalizedText;
  readonly summary: LocalizedText;
  readonly sessions: number;
  readonly validityDays: number;
  readonly priceMinor: number;
  readonly memberPriceMinor: number;
  readonly memberOffer: LocalizedText;
}

export const SWIMMING_2027: SwimmingImportData = {
  key: "swimming-2027",
  slug: "adult-swimming-14",
  name: { ar: "تعليم السباحة، 14 حصة", en: "Swimming lessons, 14 sessions" },
  summary: {
    ar: "تعليم السباحة للكبار في المسبح الداخلي، خلال شهر واحد.",
    en: "Adult swimming lessons in the indoor pool, within one month.",
  },
  sessions: 14,
  validityDays: 30,
  priceMinor: 69_000,
  memberPriceMinor: 39_000,
  memberOffer: { ar: "سعر المشتركين: تعليم السباحة", en: "Member price: swimming lessons" },
};
