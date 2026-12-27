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
/**
 * شراء الخدمات وحجزها (القرار 181): بعد شراء يلا ستارت، ينشر الشروط وسياسة الاسترجاع على نادي الموقع ثم
 * يخفيهما، وباقاته تُؤرشف. على خادم الدفع وحده، وفيه علم الخدمات مفتوح؛ الاختبار يضبط مقاسيه بنفسه.
 */
const SERVICES_SITE_SPEC = /[\\/]services-site\.spec\.ts$/;
/** أربعة مدربين وشهر مواعيد تلقائية (القرار 189) كما يراها العميل، بعد شراء الخدمات وعلى خادمه. */
const SERVICES_MONTH_SPEC = /[\\/]services-month\.spec\.ts$/;
/** خصوصية التأهيل (القرار 182): آخر مشروع، يفعّل وسمين على نادي الموقع ثم يطفئهما. على خادم اللوحة. */
const TRACKING_PRIVATE_SPEC = /[\\/]tracking-private\.spec\.ts$/;
/**
 * توقيع العقد (القرار 183): آخر مشروع، ينشر عقد النادي بنص اختبار ثم يخفيه. على خادم الدفع،
 * ويحرر من خادم اللوحة؛ الاختبار يضبط مقاسيه بنفسه.
 */
const CONTRACT_SIGN_SPEC = /[\\/]contract-sign\.spec\.ts$/;
/** وعقد يلا ستارت المستقل بعده، على الخادم نفسه. */
const CONTRACT_YALLA_SPEC = /[\\/]contract-yalla\.spec\.ts$/;
/**
 * التجربة المجانية (القرار 184): آخر مشروع، يفعّلها على نادي الموقع من اللوحة ثم يطفئها. على خادم الدفع، ويحرر من
 * خادم اللوحة؛ الاختبار يضبط مقاسيه بنفسه.
 */
const TRIAL_YALLA_SPEC = /[\\/]trial-yalla\.spec\.ts$/;
/**
 * باقات 2027 كما يراها الزائر بعد الإطلاق (القرار 186): آخر مشروع، ينشر مددًا وتذكرتين وشهرًا على نادي الموقع ثم
 * يؤرشفها. على خادم الدفع؛ الاختبار يضبط مقاسيه بنفسه.
 */
const PLANS_LAUNCH_SPEC = /[\\/]plans-launch\.spec\.ts$/;
/** ملفات هذه المشاريع: خارج المشروعين العامّين. */
export const LAST_SPECS = [
  ANNOUNCEMENT_SPEC,
  RATING_SITE_SPEC,
  ONLINE_PURCHASE_SPEC,
  SERVICES_SITE_SPEC,
  SERVICES_MONTH_SPEC,
  TRACKING_PRIVATE_SPEC,
  CONTRACT_SIGN_SPEC,
  CONTRACT_YALLA_SPEC,
  TRIAL_YALLA_SPEC,
  PLANS_LAUNCH_SPEC,
];
const DESKTOP = { width: 1440, height: 900 };

/** آخر المشاريع في السلسلة، على خادم اللوحة: كلٌّ ينشر على نادي الموقع العام ثم يعيده كما كان. */
export function lastProjects(baseURL: string, paymentsURL: string) {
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
    {
      name: "services-site",
      testMatch: SERVICES_SITE_SPEC,
      dependencies: ["online-purchase"],
      use: { ...use, baseURL: paymentsURL },
    },
    {
      name: "services-month",
      testMatch: SERVICES_MONTH_SPEC,
      dependencies: ["services-site"],
      use: { ...use, baseURL: paymentsURL },
    },
    {
      name: "tracking-private",
      testMatch: TRACKING_PRIVATE_SPEC,
      dependencies: ["services-month"],
      use,
    },
    {
      name: "contract-sign",
      testMatch: CONTRACT_SIGN_SPEC,
      dependencies: ["tracking-private"],
      use: { ...use, baseURL: paymentsURL },
    },
    {
      name: "contract-yalla",
      testMatch: CONTRACT_YALLA_SPEC,
      dependencies: ["contract-sign"],
      use: { ...use, baseURL: paymentsURL },
    },
    {
      name: "trial-yalla",
      testMatch: TRIAL_YALLA_SPEC,
      dependencies: ["contract-yalla"],
      use: { ...use, baseURL: paymentsURL },
    },
    {
      name: "plans-launch",
      testMatch: PLANS_LAUNCH_SPEC,
      dependencies: ["trial-yalla"],
      use: { ...use, baseURL: paymentsURL },
    },
  ];
}
