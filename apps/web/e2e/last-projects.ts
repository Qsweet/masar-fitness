import { devices } from "@playwright/test";

/** إعلان منشور على نادي الموقع العام فوق واجهة الرئيسية: مشروع أخير بعد المدونة، يعيد الإعداد في آخره. */
const ANNOUNCEMENT_SPEC = /[\\/]announcement\.spec\.ts$/;
/**
 * سطر تقييم Google على نادي الموقع العام (القرار 165): بعد الإعلان، ينشر إعداد التقييم ثم يعيده إلى
 * افتراضيه، فلا يرى غيره من المشاريع سطرًا. الاختبار يفتح الصفحات العامة بمقاسيه بنفسه.
 */
const RATING_SITE_SPEC = /[\\/]rating-site\.spec\.ts$/;
/**
 * شراء يلا ستارت (القرار 177): آخر مشروع، ينشر صفحتيها القانونيتين على نادي الموقع ثم يعيدهما، ويعرض برنامج
 * اختبار للبيع ثم يؤرشفه. يحرر من خادم اللوحة ويشتري من خادم الدفع.
 */
const ONLINE_PURCHASE_SPEC = /[\\/]online-purchase\.spec\.ts$/;
/** ملفات هذه المشاريع: خارج المشروعين العامّين. */
export const LAST_SPECS = [ANNOUNCEMENT_SPEC, RATING_SITE_SPEC, ONLINE_PURCHASE_SPEC];
const DESKTOP = { width: 1440, height: 900 };

/** آخر المشاريع في السلسلة، على خادم اللوحة: كلٌّ ينشر على نادي الموقع العام ثم يعيده كما كان. */
export function lastProjects(baseURL: string) {
  const use = { ...devices["Desktop Chrome"], viewport: DESKTOP, baseURL };
  return [
    { name: "announcement", testMatch: ANNOUNCEMENT_SPEC, dependencies: ["blog-site"], use },
    { name: "rating-site", testMatch: RATING_SITE_SPEC, dependencies: ["announcement"], use },
    {
      name: "online-purchase",
      testMatch: ONLINE_PURCHASE_SPEC,
      dependencies: ["rating-site"],
      use,
    },
  ];
}
