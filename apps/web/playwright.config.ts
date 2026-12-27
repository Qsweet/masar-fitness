import { defineConfig, devices } from "@playwright/test";
import { ADMIN_ENV, backupStatusDir, mediaEnv } from "./e2e/admin-env";
import { INDEXABLE_ENV } from "./e2e/indexable-env";
import {
  ADMIN_PORT_OFFSET,
  INDEXABLE_PORT_OFFSET,
  ONLINE_ENV,
  ONLINE_PORT_OFFSET,
  PAYMENTS_PORT_OFFSET,
} from "./e2e/online-env";
import { LAST_SPECS, lastProjects } from "./e2e/last-projects";
import { projectsOfPart } from "./e2e/parts";
import {
  onlineSalesEnv,
  PORTAL,
  PORTAL_SPEC,
  portalProjects,
  portalServer,
  mailSink,
} from "./e2e/portal-env";

/** منفذ خادم الاختبار؛ يُغيَّر بـPLAYWRIGHT_PORT لتشغيل نسختين معًا على الجهاز نفسه دون تصادم. */
const PORT = Number(process.env.PLAYWRIGHT_PORT ?? 3100);
if (!Number.isInteger(PORT) || PORT <= 0) {
  throw new Error("PLAYWRIGHT_PORT must be a positive integer");
}
const BASE_URL = `http://127.0.0.1:${String(PORT)}`;
/** خادم ثانٍ من البناء نفسه والعلم CHECKOUT_ENABLED مفتوح؛ الخادم الأول يثبت أنه مغلق افتراضيًا. */
const CHECKOUT_PORT = PORT + 1;
const CHECKOUT_URL = `http://127.0.0.1:${String(CHECKOUT_PORT)}`;
/** خادم ثالث للدفع وحده: الشراء مفتوح ومزوّد الاختبار (محاكاة في الذاكرة، بلا شبكة ولا مال)، ومعه بيع يلا ستارت. */
const PAYMENTS_PORT = PORT + PAYMENTS_PORT_OFFSET;
const PAYMENTS_URL = `http://127.0.0.1:${String(PAYMENTS_PORT)}`;
/** خادم رابع للوحة التحكم وحدها: مفتاح اختبار يفتحها؛ الخوادم الأخرى تثبت أنها مغلقة بلا مفتاح. */
const ADMIN_PORT = PORT + ADMIN_PORT_OFFSET;
const ADMIN_URL = `http://127.0.0.1:${String(ADMIN_PORT)}`;
/**
 * خادم خامس: اللوحة مفتوحة والشراء في وضع المعاينة، يثبت أن الدفع اليدوي مغلق فيه (القرار 59). وعليه وحده
 * علم الخدمات مفتوح (القرار 179)؛ خادم اللوحة الرابع يثبت أنها لا تظهر وهو مغلق.
 */
const PREVIEW_ADMIN_PORT = PORT + 4;
const PREVIEW_ADMIN_URL = `http://127.0.0.1:${String(PREVIEW_ADMIN_PORT)}`;
/** خادم سادس بالفهرسة مفتوحة (كما على النطاق الرسمي): robots والخريطة وملف IndexNow ووسوم التحقق. */
const INDEXABLE_PORT = PORT + INDEXABLE_PORT_OFFSET;
const INDEXABLE_URL = `http://127.0.0.1:${String(INDEXABLE_PORT)}`;
/** خادم سابع ويلا ستارت مفتوحة: رابطها يطيل الترويسة، وتبويبها يبرز فوق أول شاشة على الهاتف. */
const ONLINE_PORT = PORT + ONLINE_PORT_OFFSET;
const ONLINE_URL = `http://127.0.0.1:${String(ONLINE_PORT)}`;
const isCi = process.env.CI !== undefined;
const SCREENS_SPEC = /screens\.spec\.ts/;
const CHECKOUT_SPEC = /[\\/]checkout(?:-no-provider)?\.spec\.ts$/;
const PAYMENTS_SPEC = /[\\/]payments(?:-[a-z]+)?\.spec\.ts$/;
const ADMIN_SPEC = /[\\/]admin(?:-[a-z0-9]+)?\.spec\.ts$/;
const PREVIEW_ADMIN_SPEC = /[\\/]preview-admin(?:-[a-z]+)?\.spec\.ts$/;
/**
 * نص الموقع العام مقارنةً بلقطات ما قبل طبقة المحتوى: مشروع أول تنتظره كل المشاريع، فيقرأ الموقع وفي
 * القاعدة البيانات التجريبية وحدها، قبل أن تنشر اختبارات اللوحة باقات أندية اختبار يقرؤها الموقع العام.
 */
