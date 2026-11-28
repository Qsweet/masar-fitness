import { money, type MembershipPlan } from "@masar/domain";

/** سعر الاختبار بالهللة (1,499 ريالًا). */
const TEST_PRICE_MINOR = 149_900;

/** بيانات اختبار فقط: باقة متخيَّلة بسعر ومدة لا تدخل الموقع. */
export function testPlan(overrides: Partial<MembershipPlan> = {}): MembershipPlan {
  return {
    slug: "one-year",
    name: { ar: "12 شهرًا + شهران مجانًا", en: "12 months + 2 free" },
    tier: null,
    summary: { ar: "سنة كاملة وشهران فوقها.", en: "A full year plus two months." },
    price: money(TEST_PRICE_MINOR),
    paidMonths: 12,
    bonusMonths: 2,
    benefits: [{ ar: "المسبح", en: "Pool" }],
    ...overrides,
  };
}
