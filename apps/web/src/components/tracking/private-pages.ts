import { isHealthPage, isSensitiveUserPath } from "@/config/sensitive-paths";

/**
 * ما لا تراه منصات الإعلان (القرار 169): وسومها تقرأ عنوان الصفحة كاملًا. لا تُحمَّل في الصفحات الحساسة
 * (التعريف نفسه الذي يحجبها به `proxy.ts`) ولا في صفحة عنوانها يحمل إجابة صحية، فتبقى الإجابة للمشتري
 * عند إعادة التحميل. والتفضيلات العامة تُحذف من العنوان قبل تحميل الوسوم.
 */
const HEALTH_PARAMS = ["weight", "age", "activity", "stage"] as const;
const PREFERENCE_PARAMS = ["goal", "gender", "days"] as const;

/** `servicesOpen`: باقات البرامج تُباع من الموقع، فصفحة التأهيل خاصة (القرار 181). */
export function isPrivatePage(href: string, servicesOpen = false): boolean {
  const url = new URL(href);
  return (
    (servicesOpen && isHealthPage(url.pathname)) ||
    isSensitiveUserPath(url.pathname) ||
    HEALTH_PARAMS.some((name) => url.searchParams.has(name))
  );
}

/** العنوان بلا تفضيلات التخصيص، أو null إن لم يكن فيه منها شيء. */
export function withoutPreferences(href: string): string | null {
  const url = new URL(href);
  const found = PREFERENCE_PARAMS.filter((name) => url.searchParams.has(name));
  if (found.length === 0) {
    return null;
  }
  for (const name of found) {
    url.searchParams.delete(name);
  }
  return url.toString();
}