const PUBLIC_TEXT_SPEC = /[\\/]public-text\.spec\.ts$/;
/**
 * شبكة الاشتراكات (القرار 137؛ الترتيب من القرار 79): بعد نص الموقع وقبل كل مشروع ينشر باقات أندية اختبار، فيرى الموقع
 * باقات النادي التجريبية وحدها (يؤرشف بقايا تشغيلات سابقة في أوله).
 */
const PLAN_PICKER_SPEC = /[\\/]plan-picker(?:-load)?\.spec\.ts$/;
const PLAN_PICKER = ["plan-picker-390", "plan-picker-1440"];
/** زر شراء بطاقة الشبكة على خادم الشراء المفتوح: معزول قبل أي مشروع ينشر باقات (القرار 85). */
const PLAN_PICKER_CHECKOUT_SPEC = /[\\/]plan-picker-checkout\.spec\.ts$/;
const BEFORE_QUALITY = ["public-text", ...PLAN_PICKER, "plan-picker-checkout"];
/**
 * بوابات الجودة (القرار 109): بعد النص والمحدِّد وقبل كل مشروع ينشر باقات أندية اختبار، فالخريطة والروابط
 * ثابتة أثناء الزحف. مقاسان: 390 و1440.
 */
const QUALITY_SPEC = /[\\/]quality-[a-z]+\.spec\.ts$/;
const QUALITY = ["quality-390", "quality-1440"];
const INDEXABLE_SPEC = /[\\/]indexable\.spec\.ts$/;
/**
 * `indexable` يقرأ الخريطة ثم كل رابط فيها: مع بوابات الجودة قبل المشاريع التي تنشر باقات أو تؤرشفها،
 * وإلا سبق رابطٌ أرشفتَه فرجع 404.
 */
const FIRST = [...BEFORE_QUALITY, ...QUALITY, "indexable"];
/** قبول المحتوى على نادي الموقع العام نفسه: مشروع أخير بعد كل المشاريع (يغيّر نصوص الموقع ثم يعيدها). */
const CONTENT_SITE_SPEC = /[\\/]content-site\.spec\.ts$/;
/**
 * الشريط تحت الواجهة على نادي الموقع العام (ADMIN_A3_SLIDER §13): بعد قبول المحتوى لا معه، فلا ينشر
 * اختباران محتوى نادٍ واحد في الوقت نفسه، ويزيل شرائحه في آخره.
 */
const CONTENT_SLIDER_SPEC = /[\\/]content-slider\.spec\.ts$/;
/** عدّة إطلاق الشريط (docs/SLIDER_KIT.md §4): بعد الشريط، وتنشر على نادي الموقع ثم تزيل شرائحها. */
const SLIDER_KIT_SPEC = /[\\/]slider-kit\.spec\.ts$/;
/**
 * الموافقة والوسوم على نادي الموقع العام (ADMIN_A5_TRACKING §10): مشروع أخير بعد كل ما يقرأ الموقع،
 * يفعّل منصات بمعرّفات اختبار ثم يطفئها، والمتصفح يحجب كل مضيف طرف ثالث.
 */
const TRACKING_SITE_SPEC = /[\\/]tracking-site\.spec\.ts$/;
/**
 * إعدادات الموقع المنظَّمة على نادي الموقع العام (ADMIN_A3_CONTENT §5، WP6–WP10): مشروع أخير بعد كل ما
 * يقرأ الموقع، يغيّر التواصل والأوقات والأسئلة والصفحة القانونية وينشرها ثم يعيدها إلى الافتراضي.
 */
