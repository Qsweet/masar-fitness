import type { MembershipPlan } from "@masar/domain";
import { durationText } from "@/components/plans/plan-view";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { moneyParts } from "@/i18n/format";
import type { Locale } from "@/i18n/locales";

/**
 * عنوان ووصف فريدان لكل صفحة اشتراك من بياناته (القرار 103): الاسم والمدة والسعر الإجمالي من القاعدة،
 * والصياغة من القاموس المقفل (`plan`، مساحة تجارية لا تُعدَّل من اللوحة، فلا يُحذف السعر من الجملة).
 * السعر بالتنسيق الظاهر في الصفحة نفسه (`moneyParts`)، واسم النادي من المحتوى المحلول (يتبع ما يُنشر من اللوحة).
 */
export function planMetadataText(
  plan: MembershipPlan,
  locale: Locale,
  clubName: string,
): { readonly title: string; readonly description: string } {
  const text = defaultDictionary(locale).plan;
  const name = plan.name[locale];
  // سعر القائمة لا سعر العرض: الوصف يُخزَّن في نتائج البحث بعد نهاية العرض ولا يحمل تاريخها (القرار 167)
  const { amount, unit } = moneyParts(plan.discount?.listPrice ?? plan.price, locale);
  return {
    title: fill(text.metaTitle, { name }),
    description: fill(text.metaDescription, {
      name,
      club: clubName,
      duration: durationText(plan, locale),
      price: `${amount}\u00a0${unit}`,
    }),
  };
}
