import { devices } from "@playwright/test";

/** إعلان منشور على نادي الموقع العام فوق واجهة الرئيسية: مشروع أخير بعد المدونة، يعيد الإعداد في آخره. */
export const ANNOUNCEMENT_SPEC = /[\\/]announcement\.spec\.ts$/;
/**
 * سطر تقييم Google على نادي الموقع العام (القرار 165): بعد الإعلان، ينشر إعداد التقييم ثم يعيده إلى
 * افتراضيه، فلا يرى غيره من المشاريع سطرًا. الاختبار يفتح الصفحات العامة بمقاسيه بنفسه.
 */
export const RATING_SITE_SPEC = /[\\/]rating-site\.spec\.ts$/;
const DESKTOP = { width: 1440, height: 900 };

/** آخر مشروعين في السلسلة، على خادم اللوحة: كلٌّ ينشر على نادي الموقع العام ثم يعيده كما كان. */
export function lastProjects(baseURL: string) {
  const use = { ...devices["Desktop Chrome"], viewport: DESKTOP, baseURL };
  return [
    { name: "announcement", testMatch: ANNOUNCEMENT_SPEC, dependencies: ["blog-site"], use },
    { name: "rating-site", testMatch: RATING_SITE_SPEC, dependencies: ["announcement"], use },
  ];
}