const SITE_SETTINGS_SPEC = /[\\/]site-settings\.spec\.ts$/;
/**
 * قسم العروض على نادي الموقع العام (القرار 117): مشروع أخير بعد إعدادات الموقع، ينشئ عروضًا ويعرض
 * تسعيرها ثم يخفيها ويؤرشف عرض تسعيره، فلا يرى غيره من المشاريع عرضًا ولا خصمًا.
 */
const SHOWCASE_SPEC = /[\\/]showcase\.spec\.ts$/;
/**
 * المدونة من القاعدة على نادي الموقع العام (القرارات 121–124): مشروع أخير بعد العروض، ينشر مقالًا ببوابته
 * ويُظهر صفحة شخص ثم يخفيهما (أرشفة وتعطيل)، فلا يرى غيره من المشاريع مقالًا منشورًا.
 */
const BLOG_SITE_SPEC = /[\\/]blog-site\.spec\.ts$/;
/** الترويسة بالسلة، وبها مع يلا ستارت: الملفان نفساهما اللذان يعملان على الخادم الأساس بلا الاثنتين. */
const HEADER_SPEC = /[\\/]header(-row)?\.spec\.ts$/;
const HEADER_URLS = { "header-cart": CHECKOUT_URL, "header-online": ONLINE_URL };
/** اللوحة مغلقة صراحةً: مفتاح من بيئة الصدفة لا يفتحها على الخوادم التي تثبت أنها مغلقة. */
const ADMIN_OFF = { ADMIN_SECRET_KEY: "" };
/** الدفع مغلق صراحةً: متغير من بيئة الصدفة لا يضبط مزوّدًا ولا مفتاح تقسيط على الخادمين الأولين. */
const PAYMENTS_OFF = { PAYMENTS_MODE: "off", TABBY_SECRET_KEY: "", TAMARA_API_TOKEN: "" };
/** ملفات لها مشاريعها الخاصة: خارج المشروعين العامّين `mobile-390` و`desktop-1440`. */
const OWN_PROJECT_SPECS = [
  SCREENS_SPEC,
  CHECKOUT_SPEC,
  PAYMENTS_SPEC,
  ADMIN_SPEC,
  PREVIEW_ADMIN_SPEC,
  CONTENT_SITE_SPEC,
  CONTENT_SLIDER_SPEC,
  SLIDER_KIT_SPEC,
  TRACKING_SITE_SPEC,
  SITE_SETTINGS_SPEC,
  SHOWCASE_SPEC,
  BLOG_SITE_SPEC,
  ...LAST_SPECS,
  PUBLIC_TEXT_SPEC,
  PLAN_PICKER_SPEC,
  PLAN_PICKER_CHECKOUT_SPEC,
  QUALITY_SPEC,
  INDEXABLE_SPEC,
  PORTAL_SPEC,
];
const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

/**
 * كل خادم اختبار بناقل التحويلات الوهمي (ADMIN_A5_TRACKING §10): حدث الاختبار من اللوحة لا يخرج إلى
 * أي منصة، ولا يُرسل شراء حقيقي مهما فُعّل في القاعدة.
 */
function server(port: number, url: string, env: Record<string, string>) {
  return {
    command: `pnpm exec next start --port ${String(port)} --hostname 127.0.0.1`,
    url: `${url}/api/health`,
    reuseExistingServer: !isCi,
    env: { SITE_URL: url, APP_VERSION: "e2e", TRACKING_TRANSPORT: "fake", ...env },
  };
}

