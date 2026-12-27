import type { MembershipPass } from "@masar/domain";
import type { IconName } from "@/components/ui/icon";
import type { Locale } from "@/i18n/locales";

/** مرفق على التذكرة: نصه من القاعدة وأيقونته من هنا. */
export interface PassFacility {
  readonly label: string;
  readonly icon: IconName;
}

/** الأيقونة بكلمة من اسم المرفق العربي (المرجع): الاسم يتغير من اللوحة قليلًا والكلمة تبقى. */
const ICON_BY_WORD: readonly (readonly [word: string, icon: IconName])[] = [
  ["حديد", "dumbbell"],
  ["مسبح", "waves"],
  ["جاكوزي", "tub"],
  ["ساونا", "flame"],
  ["بخار", "steam"],
  ["حصص", "users"],
];

/** أيقونة المرفق المعروف، وعلامة صح لغيره. */
function facilityIcon(name: string): IconName {
  return ICON_BY_WORD.find(([word]) => name.includes(word))?.[1] ?? "check";
}

export function passFacilities(
  pass: Pick<MembershipPass, "benefits">,
  locale: Locale,
): PassFacility[] {
  return pass.benefits.map((benefit) => ({
    label: benefit[locale],
    icon: facilityIcon(benefit.ar),
  }));
}

/** هل يسرد الملخص المزايا كلها؟ عندها عرضه مع قائمتها تكرار. يُحكم بالعربي للغتين. */
export function summaryRepeatsBenefits(
  pass: Pick<MembershipPass, "benefits" | "summary">,
): boolean {
  return (
    pass.benefits.length > 0 && pass.benefits.every(({ ar }) => pass.summary.ar.includes(ar.trim()))
  );
}
