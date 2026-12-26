/**
 * ما لا تراه منصات الإعلان (القرار 169): وسومها تقرأ عنوان الصفحة كاملًا، فلا تُحمَّل في صفحات المشترك
 * والاستبيان من يلا ستارت، وتُحذف إجابات التخصيص (الوزن والعمر والهدف والحالة) من العنوان قبل تحميلها.
 */
const ONLINE = /^(?:\/en)?\/online(?:\/([^/]*))?/;
/** شاشات البيع في يلا ستارت: وحدها تُقاس. */
const SALES_SCREENS: ReadonlySet<string> = new Set(["", "store", "program", "payment", "status"]);
const PERSONAL_PARAMS = ["weight", "age", "activity", "stage", "goal", "gender", "days"] as const;

export function isPrivatePath(pathname: string): boolean {
  const match = ONLINE.exec(pathname);
  return match !== null && !SALES_SCREENS.has(match[1] ?? "");
}

/** العنوان بلا إجابات التخصيص، أو null إن لم يكن فيه منها شيء. */
export function withoutPersonalParams(href: string): string | null {
  const url = new URL(href);
  const found = PERSONAL_PARAMS.filter((name) => url.searchParams.has(name));
  if (found.length === 0) {
    return null;
  }
  for (const name of found) {
    url.searchParams.delete(name);
  }
  return url.toString();
}