/**
 * اختبارات المتصفح تعمل على البناء الإنتاجي (`next build` أولًا) وقاعدة الاختبار ببياناتها التجريبية
 * (`pnpm db:seed:demo`). الخادم مربوط بـ127.0.0.1 كما في النشر الفعلي (القرار 8).
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  reporter: isCi ? [["github"], ["list"]] : "list",
  use: { baseURL: BASE_URL },
  projects: projectsOfPart(process.env.E2E_PART, [
    {
      name: "public-text",
      testMatch: PUBLIC_TEXT_SPEC,
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP },
    },
    {
      name: "plan-picker-390",
      testMatch: PLAN_PICKER_SPEC,
      dependencies: ["public-text"],
      use: { ...devices["Desktop Chrome"], viewport: MOBILE },
    },
    {
      name: "plan-picker-1440",
      testMatch: PLAN_PICKER_SPEC,
      dependencies: ["public-text"],
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP },
    },
    {
      name: "plan-picker-checkout",
      testMatch: PLAN_PICKER_CHECKOUT_SPEC,
      dependencies: ["public-text"],
      use: { ...devices["Desktop Chrome"], viewport: MOBILE, baseURL: CHECKOUT_URL },
    },
    {
      name: "quality-390",
      testMatch: QUALITY_SPEC,
      dependencies: BEFORE_QUALITY,
      use: { ...devices["Desktop Chrome"], viewport: MOBILE },
    },
    {
      name: "quality-1440",
      testMatch: QUALITY_SPEC,
      dependencies: BEFORE_QUALITY,
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP },
    },
    // الفهرسة مفتوحة على الخادم السادس فقط (قراءة فقط)، قبل الناشرين
    {
      name: "indexable",
      testMatch: INDEXABLE_SPEC,
      dependencies: BEFORE_QUALITY,
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP, baseURL: INDEXABLE_URL },
    },
    {
      name: "mobile-390",
      testIgnore: OWN_PROJECT_SPECS,
      dependencies: FIRST,
      use: { ...devices["Desktop Chrome"], viewport: MOBILE },
    },
    {
      name: "desktop-1440",
      testIgnore: OWN_PROJECT_SPECS,
      dependencies: FIRST,
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP },
    },
    ...Object.entries(HEADER_URLS).map(([name, baseURL]) => ({
      name,
      testMatch: HEADER_SPEC,
      dependencies: FIRST,
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP, baseURL },
    })),
    // المقاسات السبعة للمراجعة البصرية: يغيّر الاختبار المقاس بنفسه ويحفظ اللقطات
    {
      name: "screens",
      testMatch: SCREENS_SPEC,
      dependencies: FIRST,
      use: { ...devices["Desktop Chrome"] },
    },
    // مسار الشراء على الخادم الثاني (العلم مفتوح) فقط
    {
      name: "checkout-390",
      dependencies: FIRST,
      testMatch: CHECKOUT_SPEC,
      use: { ...devices["Desktop Chrome"], viewport: MOBILE, baseURL: CHECKOUT_URL },
    },
    {
      name: "checkout-1440",
      dependencies: FIRST,
      testMatch: CHECKOUT_SPEC,
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP, baseURL: CHECKOUT_URL },
    },
    // مسار الدفع على الخادم الثالث (مزوّد الاختبار) فقط
    {
      name: "payments-390",
      dependencies: FIRST,
      testMatch: PAYMENTS_SPEC,
      use: { ...devices["Desktop Chrome"], viewport: MOBILE, baseURL: PAYMENTS_URL },
    },
    {
      name: "payments-1440",
      dependencies: FIRST,
      testMatch: PAYMENTS_SPEC,
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP, baseURL: PAYMENTS_URL },
    },
    // لوحة التحكم على الخادم الرابع (المفتاح مضبوط) فقط
    {
      name: "admin-390",
      dependencies: FIRST,
      testMatch: ADMIN_SPEC,
      use: { ...devices["Desktop Chrome"], viewport: MOBILE, baseURL: ADMIN_URL },
    },
    {
      name: "admin-1440",
      dependencies: FIRST,
      testMatch: ADMIN_SPEC,
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP, baseURL: ADMIN_URL },
    },
    // اللوحة مع معاينة الشراء على الخادم الخامس فقط
    {
      name: "admin-preview",
      dependencies: FIRST,
      testMatch: PREVIEW_ADMIN_SPEC,
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP, baseURL: PREVIEW_ADMIN_URL },
    },
    {
      name: "content-site",
      testMatch: CONTENT_SITE_SPEC,
      dependencies: [
        ...FIRST,
        "mobile-390",
        "desktop-1440",
        ...Object.keys(HEADER_URLS),
        "screens",
        "checkout-390",
        "checkout-1440",
        "payments-390",
        "payments-1440",
        "admin-390",
        "admin-1440",
        "admin-preview",
      ].concat(PORTAL),
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP, baseURL: ADMIN_URL },
    },
    {
      name: "content-slider",
      testMatch: CONTENT_SLIDER_SPEC,
      dependencies: ["content-site"],
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP, baseURL: ADMIN_URL },
    },
    {
      name: "slider-kit",
      testMatch: SLIDER_KIT_SPEC,
      dependencies: ["content-slider"],
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP, baseURL: ADMIN_URL },
    },
    {
      name: "tracking-site",
      testMatch: TRACKING_SITE_SPEC,
      dependencies: ["slider-kit"],
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP, baseURL: ADMIN_URL },
    },
    {
      name: "site-settings",
      testMatch: SITE_SETTINGS_SPEC,
      dependencies: ["tracking-site"],
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP, baseURL: ADMIN_URL },
    },
    {
      name: "showcase",
      testMatch: SHOWCASE_SPEC,
      dependencies: ["site-settings"],
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP },
    },
    {
      name: "blog-site",
      testMatch: BLOG_SITE_SPEC,
      dependencies: ["showcase"],
      use: { ...devices["Desktop Chrome"], viewport: DESKTOP },
    },
    ...lastProjects(ADMIN_URL, PAYMENTS_URL),
    // بوابة المشترك على خادمها وحده، بالمقاسين (e2e/portal-env.ts)
    ...portalProjects(PORT, FIRST),
  ]),
  webServer: [
    // صراحةً: علم من بيئة الصدفة لا يفتح الشراء على الخادم الذي يثبت أنه مغلق
    server(PORT, BASE_URL, { CHECKOUT_ENABLED: "false", ...PAYMENTS_OFF, ...ADMIN_OFF }),
    server(CHECKOUT_PORT, CHECKOUT_URL, {
      CHECKOUT_ENABLED: "true",
      ...PAYMENTS_OFF,
      ...ADMIN_OFF,
    }),
    server(PAYMENTS_PORT, PAYMENTS_URL, { ...onlineSalesEnv(PAYMENTS_PORT), ...ADMIN_OFF }),
    // الرفع مفتوح على خادم اللوحة وحده، بمجلد مؤقت لكل منفذ، وبلا نسخ احتياطي معلن (يظهر التنبيه)
    server(ADMIN_PORT, ADMIN_URL, {
      CHECKOUT_ENABLED: "false",
      ...PAYMENTS_OFF,
      ...ADMIN_ENV,
      ...mediaEnv(ADMIN_PORT),
    }),
    // ومعه سجل النسخ الآلي في مجلد مؤقت يكتب فيه اختبار حالات التنبيه (docs/BACKUP.md §9)
    server(PREVIEW_ADMIN_PORT, PREVIEW_ADMIN_URL, {
      CHECKOUT_ENABLED: "true",
      CHECKOUT_PREVIEW: "yes",
      SERVICES_ENABLED: "true",
      ...PAYMENTS_OFF,
      ...ADMIN_ENV,
      // رسالة إلغاء الموعد (القرار 182) تُكتب في صندوق وهمي
      ...mailSink(PREVIEW_ADMIN_PORT),
      BACKUP_STATUS_DIR: backupStatusDir(PREVIEW_ADMIN_PORT),
      BACKUP_CONFIGURED: "",
    }),
    server(INDEXABLE_PORT, INDEXABLE_URL, {
      CHECKOUT_ENABLED: "false",
      ...PAYMENTS_OFF,
      ...ADMIN_OFF,
      ...INDEXABLE_ENV,
    }),
    server(ONLINE_PORT, ONLINE_URL, { ...PAYMENTS_OFF, ...ADMIN_OFF, ...ONLINE_ENV }),
    server(...portalServer(PORT)),
  ],
});
