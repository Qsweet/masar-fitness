import type { MembershipPlan } from "@masar/domain";
import { durationText } from "@/components/plans/plan-view";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { moneyParts } from "@/i18n/format";
import type { Locale } from "@/i18n/locales";

/**
 * عنوان ووصف فريدان لكل صفحة اشتراك من بياناته (القرار S2): الاسم والمدة والسعر الإجمالي من القاعدة،
 * والصياغة من القاموس المقفل (`plan`، مساحة تجارية لا تُعدَّل من اللوحة، فلا يُحذف السعر من الجملة).
 * السعر بالتنسيق الظاهر في الصفحة نفسه (`moneyParts`).
 */
export function planMetadataText(
  plan: MembershipPlan,
  locale: Locale,
): { readonly title: string; readonly description: string } {
  const text = defaultDictionary(locale).plan;
  const name = plan.name[locale];
  const { amount, unit } = moneyParts(plan.price, locale);
  return {
    title: fill(text.metaTitle, { name }),
    description: fill(text.metaDescription, {
      name,
      duration: durationText(plan, locale),
      price: `${amount}\u00a0${unit}`,
    }),
  };
}
