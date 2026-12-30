/**
 * أسماء النادي كما يعرفه الناس ويكتبونه في البحث (Search Console، 2026-12-30)، وكلها مستعملة في الموقع أو في
 * حساباته الرسمية. تُعلَن `alternateName` للجهة والنادي والموقع فيُفهم أنها نادٍ واحد. لا اسم الكيان القانوني هنا.
 */
export const CLUB_NAMES = [
  "مسار الأبطال",
  "نادي مسار الأبطال",
  "مسار الأبطال الرياضي",
  "Masters Way",
  "Masters Way Sports Club",
  "Masar Al-Abtal",
  "Mmastersway",
] as const;

/** الأسماء الأخرى غير الاسم الظاهر في الصفحة. */
export function otherClubNames(name: string): string[] {
  return CLUB_NAMES.filter((other) => other !== name);
}
